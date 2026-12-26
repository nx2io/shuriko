#!/usr/bin/env bash
# ==============================================================================
# Shuriko VPN — Ubuntu 24.04 Bare-Metal Node Bootstrap (infra/systemd/node/node.sh)
# ==============================================================================
# Provisions a fresh Ubuntu Server 24.04 LTS host as a native systemd-managed
# WireGuard VPN exit node with:
#   - Volatile in-memory journald logging (Storage=volatile) & IPv4 forwarding
#   - Kernel WireGuard interface (wg-quick@wg0) on 10.8.0.1/16
#   - Dedicated nftables NAT masquerading & outbound TCP/25 blocking
#   - Local zero-log Unbound DNS resolver bound to 10.8.0.1
#   - Bun runtime + Shuriko Node Agent (shuriko-node.service) on loopback
#   - Caddy TLS proxy (auto-detecting IP literal shortlived ACME vs DNS domain)
#
# Usage:
#   sudo ./infra/systemd/node/node.sh
#   sudo ENV_FILE=/path/to/node.env ./infra/systemd/node/node.sh
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/.env}"
INSTALL_DIR="/opt/shuriko-node"
CONFIG_DIR="/etc/shuriko-node"

log_step() {
    printf '\n\033[1;36m==> [%s] %s\033[0m\n' "$1" "$2"
}

log_info() {
    printf '    \033[0;32m✔\033[0m %s\n' "$1"
}

log_warn() {
    printf '    \033[1;33m!\033[0m %s\n' "$1" >&2
}

die() {
    printf '\n\033[1;31m[ERROR] %s\033[0m\n' "$1" >&2
    exit 1
}

# ------------------------------------------------------------------------------
# Stage 1: Preflight & Environment Validation
# ------------------------------------------------------------------------------
log_step "1/8" "Preflight checks and strict environment validation"

if [[ "${EUID}" -ne 0 ]]; then
    die "This script must be run as root (e.g., sudo ./infra/systemd/node/node.sh)."
fi

