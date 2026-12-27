#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# ==============================================================================
# Shuriko VPN — Native systemd Control Plane API Bootstrap (Ubuntu 24.04 LTS)
# ==============================================================================
# Provisions an Ubuntu 24.04 host to run `backend/api` natively under systemd
# behind a zero-access-log Caddy HTTPS reverse proxy (no Docker required).
#
# Usage:
#   cp infra/systemd/api/.env.example infra/systemd/api/.env
#   # Fill in secrets and file paths in infra/systemd/api/.env
#   sudo ./infra/systemd/api/setup.sh
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
ENV_INPUT="${API_ENV_FILE:-${SCRIPT_DIR}/.env}"
INSTALL_DIR="${INSTALL_DIR:-/opt/shuriko-api}"
CONFIG_DIR="/etc/shuriko"
API_ENV_OUT="${CONFIG_DIR}/api.env"
SIGNING_KEY_OUT="${CONFIG_DIR}/signing-key.pem"
SERVICE_ACCOUNT_OUT="${CONFIG_DIR}/firebase-service-account.json"
SERVICE_USER="shuriko-api"

log_step() { printf '\n==> [%s] %s\n' "$1" "$2"; }
log_info() { printf '    [OK] %s\n' "$1"; }
die() { printf '\n[ERROR] %s\n' "$1" >&2; exit 1; }

if [[ "${EUID}" -ne 0 ]]; then
    die "Run this script as root (sudo ./infra/systemd/api/setup.sh)."
fi

if [[ ! -f "${ENV_INPUT}" ]]; then
    die "Missing environment file at '${ENV_INPUT}'. Copy infra/systemd/api/.env.example to infra/systemd/api/.env first."
fi

# Load operator environment values
set -a
# shellcheck source=/dev/null
source "${ENV_INPUT}"
set +a

: "${PUBLIC_HOST:?PUBLIC_HOST must be set in ${ENV_INPUT}}"
: "${REDIS_URL:?REDIS_URL must be set in ${ENV_INPUT}}"
: "${NODE_SECRET:?NODE_SECRET must be set in ${ENV_INPUT}}"
: "${IP_HASH_SALT:?IP_HASH_SALT must be set in ${ENV_INPUT}}"
: "${FIREBASE_PROJECT_ID:?FIREBASE_PROJECT_ID must be set in ${ENV_INPUT}}"
: "${FIREBASE_API_KEY:?FIREBASE_API_KEY must be set in ${ENV_INPUT}}"

PORT="${PORT:-3000}"

# ------------------------------------------------------------------------------
# Stage 1: Install base packages, Caddy, and Bun
# ------------------------------------------------------------------------------
log_step "1/6" "Installing system dependencies, Caddy, and Bun"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl unzip ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

if ! command -v caddy >/dev/null 2>&1; then
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq
    apt-get install -y -qq caddy
fi
log_info "Caddy installed ($(caddy version | head -n1))"

if [[ ! -x /usr/local/bin/bun ]]; then
    BUN_INSTALL=/usr/local curl -fsSL https://bun.sh/install | bash >/dev/null
fi
log_info "Bun installed ($(/usr/local/bin/bun --version))"

# ------------------------------------------------------------------------------
# Stage 2: Create unprivileged service user & secure config directory
# ------------------------------------------------------------------------------
log_step "2/6" "Creating ${SERVICE_USER} user and ${CONFIG_DIR}"
if ! id -u "${SERVICE_USER}" >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin "${SERVICE_USER}"
fi

install -d -m 0750 -o root -g "${SERVICE_USER}" "${CONFIG_DIR}"

if [[ -n "${TOKEN_SIGNING_KEY_FILE:-}" ]]; then
    [[ -f "${TOKEN_SIGNING_KEY_FILE}" ]] || die "TOKEN_SIGNING_KEY_FILE '${TOKEN_SIGNING_KEY_FILE}' not found."
    install -m 0640 -o root -g "${SERVICE_USER}" "${TOKEN_SIGNING_KEY_FILE}" "${SIGNING_KEY_OUT}"
    log_info "Installed signing key to ${SIGNING_KEY_OUT}"
fi

if [[ -n "${GOOGLE_SERVICE_ACCOUNT_FILE:-}" ]]; then
    [[ -f "${GOOGLE_SERVICE_ACCOUNT_FILE}" ]] || die "GOOGLE_SERVICE_ACCOUNT_FILE '${GOOGLE_SERVICE_ACCOUNT_FILE}' not found."
    install -m 0640 -o root -g "${SERVICE_USER}" "${GOOGLE_SERVICE_ACCOUNT_FILE}" "${SERVICE_ACCOUNT_OUT}"
    log_info "Installed Firebase service account to ${SERVICE_ACCOUNT_OUT}"
fi

# ------------------------------------------------------------------------------
# Stage 3: Sync workspace into ${INSTALL_DIR} and install dependencies
# ------------------------------------------------------------------------------
log_step "3/6" "Syncing application workspace to ${INSTALL_DIR}"
install -d -m 0755 "${INSTALL_DIR}"
cp -a "${REPO_ROOT}/package.json" "${REPO_ROOT}/bun.lock" "${REPO_ROOT}/tsconfig.json" "${INSTALL_DIR}/"
rm -rf "${INSTALL_DIR}/packages" "${INSTALL_DIR}/backend"
mkdir -p "${INSTALL_DIR}/packages" "${INSTALL_DIR}/backend"
cp -a "${REPO_ROOT}/packages/token" "${REPO_ROOT}/packages/error-report" "${INSTALL_DIR}/packages/"
cp -a "${REPO_ROOT}/backend/api" "${INSTALL_DIR}/backend/"
cp -a "${REPO_ROOT}/backend/node-agent" "${INSTALL_DIR}/backend/"

(
    cd "${INSTALL_DIR}"
    /usr/local/bin/bun install --frozen-lockfile --production
)
log_info "Dependencies installed in ${INSTALL_DIR}"

# ------------------------------------------------------------------------------
# Stage 4: Write runtime environment & launcher
# ------------------------------------------------------------------------------
log_step "4/6" "Writing ${API_ENV_OUT} and hardened launcher"
(
    umask 027
    cp "${ENV_INPUT}" "${API_ENV_OUT}"
    if [[ -f "${SERVICE_ACCOUNT_OUT}" ]]; then
        grep -q '^GOOGLE_SERVICE_ACCOUNT=' "${API_ENV_OUT}" || echo "GOOGLE_SERVICE_ACCOUNT=${SERVICE_ACCOUNT_OUT}" >> "${API_ENV_OUT}"
    fi
    chown root:"${SERVICE_USER}" "${API_ENV_OUT}"
    chmod 0640 "${API_ENV_OUT}"
)

cat > "${INSTALL_DIR}/start-api.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
if [[ -f "${SIGNING_KEY_OUT}" && -z "\${TOKEN_SIGNING_KEY_PEM:-}" ]]; then
    TOKEN_SIGNING_KEY_PEM="\$(cat "${SIGNING_KEY_OUT}")"
    export TOKEN_SIGNING_KEY_PEM
fi
cd "${INSTALL_DIR}/backend/api"
exec /usr/local/bin/bun run src/index.ts
EOF

chown -R root:"${SERVICE_USER}" "${INSTALL_DIR}"
chmod -R u=rwX,g=rX,o=rX "${INSTALL_DIR}"
chmod 0750 "${INSTALL_DIR}/start-api.sh"

# ------------------------------------------------------------------------------
# Stage 5: Install & start shuriko-api.service
# ------------------------------------------------------------------------------
log_step "5/6" "Installing shuriko-api.service"
cat > /etc/systemd/system/shuriko-api.service <<EOF
[Unit]
Description=Shuriko VPN Control Plane API
After=network-online.target redis-server.service
Wants=network-online.target redis-server.service

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${INSTALL_DIR}/backend/api
EnvironmentFile=${API_ENV_OUT}
ExecStart=${INSTALL_DIR}/start-api.sh
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal

# Hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadOnlyPaths=${INSTALL_DIR} ${CONFIG_DIR}

[Install]
WantedBy=multi-user.target
EOF
chmod 0644 /etc/systemd/system/shuriko-api.service

systemctl daemon-reload
systemctl enable shuriko-api.service >/dev/null
systemctl restart shuriko-api.service
log_info "shuriko-api.service started on 127.0.0.1:${PORT}"

# ------------------------------------------------------------------------------
# Stage 6: Configure Caddy HTTPS reverse proxy (access logs off)
# ------------------------------------------------------------------------------
log_step "6/6" "Configuring Caddy HTTPS proxy for ${PUBLIC_HOST} -> 127.0.0.1:${PORT}"
cat > /etc/caddy/Caddyfile <<EOF
# Managed by infra/systemd/api/setup.sh
{
	admin off
	# These loggers attach the full request, including the client address.
	log {
		exclude http.log.error http.handlers.reverse_proxy
	}
}

${PUBLIC_HOST} {
	log {
		output discard
	}
	reverse_proxy 127.0.0.1:${PORT}
}
EOF
chmod 0644 /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable caddy.service >/dev/null
systemctl restart caddy.service
log_info "Caddy validated and restarted"

printf '\nDone. Verify health:\n  curl -fsS http://127.0.0.1:%s/healthz\n  curl -fsS https://%s/healthz\n' "${PORT}" "${PUBLIC_HOST}"