if [[ -f /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    if [[ "${ID:-}" != "ubuntu" ]]; then
        log_warn "Detected OS '${ID:-unknown}' (expected Ubuntu 24.04 LTS). Proceeding with apt-based setup."
    elif [[ "${VERSION_ID:-}" != "24.04" ]]; then
        log_warn "Detected Ubuntu ${VERSION_ID:-unknown} (targeted for Ubuntu 24.04 LTS)."
    else
        log_info "Detected Ubuntu ${VERSION_ID} LTS (${PRETTY_NAME:-Ubuntu})."
    fi
else
    die "Cannot detect operating system (/etc/os-release missing)."
fi

if [[ ! -f "${REPO_ROOT}/backend/node-agent/src/index.ts" ]] || [[ ! -f "${REPO_ROOT}/package.json" ]]; then
    die "Repository files not found under ${REPO_ROOT}. Run this script from the repository checkout."
fi

if [[ -f "${ENV_FILE}" ]]; then
    log_info "Loading environment variables from ${ENV_FILE}"
    set -a
    # shellcheck disable=SC1090
    source "${ENV_FILE}"
    set +a
else
    log_info "No ${ENV_FILE} file found; validating pre-exported environment variables."
fi

# Reject prohibited control-plane credentials on a VPN exit node (matches env.ts)
DENIED_PATTERNS=(
    "FIRESTORE"
    "FIREBASE"
    "REDIS_URL"
    "TOKEN_SIGNING_KEY_PEM"
    "GOOGLE_SERVICE_ACCOUNT"
    "GOOGLE_APPLICATION_CREDENTIALS"
    "INSTATUS_API_KEY"
)

while IFS='=' read -r env_key _; do
    upper_key="${env_key^^}"
    for denied in "${DENIED_PATTERNS[@]}"; do
        if [[ "${upper_key}" == *"${denied}"* ]]; then
            die "Security violation: node agent refuses environment variable '${env_key}' (contains '${denied}'). Remove control-plane secrets from this host."
        fi
    done
done < <(env)

REQUIRED_VARS=(
    "NODE_ID"
    "NODE_REGION"
    "NODE_COUNTRY"
    "NODE_HOSTNAME"
    "API_BASE_URL"
    "NODE_SECRET"
)

MISSING_VARS=()
for var_name in "${REQUIRED_VARS[@]}"; do
    if [[ -z "${!var_name:-}" ]]; then
        MISSING_VARS+=("${var_name}")
    fi
done

if [[ ${#MISSING_VARS[@]} -gt 0 ]]; then
    die "Missing required environment variables: ${MISSING_VARS[*]}
Provide them in ${ENV_FILE} or export them before running node.sh."
fi

# Reject short or placeholder NODE_SECRET values
lower_node_secret="${NODE_SECRET,,}"
if (( ${#NODE_SECRET} < 32 )) || \
   [[ "${lower_node_secret}" == *"dev-node-secret"* ]] || \
   [[ "${lower_node_secret}" == *"replace-with"* ]] || \
   [[ "${lower_node_secret}" == *"changeme"* ]] || \
   [[ "${lower_node_secret}" == *"change-me"* ]] || \
   [[ "${lower_node_secret}" == *"placeholder"* ]]; then
    die "NODE_SECRET must be at least 32 characters and not a placeholder value (generate one with: openssl rand -hex 32)."
fi

# Resolve TOKEN_PUBLIC_KEY_PEM from either direct variable or file path
if [[ -z "${TOKEN_PUBLIC_KEY_PEM:-}" ]] && [[ -n "${TOKEN_PUBLIC_KEY_FILE:-}" ]]; then
    if [[ ! -r "${TOKEN_PUBLIC_KEY_FILE}" ]]; then
        die "TOKEN_PUBLIC_KEY_FILE='${TOKEN_PUBLIC_KEY_FILE}' does not exist or is not readable."
    fi
    TOKEN_PUBLIC_KEY_PEM="$(cat "${TOKEN_PUBLIC_KEY_FILE}")"
fi

if [[ -z "${TOKEN_PUBLIC_KEY_PEM:-}" ]]; then
    die "Missing required blind-token public key: set TOKEN_PUBLIC_KEY_PEM or TOKEN_PUBLIC_KEY_FILE."
fi

# Expand literal '\n' sequences if the PEM was supplied as a single-line string in .env
TOKEN_PUBLIC_KEY_PEM="${TOKEN_PUBLIC_KEY_PEM//\\n/$'\n'}"

if [[ "${TOKEN_PUBLIC_KEY_PEM}" != *"BEGIN PUBLIC KEY"* ]]; then
    die "TOKEN_PUBLIC_KEY_PEM does not contain a valid SPKI 'BEGIN PUBLIC KEY' header."
fi

if [[ ! "${NODE_COUNTRY}" =~ ^[A-Za-z]{2}$ ]]; then
    die "NODE_COUNTRY must be a 2-letter ISO country code (got '${NODE_COUNTRY}')."
fi
NODE_COUNTRY="${NODE_COUNTRY^^}"

# Optional label shown in the apps. Blank keeps the node id as the fallback.
NODE_LABEL="${NODE_LABEL:-}"
if [[ -n "${NODE_LABEL}" ]]; then
    if (( ${#NODE_LABEL} > 48 )) || \
       [[ "${NODE_LABEL}" =~ [[:cntrl:]] ]] || \
       [[ "${NODE_LABEL}" == *\'* ]] || \
       [[ "${NODE_LABEL}" == *\"* ]] || \
       [[ "${NODE_LABEL}" == *\\* ]] || \
       [[ "${NODE_LABEL}" == *\$* ]] || \
       [[ "${NODE_LABEL}" == *\`* ]]; then
        die "NODE_LABEL must be 1-48 characters and must not contain quotes, backslashes, dollar signs, backticks, or control characters."
    fi
fi

# Defaults for optional parameters
NODE_PORT="${NODE_PORT:-51820}"
NODE_AGENT_PORT="${NODE_AGENT_PORT:-3001}"
INTERNAL_AGENT_PORT="${INTERNAL_AGENT_PORT:-3002}"
NODE_BIND_HOST="${NODE_BIND_HOST:-127.0.0.1}"
NODE_AGENT_URL="${NODE_AGENT_URL:-https://${NODE_HOSTNAME}:${NODE_AGENT_PORT}}"
NODE_FREE_TIER="${NODE_FREE_TIER:-true}"
MAX_PEERS="${MAX_PEERS:-500}"
FREE_PEER_MAX_BYTES="${FREE_PEER_MAX_BYTES:-5368709120}"
PEER_IDLE_MS="${PEER_IDLE_MS:-1800000}"
FREE_SESSION_MAX_TTL_MS="${FREE_SESSION_MAX_TTL_MS:-21600000}"
PAID_SESSION_MAX_TTL_MS="${PAID_SESSION_MAX_TTL_MS:-86400000}"
LEGACY_V1_SUNSET_AT="${LEGACY_V1_SUNSET_AT:-}"
INSTATUS_DSN="${INSTATUS_DSN:-}"
INSTATUS_RELEASE="${INSTATUS_RELEASE:-}"
WG_INTERFACE="${WG_INTERFACE:-wg0}"
WG_ADDRESS="${WG_ADDRESS:-10.8.0.1/16}"
WG_SUBNET="${WG_SUBNET:-10.8.0.0/16}"
UNBOUND_LISTEN_IP="${UNBOUND_LISTEN_IP:-10.8.0.1}"
NODE_DNS="${NODE_DNS:-${UNBOUND_LISTEN_IP}}"
BUN_VERSION="${BUN_VERSION:-1.4.2}"
XRAY_VERSION="${XRAY_VERSION:-26.11.9}"
HYSTERIA2_VERSION="${HYSTERIA2_VERSION:-2.14.0}"
HYSTERIA2_SHA256="${HYSTERIA2_SHA256:-}"
VLESS_ENABLED="${VLESS_ENABLED:-false}"
VLESS_PORT="${VLESS_PORT:-443}"
XRAY_API_ENDPOINT="${XRAY_API_ENDPOINT:-127.0.0.1:10085}"
XRAY_INBOUND_TAG="${XRAY_INBOUND_TAG:-vless-reality-in}"
VLESS_REALITY_DEST="${VLESS_REALITY_DEST:-www.cloudflare.com:443}"
VLESS_REALITY_SNI="${VLESS_REALITY_SNI:-www.cloudflare.com}"
VLESS_REALITY_SHORT_IDS="${VLESS_REALITY_SHORT_IDS:-}"
VLESS_REALITY_FINGERPRINT="${VLESS_REALITY_FINGERPRINT:-chrome}"
HYSTERIA2_ENABLED="${HYSTERIA2_ENABLED:-false}"
HYSTERIA2_PORT="${HYSTERIA2_PORT:-443}"
HYSTERIA2_AUTH_PORT="${HYSTERIA2_AUTH_PORT:-3003}"
HYSTERIA2_STATS_PORT="${HYSTERIA2_STATS_PORT:-9999}"
HYSTERIA2_SNI="${HYSTERIA2_SNI:-${NODE_HOSTNAME}}"
HYSTERIA2_CERT_MODE="${HYSTERIA2_CERT_MODE:-acme}"

if [[ ! "${MAX_PEERS}" =~ ^[0-9]+$ ]] || (( MAX_PEERS < 1 || MAX_PEERS > 65000 )); then
    die "MAX_PEERS must be an integer between 1 and 65000 (got '${MAX_PEERS}')."
fi

log_info "Validated configuration for node '${NODE_ID}'${NODE_LABEL:+ (${NODE_LABEL})} (${NODE_REGION} / ${NODE_COUNTRY}) at ${NODE_HOSTNAME} (max peers: ${MAX_PEERS})"

# ------------------------------------------------------------------------------
# Stage 2: Install Packages, Official Caddy, Bun, and Optional VPN Binaries
# ------------------------------------------------------------------------------
log_step "2/8" "Installing system packages, WireGuard, Unbound, nftables, Caddy, Bun, and protocol binaries"

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    debian-archive-keyring \
    apt-transport-https \
    openssl \
    unzip \
    wireguard-tools \
    iproute2 \
    nftables \
    unbound \
    dns-root-data

if ! command -v caddy >/dev/null 2>&1; then
    log_info "Adding official Caddy apt repository and installing Caddy..."
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
        | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
        > /etc/apt/sources.list.d/caddy-stable.list
    chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    chmod o+r /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -y
    apt-get install -y caddy
else
    log_info "Caddy is already installed ($(caddy version))."
fi

CURRENT_BUN_VERSION=""
if [[ -x /usr/local/bin/bun ]]; then
    CURRENT_BUN_VERSION="$(/usr/local/bin/bun --version 2>/dev/null || true)"
fi

if [[ "${CURRENT_BUN_VERSION}" != "${BUN_VERSION}" ]]; then
    log_info "Installing Bun v${BUN_VERSION} to /usr/local/bin/bun..."
    export BUN_INSTALL="/usr/local"
    curl -fsSL https://bun.sh/install | bash -s "bun-v${BUN_VERSION}"
else
    log_info "Bun v${BUN_VERSION} is already installed at /usr/local/bin/bun."
fi

/usr/local/bin/bun --version >/dev/null || die "Bun installation verification failed."

HOST_ARCH_RAW="$(uname -m)"
case "${HOST_ARCH_RAW}" in
    x86_64|amd64)
        HOST_ARCH="amd64"
        ;;
    aarch64|arm64)
        HOST_ARCH="arm64"
        ;;
    *)
        die "Unsupported CPU architecture: ${HOST_ARCH_RAW}"
        ;;
esac

if [[ "${VLESS_ENABLED}" == "true" ]]; then
    if [[ ! -x /usr/local/bin/xray ]]; then
        if [[ "${HOST_ARCH}" == "amd64" ]]; then
            XRAY_ASSET="Xray-linux-64.zip"
        else
            XRAY_ASSET="Xray-linux-arm64-v8a.zip"
        fi
        XRAY_URL="https://github.com/XTLS/Xray-core/releases/download/v${XRAY_VERSION}/${XRAY_ASSET}"
        XRAY_TMP_DIR="$(mktemp -d)"
        log_info "Installing Xray-core v${XRAY_VERSION} (${HOST_ARCH}) to /usr/local/bin/xray..."
        if ! curl -fsSL "${XRAY_URL}" -o "${XRAY_TMP_DIR}/${XRAY_ASSET}" || \
           ! curl -fsSL "${XRAY_URL}.dgst" -o "${XRAY_TMP_DIR}/${XRAY_ASSET}.dgst"; then
            rm -rf "${XRAY_TMP_DIR}"
            die "Failed to download Xray-core v${XRAY_VERSION} (${XRAY_ASSET}) or digest."
        fi
        XRAY_EXPECTED_SHA="$(awk -F= '/^(SHA2-256|SHA256)[[:space:]]*=/ {gsub(/[[:space:]]/, "", $2); print tolower($2); exit}' "${XRAY_TMP_DIR}/${XRAY_ASSET}.dgst")"
        if [[ ! "${XRAY_EXPECTED_SHA}" =~ ^[0-9a-f]{64}$ ]]; then
            rm -rf "${XRAY_TMP_DIR}"
            die "Failed to parse SHA2-256 checksum from ${XRAY_ASSET}.dgst."
        fi
        if ! printf '%s  %s\n' "${XRAY_EXPECTED_SHA}" "${XRAY_TMP_DIR}/${XRAY_ASSET}" | sha256sum -c - >/dev/null 2>&1; then
            rm -rf "${XRAY_TMP_DIR}"
            die "SHA-256 verification failed for ${XRAY_ASSET}."
        fi
        if ! unzip -o -j "${XRAY_TMP_DIR}/${XRAY_ASSET}" xray -d "${XRAY_TMP_DIR}" >/dev/null || \
           ! install -m 0755 "${XRAY_TMP_DIR}/xray" /usr/local/bin/xray; then
            rm -rf "${XRAY_TMP_DIR}"
            die "Failed to extract or install Xray-core binary."
        fi
        rm -rf "${XRAY_TMP_DIR}"
        /usr/local/bin/xray version >/dev/null || die "Xray installation verification failed."
        log_info "Installed Xray-core v${XRAY_VERSION} to /usr/local/bin/xray."
    else
        log_info "Xray-core is already installed at /usr/local/bin/xray."
    fi
fi

if [[ "${HYSTERIA2_ENABLED}" == "true" ]]; then
    if [[ ! -x /usr/local/bin/hysteria ]]; then
        if [[ "${HOST_ARCH}" == "amd64" ]]; then
            HY2_ASSET="hysteria-linux-amd64"
            HY2_DEFAULT_SHA="fc25edff9948708cb00a4ff01f3bccde677660aca050133bb1ad46c6860362d2"
        else
            HY2_ASSET="hysteria-linux-arm64"
            HY2_DEFAULT_SHA="e7c52241299fe85aba11e9d36e85d8d88ddbb5799ac0e33d272219d20e313bab"
        fi
        if [[ -n "${HYSTERIA2_SHA256}" ]]; then
            HY2_EXPECTED_SHA="${HYSTERIA2_SHA256}"
        elif [[ "${HYSTERIA2_VERSION}" == "2.14.0" ]]; then
            HY2_EXPECTED_SHA="${HY2_DEFAULT_SHA}"
        else
            die "HYSTERIA2_SHA256 is required when installing custom HYSTERIA2_VERSION=${HYSTERIA2_VERSION}."
        fi
        HY2_URL="https://github.com/apernet/hysteria/releases/download/app%2Fv${HYSTERIA2_VERSION}/${HY2_ASSET}"
        HY2_TMP_DIR="$(mktemp -d)"
        log_info "Installing Hysteria 2 v${HYSTERIA2_VERSION} (${HOST_ARCH}) to /usr/local/bin/hysteria..."
        if ! curl -fsSL "${HY2_URL}" -o "${HY2_TMP_DIR}/${HY2_ASSET}"; then
            rm -rf "${HY2_TMP_DIR}"
            die "Failed to download Hysteria 2 v${HYSTERIA2_VERSION} (${HY2_ASSET})."
        fi
        if ! printf '%s  %s\n' "${HY2_EXPECTED_SHA}" "${HY2_TMP_DIR}/${HY2_ASSET}" | sha256sum -c - >/dev/null 2>&1; then
            rm -rf "${HY2_TMP_DIR}"
            die "SHA-256 verification failed for ${HY2_ASSET}."
        fi
        if ! install -m 0755 "${HY2_TMP_DIR}/${HY2_ASSET}" /usr/local/bin/hysteria; then
            rm -rf "${HY2_TMP_DIR}"
            die "Failed to install Hysteria 2 binary."
        fi
        rm -rf "${HY2_TMP_DIR}"
        /usr/local/bin/hysteria version >/dev/null || die "Hysteria 2 installation verification failed."
        log_info "Installed Hysteria 2 v${HYSTERIA2_VERSION} to /usr/local/bin/hysteria."
    else
        log_info "Hysteria 2 is already installed at /usr/local/bin/hysteria."
    fi
fi

# ------------------------------------------------------------------------------
# Stage 3: Zero-Log Hardening (journald volatile) & Kernel IPv4 Forwarding
# ------------------------------------------------------------------------------
log_step "3/8" "Applying zero-log volatile journald policy and kernel IP forwarding"

install -d -m 0755 /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/shuriko-volatile.conf <<'EOF'
[Journal]
Storage=volatile
ForwardToSyslog=no
ForwardToWall=no
RuntimeMaxUse=64M
EOF

systemctl restart systemd-journald
if [[ -d /var/log/journal ]]; then
    rm -rf /var/log/journal
    log_info "Removed persistent /var/log/journal directory; logs are now RAM-only."
fi

cat > /etc/sysctl.d/99-shuriko-vpn.conf <<'EOF'
net.ipv4.ip_forward = 1
net.ipv4.conf.all.src_valid_mark = 1
EOF
sysctl --system >/dev/null
log_info "Enabled net.ipv4.ip_forward=1"

# ------------------------------------------------------------------------------
# Stage 4: WireGuard Interface (wg0) Provisioning
# ------------------------------------------------------------------------------
log_step "4/8" "Configuring WireGuard interface (${WG_INTERFACE})"

install -d -m 0700 /etc/wireguard
WG_KEY_FILE="/etc/wireguard/${WG_INTERFACE}.key"
WG_PUB_FILE="/etc/wireguard/${WG_INTERFACE}.pub"
WG_CONF_FILE="/etc/wireguard/${WG_INTERFACE}.conf"

(
    umask 077
    if [[ -n "${WG_PRIVATE_KEY:-}" ]]; then
        printf '%s\n' "${WG_PRIVATE_KEY}" > "${WG_KEY_FILE}"
        wg pubkey < "${WG_KEY_FILE}" > "${WG_PUB_FILE}"
        log_info "Wrote provided WG_PRIVATE_KEY to ${WG_KEY_FILE}"
    elif [[ ! -s "${WG_KEY_FILE}" ]]; then
        wg genkey | tee "${WG_KEY_FILE}" | wg pubkey > "${WG_PUB_FILE}"
        log_info "Generated new WireGuard keypair at ${WG_KEY_FILE}"
    else
        wg pubkey < "${WG_KEY_FILE}" > "${WG_PUB_FILE}"
        log_info "Reusing existing WireGuard private key at ${WG_KEY_FILE}"
    fi
)

chmod 0600 "${WG_KEY_FILE}" "${WG_PUB_FILE}"
WG_PRIVATE_KEY_VALUE="$(tr -d '[:space:]' < "${WG_KEY_FILE}")"
WG_PUBLIC_KEY="$(tr -d '[:space:]' < "${WG_PUB_FILE}")"

(
    umask 077
    cat > "${WG_CONF_FILE}" <<EOF
[Interface]
Address = ${WG_ADDRESS}
ListenPort = ${NODE_PORT}
PrivateKey = ${WG_PRIVATE_KEY_VALUE}
SaveConfig = false
EOF
)
chmod 0600 "${WG_CONF_FILE}"
umask 022

systemctl enable "wg-quick@${WG_INTERFACE}.service" >/dev/null
if systemctl is-active --quiet "wg-quick@${WG_INTERFACE}.service"; then
    systemctl restart "wg-quick@${WG_INTERFACE}.service"
else
    systemctl start "wg-quick@${WG_INTERFACE}.service"
fi
log_info "WireGuard ${WG_INTERFACE} active on UDP :${NODE_PORT} (public key: ${WG_PUBLIC_KEY})"

# ------------------------------------------------------------------------------
# Stage 5: Dedicated nftables Firewall & Local Zero-Log Unbound DNS
# ------------------------------------------------------------------------------
log_step "5/8" "Configuring dedicated nftables ruleset and local Unbound DNS on ${UNBOUND_LISTEN_IP}"

cat > /etc/nftables.conf <<EOF
#!/usr/sbin/nft -f

flush ruleset

table inet vpn {
	chain input {
		type filter hook input priority filter; policy drop;
		iif "lo" accept
		ct state established,related accept
		icmp type echo-request accept
		icmpv6 type { echo-request, nd-neighbor-solicit, nd-neighbor-advert, nd-router-advert } accept
		# SSH, ACME HTTP-01, VLESS+REALITY TCP 443, node-agent TLS, WireGuard UDP, and Hysteria 2 UDP 443 only
		tcp dport { 22, 80, ${VLESS_PORT}, ${NODE_AGENT_PORT} } accept
		udp dport { ${NODE_PORT}, ${HYSTERIA2_PORT} } accept
		# Allow WireGuard tunnel peers to reach the local Unbound DNS resolver only
		iifname "${WG_INTERFACE}" ip saddr ${WG_SUBNET} udp dport 53 accept
		iifname "${WG_INTERFACE}" ip saddr ${WG_SUBNET} tcp dport 53 accept
	}

	chain postrouting {
		type nat hook postrouting priority srcnat; policy accept;
		ip saddr ${WG_SUBNET} masquerade
	}

	chain forward {
		type filter hook forward priority filter; policy accept;
		ip saddr ${WG_SUBNET} tcp dport 25 drop
		iifname "${WG_INTERFACE}" meta nfproto ipv6 drop
		iifname "${WG_INTERFACE}" accept
		oifname "${WG_INTERFACE}" ct state established,related accept
	}
}
EOF
chmod 0644 /etc/nftables.conf

systemctl enable nftables.service >/dev/null
systemctl restart nftables.service
log_info "Applied /etc/nftables.conf (default-drop input chain + NAT masquerade for ${WG_SUBNET} + outbound TCP/25 blocked)"

# Ensure systemd-resolved stub listener does not conflict and Unbound starts after wg0
install -d -m 0755 /etc/unbound/unbound.conf.d
cat > /etc/unbound/unbound.conf.d/shuriko-vpn.conf <<EOF
server:
	interface: ${UNBOUND_LISTEN_IP}
	access-control: ${WG_SUBNET} allow
	access-control: 127.0.0.0/8 allow
	verbosity: 0
	log-queries: no
	log-replies: no
	log-tag-queryreply: no
	log-local-actions: no
	logfile: ""
	use-syslog: no
	hide-identity: yes
	hide-version: yes
	qname-minimisation: yes
	do-ip4: yes
	do-ip6: yes
	prefetch: yes
EOF
chmod 0644 /etc/unbound/unbound.conf.d/shuriko-vpn.conf

install -d -m 0755 /etc/systemd/system/unbound.service.d
cat > /etc/systemd/system/unbound.service.d/shuriko-wg.conf <<EOF
[Unit]
After=network-online.target wg-quick@${WG_INTERFACE}.service
Requires=wg-quick@${WG_INTERFACE}.service
EOF
chmod 0644 /etc/systemd/system/unbound.service.d/shuriko-wg.conf

unbound-checkconf >/dev/null
systemctl daemon-reload
systemctl enable unbound.service >/dev/null
systemctl restart unbound.service
log_info "Unbound zero-log DNS resolver active on ${UNBOUND_LISTEN_IP}:53"

# ------------------------------------------------------------------------------
# Stage 6: Shuriko Node Agent Deployment & systemd Service
# ------------------------------------------------------------------------------
log_step "6/8" "Installing Shuriko Node Agent to ${INSTALL_DIR} and configuring systemd service"

if ! id -u shuriko-node >/dev/null 2>&1; then
    useradd --system --no-create-home --home-dir "${INSTALL_DIR}" --shell /usr/sbin/nologin shuriko-node
    log_info "Created dedicated system user 'shuriko-node'"
fi

umask 022
chmod 0755 /usr/local/bin/bun
install -d -m 0755 /opt "${INSTALL_DIR}" "${INSTALL_DIR}/packages" "${INSTALL_DIR}/backend"
cp -f "${REPO_ROOT}/package.json" "${REPO_ROOT}/bun.lock" "${REPO_ROOT}/tsconfig.json" "${INSTALL_DIR}/"
rm -rf "${INSTALL_DIR}/packages/token" "${INSTALL_DIR}/packages/error-report" "${INSTALL_DIR}/backend/node-agent" "${INSTALL_DIR}/node_modules"
cp -R "${REPO_ROOT}/packages/token" "${INSTALL_DIR}/packages/token"
cp -R "${REPO_ROOT}/packages/error-report" "${INSTALL_DIR}/packages/error-report"
cp -R "${REPO_ROOT}/backend/node-agent" "${INSTALL_DIR}/backend/node-agent"

pushd "${INSTALL_DIR}" >/dev/null
/usr/local/bin/bun install --frozen-lockfile
popd >/dev/null

install -d -m 0750 -o root -g shuriko-node "${CONFIG_DIR}"
PEM_FILE="${CONFIG_DIR}/token-public-key.pem"
NODE_ENV_OUT="${CONFIG_DIR}/node.env"

(
    umask 027
    printf '%s\n' "${TOKEN_PUBLIC_KEY_PEM}" > "${PEM_FILE}"
    chown root:shuriko-node "${PEM_FILE}"
    chmod 0640 "${PEM_FILE}"

    cat > "${NODE_ENV_OUT}" <<EOF
NODE_ID=${NODE_ID}
NODE_LABEL='${NODE_LABEL}'
NODE_REGION='${NODE_REGION}'
NODE_COUNTRY=${NODE_COUNTRY}
NODE_BIND_HOST=${NODE_BIND_HOST}
PORT=${INTERNAL_AGENT_PORT}
NODE_HOSTNAME=${NODE_HOSTNAME}
NODE_PORT=${NODE_PORT}
NODE_AGENT_URL=${NODE_AGENT_URL}
NODE_FREE_TIER=${NODE_FREE_TIER}
MAX_PEERS=${MAX_PEERS}
FREE_PEER_MAX_BYTES=${FREE_PEER_MAX_BYTES}
PEER_IDLE_MS=${PEER_IDLE_MS}
FREE_SESSION_MAX_TTL_MS=${FREE_SESSION_MAX_TTL_MS}
PAID_SESSION_MAX_TTL_MS=${PAID_SESSION_MAX_TTL_MS}
LEGACY_V1_SUNSET_AT=${LEGACY_V1_SUNSET_AT}
INSTATUS_DSN=${INSTATUS_DSN}
INSTATUS_RELEASE=${INSTATUS_RELEASE}
API_BASE_URL=${API_BASE_URL}
NODE_SECRET=${NODE_SECRET}
WG_DRIVER=cli
WG_INTERFACE=${WG_INTERFACE}
WG_PUBLIC_KEY=${WG_PUBLIC_KEY}
NODE_DNS=${NODE_DNS}
VLESS_ENABLED=${VLESS_ENABLED}
VLESS_PORT=${VLESS_PORT}
XRAY_API_ENDPOINT=${XRAY_API_ENDPOINT}
XRAY_INBOUND_TAG=${XRAY_INBOUND_TAG}
VLESS_REALITY_SNI=${VLESS_REALITY_SNI}
VLESS_REALITY_FINGERPRINT=${VLESS_REALITY_FINGERPRINT}
HYSTERIA2_ENABLED=${HYSTERIA2_ENABLED}
HYSTERIA2_PORT=${HYSTERIA2_PORT}
HYSTERIA2_AUTH_PORT=${HYSTERIA2_AUTH_PORT}
HYSTERIA2_STATS_URL=http://127.0.0.1:${HYSTERIA2_STATS_PORT}
HYSTERIA2_SNI=${HYSTERIA2_SNI}
HYSTERIA2_CERT_MODE=${HYSTERIA2_CERT_MODE}
EOF
    chown root:shuriko-node "${NODE_ENV_OUT}"
    chmod 0640 "${NODE_ENV_OUT}"
)
umask 022

cat > "${INSTALL_DIR}/start-node.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
TOKEN_PUBLIC_KEY_PEM="\$(cat "${PEM_FILE}")"
export TOKEN_PUBLIC_KEY_PEM
cd "${INSTALL_DIR}/backend/node-agent"
exec /usr/local/bin/bun run src/index.ts
EOF
chown -R root:shuriko-node "${INSTALL_DIR}"
chmod -R u=rwX,g=rX,o=rX "${INSTALL_DIR}"
chmod 0750 "${INSTALL_DIR}/start-node.sh"

cat > /etc/systemd/system/shuriko-node.service <<EOF
[Unit]
Description=Shuriko VPN Node Agent
After=network-online.target wg-quick@${WG_INTERFACE}.service unbound.service nftables.service
Wants=network-online.target unbound.service nftables.service
Requires=wg-quick@${WG_INTERFACE}.service

[Service]
Type=simple
User=shuriko-node
Group=shuriko-node
WorkingDirectory=${INSTALL_DIR}/backend/node-agent
EnvironmentFile=${NODE_ENV_OUT}
ExecStart=${INSTALL_DIR}/start-node.sh
Restart=always
RestartSec=3
StandardOutput=null
StandardError=journal

# Allow non-root service user to manage WireGuard peers via wg CLI
AmbientCapabilities=CAP_NET_ADMIN
CapabilityBoundingSet=CAP_NET_ADMIN
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadOnlyPaths=${INSTALL_DIR} ${CONFIG_DIR}

[Install]
WantedBy=multi-user.target
EOF
chmod 0644 /etc/systemd/system/shuriko-node.service

systemctl daemon-reload
systemctl enable shuriko-node.service >/dev/null
systemctl restart shuriko-node.service
log_info "shuriko-node.service started on ${NODE_BIND_HOST}:${INTERNAL_AGENT_PORT}"

# ------------------------------------------------------------------------------
# Stage 7: Caddy Public HTTPS Reverse Proxy (Auto-Detect IP Literal vs Domain)
# ------------------------------------------------------------------------------
log_step "7/8" "Configuring Caddy HTTPS proxy on :${NODE_AGENT_PORT} -> ${NODE_BIND_HOST}:${INTERNAL_AGENT_PORT}"

is_ip_literal() {
    local host="$1"
    # Match IPv4 literal (e.g. 203.0.113.10) or IPv6 literal (contains colon)
    if [[ "${host}" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || [[ "${host}" == *:* ]]; then
        return 0
    fi
    return 1
}

if is_ip_literal "${NODE_HOSTNAME}"; then
    log_info "Detected IP literal '${NODE_HOSTNAME}': configuring Let's Encrypt shortlived IP certificate profile"
    cat > /etc/caddy/Caddyfile <<EOF
# Managed by infra/systemd/node/node.sh — IP literal TLS configuration
{
	admin off
	default_sni ${NODE_HOSTNAME}
	# These loggers attach the full request, including the client address.
	log {
		exclude http.log.error http.handlers.reverse_proxy
	}
}

https://${NODE_HOSTNAME}:${NODE_AGENT_PORT} {
	tls {
		issuer acme {
			profile shortlived
			disable_tlsalpn_challenge
		}
	}

	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "no-referrer"
	}
	reverse_proxy ${NODE_BIND_HOST}:${INTERNAL_AGENT_PORT}
}
EOF
else
    log_info "Detected DNS domain '${NODE_HOSTNAME}': configuring standard automatic HTTPS"
    cat > /etc/caddy/Caddyfile <<EOF
# Managed by infra/systemd/node/node.sh — Domain TLS configuration
{
	admin off
	# These loggers attach the full request, including the client address.
	log {
		exclude http.log.error http.handlers.reverse_proxy
	}
}

https://${NODE_HOSTNAME}:${NODE_AGENT_PORT} {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "no-referrer"
	}
	reverse_proxy ${NODE_BIND_HOST}:${INTERNAL_AGENT_PORT}
}
EOF
fi
chmod 0644 /etc/caddy/Caddyfile

caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable caddy.service >/dev/null
systemctl restart caddy.service
log_info "Validated /etc/caddy/Caddyfile and restarted caddy.service"

# ------------------------------------------------------------------------------
# Stage 7b: Optional Xray-core (VLESS + REALITY) & Hysteria 2 + ACME Cert Sync
# ------------------------------------------------------------------------------
if [[ "${VLESS_ENABLED}" == "true" ]]; then
    log_info "Configuring Xray-core VLESS + REALITY on TCP :${VLESS_PORT} (zero-log, loopback gRPC ${XRAY_API_ENDPOINT})"
    if ! id -u shuriko-xray >/dev/null 2>&1; then
        useradd --system --no-create-home --shell /usr/sbin/nologin shuriko-xray
    fi
    install -d -m 0750 -o root -g shuriko-xray /etc/shuriko-xray
    if [[ ! -x /usr/local/bin/xray ]]; then
        die "VLESS_ENABLED=true requires /usr/local/bin/xray (install pinned Xray-core release binary first)."
    fi
    REALITY_KEY_FILE="/etc/shuriko-xray/reality.env"
    if [[ ! -s "${REALITY_KEY_FILE}" ]]; then
        umask 027
        XRAY_KEYS="$(/usr/local/bin/xray x25519)"
        REALITY_PRIV="$(printf '%s\n' "${XRAY_KEYS}" | awk '/Private/ {print $NF; exit}')"
        REALITY_PUB="$(printf '%s\n' "${XRAY_KEYS}" | awk '/Public|Password/ {print $NF; exit}')"
        [[ -n "${REALITY_PRIV}" && -n "${REALITY_PUB}" ]] || die "Failed to parse X25519 keys from xray x25519."
        REALITY_SID="${VLESS_REALITY_SHORT_IDS:-$(openssl rand -hex 8)}"
        cat > "${REALITY_KEY_FILE}" <<EOF
VLESS_REALITY_PRIVATE_KEY=${REALITY_PRIV}
VLESS_REALITY_PUBLIC_KEY=${REALITY_PUB}
VLESS_REALITY_SHORT_IDS=${REALITY_SID}
EOF
        chown root:shuriko-xray "${REALITY_KEY_FILE}"
        chmod 0640 "${REALITY_KEY_FILE}"
        umask 022
    fi
    # shellcheck disable=SC1090
    source "${REALITY_KEY_FILE}"
    grep -q '^VLESS_REALITY_PUBLIC_KEY=' "${NODE_ENV_OUT}" || printf 'VLESS_REALITY_PUBLIC_KEY=%s\n' "${VLESS_REALITY_PUBLIC_KEY}" >> "${NODE_ENV_OUT}"
    grep -q '^VLESS_REALITY_SHORT_IDS=' "${NODE_ENV_OUT}" || printf 'VLESS_REALITY_SHORT_IDS=%s\n' "${VLESS_REALITY_SHORT_IDS}" >> "${NODE_ENV_OUT}"

    cat > /etc/shuriko-xray/config.json <<EOF
{
  "log": {
    "loglevel": "none",
    "access": "none",
    "error": "none"
  },
  "stats": {},
  "policy": {
    "levels": {
      "0": {
        "statsUserUplink": true,
        "statsUserDownlink": true
      }
    }
  },
  "api": {
    "tag": "api",
    "listen": "${XRAY_API_ENDPOINT}",
    "services": ["HandlerService", "StatsService"]
  },
  "inbounds": [
    {
      "tag": "${XRAY_INBOUND_TAG}",
      "listen": "0.0.0.0",
      "port": ${VLESS_PORT},
      "protocol": "vless",
      "settings": {
        "clients": [],
        "decryption": "none"
      },
      "streamSettings": {
        "network": "tcp",
        "security": "reality",
        "realitySettings": {
          "show": false,
          "dest": "${VLESS_REALITY_DEST}",
          "xver": 0,
          "serverNames": ["${VLESS_REALITY_SNI}"],
          "privateKey": "${VLESS_REALITY_PRIVATE_KEY}",
          "shortIds": ["${VLESS_REALITY_SHORT_IDS}"]
        }
      }
    }
  ],
  "outbounds": [
    { "protocol": "freedom", "tag": "direct" },
    { "protocol": "blackhole", "tag": "block" }
  ],
  "routing": {
    "domainStrategy": "AsIs",
    "rules": [
      { "type": "field", "inboundTag": ["api"], "outboundTag": "api" },
      { "type": "field", "port": "25", "network": "tcp", "outboundTag": "block" }
    ]
  }
}
EOF
    chown root:shuriko-xray /etc/shuriko-xray/config.json
    chmod 0640 /etc/shuriko-xray/config.json
    install -m 0644 "${SCRIPT_DIR}/shuriko-xray.service" /etc/systemd/system/shuriko-xray.service
    systemctl daemon-reload
    systemctl enable --now shuriko-xray.service >/dev/null
    systemctl restart shuriko-node.service
fi

if [[ "${HYSTERIA2_ENABLED}" == "true" ]]; then
    log_info "Configuring Hysteria 2 on UDP :${HYSTERIA2_PORT} with Caddy ACME cert sync and localhost HTTP auth"
    if ! id -u shuriko-hysteria >/dev/null 2>&1; then
        useradd --system --no-create-home --shell /usr/sbin/nologin shuriko-hysteria
    fi
    if [[ ! -x /usr/local/bin/hysteria ]]; then
        die "HYSTERIA2_ENABLED=true requires /usr/local/bin/hysteria (install pinned Hysteria 2 release binary first)."
    fi
    install -d -m 0750 -o root -g shuriko-hysteria /etc/shuriko-hysteria
    HY2_STATS_SECRET="$(openssl rand -hex 24)"
    grep -q '^HYSTERIA2_STATS_SECRET=' "${NODE_ENV_OUT}" || printf 'HYSTERIA2_STATS_SECRET=%s\n' "${HY2_STATS_SECRET}" >> "${NODE_ENV_OUT}"
    HY2_STATS_SECRET="$(grep -E '^HYSTERIA2_STATS_SECRET=' "${NODE_ENV_OUT}" | head -n 1 | cut -d= -f2-)"

    cat > /etc/shuriko-hysteria/config.yaml <<EOF
listen: :${HYSTERIA2_PORT}
tls:
  cert: /etc/shuriko-hysteria/tls.crt
  key: /etc/shuriko-hysteria/tls.key
  sniGuard: disable
auth:
  type: http
  http:
    url: http://127.0.0.1:${HYSTERIA2_AUTH_PORT}/internal/hysteria/auth
    insecure: false
trafficStats:
  listen: 127.0.0.1:${HYSTERIA2_STATS_PORT}
  secret: ${HY2_STATS_SECRET}
outbounds:
  - name: direct
    type: direct
acl:
  inline:
    - reject(*:25)
EOF
    chown root:shuriko-hysteria /etc/shuriko-hysteria/config.yaml
    chmod 0640 /etc/shuriko-hysteria/config.yaml

    install -m 0755 "${SCRIPT_DIR}/shuriko-cert-sync.sh" /usr/local/sbin/shuriko-cert-sync.sh
    install -m 0644 "${SCRIPT_DIR}/shuriko-cert-sync.service" /etc/systemd/system/shuriko-cert-sync.service
    install -m 0644 "${SCRIPT_DIR}/shuriko-cert-sync.path" /etc/systemd/system/shuriko-cert-sync.path
    install -m 0644 "${SCRIPT_DIR}/shuriko-cert-sync.timer" /etc/systemd/system/shuriko-cert-sync.timer
    install -m 0644 "${SCRIPT_DIR}/shuriko-hysteria.service" /etc/systemd/system/shuriko-hysteria.service
    systemctl daemon-reload
    systemctl enable --now shuriko-cert-sync.path shuriko-cert-sync.timer >/dev/null
    for _ in {1..10}; do
        systemctl start shuriko-cert-sync.service >/dev/null 2>&1 || true
        if [[ -s /etc/shuriko-hysteria/tls.crt && -s /etc/shuriko-hysteria/tls.key ]]; then
            break
        fi
        sleep 1
    done
    systemctl enable --now shuriko-hysteria.service >/dev/null || true
    systemctl restart shuriko-node.service
fi

# ------------------------------------------------------------------------------
# Stage 8: Post-Boot Health Verification & Summary
# ------------------------------------------------------------------------------
log_step "8/8" "Verifying systemd services and Node Agent health check"

SERVICES=(
    "wg-quick@${WG_INTERFACE}.service"
    "nftables.service"
    "unbound.service"
    "shuriko-node.service"
    "caddy.service"
)
if [[ "${VLESS_ENABLED}" == "true" ]]; then
    SERVICES+=("shuriko-xray.service")
fi
if [[ "${HYSTERIA2_ENABLED}" == "true" ]]; then
    SERVICES+=("shuriko-cert-sync.timer")
fi

for svc in "${SERVICES[@]}"; do
    if systemctl is-active --quiet "${svc}"; then
        log_info "Service '${svc}' is active"
    else
        systemctl status "${svc}" --no-pager >&2 || true
        die "Service '${svc}' failed to start."
    fi
done

if [[ "${HYSTERIA2_ENABLED}" == "true" ]]; then
    if [[ -s /etc/shuriko-hysteria/tls.crt && -s /etc/shuriko-hysteria/tls.key ]]; then
        if systemctl is-active --quiet shuriko-hysteria.service; then
            log_info "Service 'shuriko-hysteria.service' is active"
        else
            systemctl status shuriko-hysteria.service --no-pager >&2 || true
            die "Service 'shuriko-hysteria.service' failed to start."
        fi
    else
        log_warn "Caddy ACME cert not yet synced to /etc/shuriko-hysteria/tls.crt; shuriko-cert-sync.path will start/reload Hysteria 2 once Caddy finishes ACME issuance."
    fi
fi

HEALTH_URL="http://${NODE_BIND_HOST}:${INTERNAL_AGENT_PORT}/healthz"
HEALTH_OK=0
for _ in {1..15}; do
    if curl -fsS "${HEALTH_URL}" 2>/dev/null | grep -q '"ok":true'; then
        HEALTH_OK=1
        break
    fi
    sleep 1
done

if [[ "${HEALTH_OK}" -ne 1 ]]; then
    journalctl -u shuriko-node.service -n 50 --no-pager >&2 || true
    die "Node agent did not respond with {\"ok\":true} on ${HEALTH_URL}"
fi
log_info "Node agent loopback health check passed (${HEALTH_URL})"

cat <<EOF

================================================================================
 Shuriko VPN Exit Node Provisioning Complete
================================================================================
 Node ID            : ${NODE_ID}${NODE_LABEL:+ (${NODE_LABEL})} (${NODE_REGION} / ${NODE_COUNTRY})
 WireGuard Endpoint : ${NODE_HOSTNAME}:${NODE_PORT}/udp (interface: ${WG_INTERFACE})
 WireGuard PubKey   : ${WG_PUBLIC_KEY}
 Tunnel Gateway/DNS : ${UNBOUND_LISTEN_IP} (Unbound zero-log resolver)
 Node Agent (Local) : http://${NODE_BIND_HOST}:${INTERNAL_AGENT_PORT}
 Node Agent (Public): ${NODE_AGENT_URL}
 Control Plane API  : ${API_BASE_URL}
 Prometheus Target  : ${NODE_AGENT_URL}/metrics
 Journald Mode      : volatile (RAM-only)
================================================================================
EOF
