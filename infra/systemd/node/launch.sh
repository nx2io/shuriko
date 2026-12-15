#!/usr/bin/env bash
# ==============================================================================
# Shuriko VPN — AWS Lightsail First-Boot Launch Script (infra/systemd/node/launch.sh)
# ==============================================================================
# Paste this script into AWS Lightsail's "Add launch script" box when creating a
# new Ubuntu 24.04 LTS instance. Before launching, replace:
#   1. HOSTNAME          — system hostname (leave empty to keep the image default)
#   2. GIT_REPO_SSH_URL  — your repository SSH URL (e.g. git@github.com:org/vpn.git)
#   3. SSH_PRIVATE_KEY   — your deploy RSA private key PEM block
#
# Optional: SSH_HOST_KEYS — pre-scanned `known_hosts` lines, for instances that
#   cannot reach the Git host (e.g. an IPv6-only host, since github.com has no
#   AAAA record and needs IPv4 egress or NAT64).
#
# What this script does on first boot (runs as root via cloud-init):
#   1. Sets the system hostname from HOSTNAME when that value is set
#   2. Installs git and openssh-client if missing
#   3. Writes the RSA private key to /home/ubuntu/.ssh/id_rsa (chmod 0600)
#   4. Derives /home/ubuntu/.ssh/id_rsa.pub via `ssh-keygen -y -f` (chmod 0644)
#   5. Adds the Git SSH host key to known_hosts and configures ~/.ssh/config
#   6. Clones the repository as the `ubuntu` user into /home/ubuntu/vpn
#
# SECURITY WARNING:
#   NEVER commit a real private key into this file in Git. Paste your private
#   key only inside your cloud provider's Launch Script field at boot time.
# ==============================================================================

set -euo pipefail
set +x

# ------------------------------------------------------------------------------
# Operator Configuration — Edit these values in the Lightsail Launch Script box
# ------------------------------------------------------------------------------
TARGET_USER="${TARGET_USER:-ubuntu}"
# Literal on purpose. Bash presets the HOSTNAME variable to the image default
# before this script runs, so ${HOSTNAME:-} cannot carry a new name.
HOSTNAME=""
GIT_REPO_SSH_URL="${GIT_REPO_SSH_URL:-git@github.com:OWNER/REPO.git}"
GIT_BRANCH="${GIT_BRANCH:-}"
CLONE_DIR="${CLONE_DIR:-}"
KEY_NAME="${KEY_NAME:-id_rsa}"

if [[ -z "${SSH_PRIVATE_KEY:-}" ]]; then
    read -r -d '' SSH_PRIVATE_KEY <<'EOF' || true
-----BEGIN OPENSSH PRIVATE KEY-----
REPLACE_WITH_YOUR_PRIVATE_RSA_KEY
-----END OPENSSH PRIVATE KEY-----
EOF
fi

# ------------------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------------------
log_step() {
    printf '\n==> [%s] %s\n' "$1" "$2"
}

log_info() {
    printf '    [OK] %s\n' "$1"
}

die() {
    printf '\n[ERROR] %s\n' "$1" >&2
    exit 1
}

parse_git_ssh_target() {
    local url="$1"
    local host=""
    local port="22"

    if [[ "${url}" =~ ^ssh://([^@]+@)?([^:/]+)(:([0-9]+))?/.*$ ]]; then
        host="${BASH_REMATCH[2]}"
        if [[ -n "${BASH_REMATCH[4]}" ]]; then
            port="${BASH_REMATCH[4]}"
        fi
    elif [[ "${url}" != *"://"* && "${url}" =~ ^([^@]+@)?([^:/]+):.+$ ]]; then
        host="${BASH_REMATCH[2]}"
    else
        die "GIT_REPO_SSH_URL must be an SSH Git URL (e.g. git@github.com:org/repo.git or ssh://git@host:22/org/repo.git). Got: '${url}'"
    fi

    if [[ -z "${host}" ]]; then
        die "Could not extract SSH hostname from GIT_REPO_SSH_URL='${url}'."
    fi

    GIT_SSH_HOST="${host}"
    GIT_SSH_PORT="${port}"
}

run_as_target_user() {
    if [[ "$(id -un)" == "${TARGET_USER}" ]]; then
        "$@"
    else
        sudo -H -u "${TARGET_USER}" -- "$@"
    fi
}

# ------------------------------------------------------------------------------
# Stage 1: Preflight Validation & Packages
# ------------------------------------------------------------------------------
log_step "1/4" "Validating launch configuration and prerequisites"

if [[ -n "${HOSTNAME}" ]]; then
    sudo hostnamectl set-hostname "${HOSTNAME}"
    log_info "Set hostname to ${HOSTNAME}"
fi

if [[ "${GIT_REPO_SSH_URL}" == *"OWNER/REPO.git"* ]] || [[ -z "${GIT_REPO_SSH_URL}" ]]; then
    die "Set GIT_REPO_SSH_URL to your real SSH repository URL before running launch.sh."
fi

if [[ "${SSH_PRIVATE_KEY}" == *"REPLACE_WITH_YOUR_PRIVATE_RSA_KEY"* ]] || [[ "${SSH_PRIVATE_KEY}" != *"PRIVATE KEY"* ]]; then
    die "Paste a valid RSA private key into SSH_PRIVATE_KEY before running launch.sh."
fi

if ! getent passwd "${TARGET_USER}" >/dev/null 2>&1; then
    die "Target Linux user '${TARGET_USER}' does not exist on this host."
fi

TARGET_HOME="$(getent passwd "${TARGET_USER}" | cut -d: -f6)"
TARGET_GROUP="$(id -gn "${TARGET_USER}")"
CLONE_DIR="${CLONE_DIR:-${TARGET_HOME}/vpn}"
SSH_DIR="${TARGET_HOME}/.ssh"
PRIVATE_KEY_PATH="${SSH_DIR}/${KEY_NAME}"
PUBLIC_KEY_PATH="${PRIVATE_KEY_PATH}.pub"
KNOWN_HOSTS_PATH="${SSH_DIR}/known_hosts"
SSH_CONFIG_PATH="${SSH_DIR}/config"

parse_git_ssh_target "${GIT_REPO_SSH_URL}"
log_info "Target user: ${TARGET_USER} (home: ${TARGET_HOME})"
log_info "Git SSH target: ${GIT_SSH_HOST}:${GIT_SSH_PORT} -> ${CLONE_DIR}"

MISSING_PKGS=()
command -v git >/dev/null 2>&1 || MISSING_PKGS+=("git")
command -v ssh-keygen >/dev/null 2>&1 || MISSING_PKGS+=("openssh-client")
command -v ssh-keyscan >/dev/null 2>&1 || MISSING_PKGS+=("openssh-client")

if [[ ${#MISSING_PKGS[@]} -gt 0 ]]; then
    if [[ "${EUID}" -ne 0 ]]; then
        die "Missing packages (${MISSING_PKGS[*]}) and not running as root."
    fi
    log_info "Installing missing packages: ${MISSING_PKGS[*]}"
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y >/dev/null
    apt-get install -y --no-install-recommends "${MISSING_PKGS[@]}" >/dev/null
fi

# ------------------------------------------------------------------------------
# Stage 2: Install RSA Private Key & Derive Matching Public Key
# ------------------------------------------------------------------------------
log_step "2/4" "Installing RSA keypair for ${TARGET_USER} under ${SSH_DIR}"

install -d -m 0700 -o "${TARGET_USER}" -g "${TARGET_GROUP}" "${SSH_DIR}"

write_private_key() {
    local dest="$1"
    # Web-console pastes routinely add CRLF endings and stray indentation, and
    # an indented base64 body makes ssh-keygen fail with a generic parse error.
    printf '%s\n' "${SSH_PRIVATE_KEY//$'\r'/}" \
        | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' > "${dest}"
}

key_first_line() {
    head -n 1 "$1" 2>/dev/null || true
}

report_key_problem() {
    local path="$1"
    local err="$2"
    local header
    header="$(key_first_line "${path}")"

    case "${header}" in
        ssh-*|ecdsa-sha2-*)
            die "SSH_PRIVATE_KEY holds a public key ('${header%% *}'). Paste the private key file instead, including its BEGIN/END lines."
            ;;
        PuTTY-User-Key-File-*)
            die "SSH_PRIVATE_KEY is a PuTTY .ppk file. Convert it with 'puttygen key.ppk -O private-openssh -o id_rsa' and paste the result."
            ;;
        "-----BEGIN ENCRYPTED PRIVATE KEY-----")
            die "SSH_PRIVATE_KEY is an encrypted PKCS#8 key, which ssh-keygen cannot load without a passphrase. Re-export it unencrypted: 'openssl pkcs8 -in key.pem -out id_rsa -nocrypt'."
            ;;
        "-----BEGIN PUBLIC KEY-----"|"-----BEGIN RSA PUBLIC KEY-----")
            die "SSH_PRIVATE_KEY holds a public key. Paste the private key file instead, including its BEGIN/END lines."
            ;;
    esac

    if grep -q '^Proc-Type: 4,ENCRYPTED' "${path}" 2>/dev/null; then
        die "SSH_PRIVATE_KEY is a legacy encrypted PEM key. OpenSSL 3 (Ubuntu 24.04) refuses its cipher, which is what 'error in libcrypto' means. Convert it on a machine that can read it with 'ssh-keygen -p -m PEM -N \"\" -f id_rsa', or generate a fresh key."
    fi

    if [[ "${err}" == *passphrase* || "${err}" == *Passphrase* ]]; then
        die "SSH_PRIVATE_KEY is passphrase-protected. Decrypt it with 'ssh-keygen -p -N \"\" -f id_rsa' and paste the unencrypted key."
    fi

    die "ssh-keygen could not parse ${path}: ${err:-no error output}. Regenerate an unencrypted key with 'ssh-keygen -t rsa -b 4096 -m PEM -N \"\" -f id_rsa' and paste the whole file, BEGIN/END lines included."
}

(
    umask 077
    write_private_key "${PRIVATE_KEY_PATH}"
)
chmod 0600 "${PRIVATE_KEY_PATH}"
if [[ "${EUID}" -eq 0 ]]; then
    chown "${TARGET_USER}:${TARGET_GROUP}" "${PRIVATE_KEY_PATH}"
fi

KEY_ERR_FILE="$(mktemp)"
if ! ssh-keygen -y -P "" -f "${PRIVATE_KEY_PATH}" > "${PUBLIC_KEY_PATH}" 2> "${KEY_ERR_FILE}"; then
    KEY_ERROR="$(tr '\n' ' ' < "${KEY_ERR_FILE}" | sed -e 's/[[:space:]]*$//')"
    rm -f "${PUBLIC_KEY_PATH}" "${KEY_ERR_FILE}"
    report_key_problem "${PRIVATE_KEY_PATH}" "${KEY_ERROR}"
fi
rm -f "${KEY_ERR_FILE}"
chmod 0644 "${PUBLIC_KEY_PATH}"
if [[ "${EUID}" -eq 0 ]]; then
    chown "${TARGET_USER}:${TARGET_GROUP}" "${PUBLIC_KEY_PATH}"
fi
log_info "Installed private key (${PRIVATE_KEY_PATH}) and derived public key (${PUBLIC_KEY_PATH})"

# ------------------------------------------------------------------------------
# Stage 3: Configure SSH Host Trust & Client Config
# ------------------------------------------------------------------------------
log_step "3/4" "Configuring known_hosts and SSH client config for ${GIT_SSH_HOST}"

touch "${KNOWN_HOSTS_PATH}"
chmod 0644 "${KNOWN_HOSTS_PATH}"

if [[ "${GIT_SSH_PORT}" == "22" ]]; then
    ssh-keygen -R "${GIT_SSH_HOST}" -f "${KNOWN_HOSTS_PATH}" >/dev/null 2>&1 || true
else
    ssh-keygen -R "[${GIT_SSH_HOST}]:${GIT_SSH_PORT}" -f "${KNOWN_HOSTS_PATH}" >/dev/null 2>&1 || true
fi

SCANNED_KEYS=""
if [[ -n "${SSH_HOST_KEYS:-}" ]]; then
    # Escape hatch for hosts that cannot reach the Git server directly (e.g. an
    # IPv6-only instance, since github.com publishes no AAAA record). Paste the
    # output of `ssh-keyscan github.com` from a machine that can.
    SCANNED_KEYS="${SSH_HOST_KEYS}"
else
    SCAN_KEYS_FILE="$(mktemp)"
    SCAN_ERR_FILE="$(mktemp)"
    : > "${SCAN_KEYS_FILE}"
    : > "${SCAN_ERR_FILE}"

    # Scan each address family explicitly: the default lookup can spend its whole
    # timeout on an unreachable IPv4 address and never try the IPv6 one.
    for attempt in 1 2 3 4 5; do
        ssh-keyscan -T 5 -4 -p "${GIT_SSH_PORT}" -H "${GIT_SSH_HOST}" >> "${SCAN_KEYS_FILE}" 2>> "${SCAN_ERR_FILE}" || true
        ssh-keyscan -T 5 -6 -p "${GIT_SSH_PORT}" -H "${GIT_SSH_HOST}" >> "${SCAN_KEYS_FILE}" 2>> "${SCAN_ERR_FILE}" || true
        if [[ -s "${SCAN_KEYS_FILE}" ]]; then
            break
        fi
        sleep 2
    done
    SCANNED_KEYS="$(awk 'NF && !seen[$0]++' "${SCAN_KEYS_FILE}")"
    SCAN_ERRORS="$(tr '\n' ' ' < "${SCAN_ERR_FILE}" | sed -e 's/[[:space:]]*$//')"
    rm -f "${SCAN_KEYS_FILE}" "${SCAN_ERR_FILE}"
fi

if [[ -z "${SCANNED_KEYS}" ]]; then
    HOST_HINT=""
    case "${GIT_SSH_HOST}" in
        github.com|ssh.github.com|*.github.com)
            HOST_HINT=" github.com publishes no AAAA record, so an IPv6-only instance needs IPv4 egress (a public IPv4 address or NAT64/DNS64) before it can reach the repository."
            ;;
    esac
    die "ssh-keyscan could not reach ${GIT_SSH_HOST}:${GIT_SSH_PORT} over IPv4 or IPv6 (${SCAN_ERRORS:-no output}).${HOST_HINT} Set SSH_HOST_KEYS to paste known_hosts lines and skip the scan."
fi
printf '%s\n' "${SCANNED_KEYS}" >> "${KNOWN_HOSTS_PATH}"

if [[ "${EUID}" -eq 0 ]]; then
    chown "${TARGET_USER}:${TARGET_GROUP}" "${KNOWN_HOSTS_PATH}"
fi
log_info "Added ${GIT_SSH_HOST}:${GIT_SSH_PORT} host key to ${KNOWN_HOSTS_PATH}"

BEGIN_MARKER="# >>> shuriko-launch-ssh (${GIT_SSH_HOST}) >>>"
END_MARKER="# <<< shuriko-launch-ssh (${GIT_SSH_HOST}) <<<"

touch "${SSH_CONFIG_PATH}"
chmod 0600 "${SSH_CONFIG_PATH}"

TMP_SSH_CONFIG="$(mktemp)"
awk -v start="${BEGIN_MARKER}" -v end="${END_MARKER}" '
    $0 == start { skip = 1; next }
    $0 == end { skip = 0; next }
    !skip { print }
' "${SSH_CONFIG_PATH}" > "${TMP_SSH_CONFIG}"

cat >> "${TMP_SSH_CONFIG}" <<EOF
${BEGIN_MARKER}
Host ${GIT_SSH_HOST}
    HostName ${GIT_SSH_HOST}
    Port ${GIT_SSH_PORT}
    IdentityFile ${PRIVATE_KEY_PATH}
    IdentitiesOnly yes
    StrictHostKeyChecking yes
${END_MARKER}
EOF

mv "${TMP_SSH_CONFIG}" "${SSH_CONFIG_PATH}"
chmod 0600 "${SSH_CONFIG_PATH}"
if [[ "${EUID}" -eq 0 ]]; then
    chown "${TARGET_USER}:${TARGET_GROUP}" "${SSH_CONFIG_PATH}"
fi
log_info "Configured ${SSH_CONFIG_PATH} to use ${PRIVATE_KEY_PATH} for ${GIT_SSH_HOST}"

# ------------------------------------------------------------------------------
# Stage 4: Clone Repository Over SSH as Target User
# ------------------------------------------------------------------------------
log_step "4/4" "Cloning repository into ${CLONE_DIR} as ${TARGET_USER}"

CLONE_PARENT="$(dirname "${CLONE_DIR}")"
install -d -m 0755 -o "${TARGET_USER}" -g "${TARGET_GROUP}" "${CLONE_PARENT}"

GIT_SSH_CMD="ssh -i ${PRIVATE_KEY_PATH} -o IdentitiesOnly=yes -o UserKnownHostsFile=${KNOWN_HOSTS_PATH} -o StrictHostKeyChecking=yes"

if [[ -d "${CLONE_DIR}/.git" ]]; then
    log_info "Repository already exists at ${CLONE_DIR}; skipping clone."
else
    CLONE_ARGS=(git clone)
    if [[ -n "${GIT_BRANCH}" ]]; then
        CLONE_ARGS+=(--branch "${GIT_BRANCH}" --single-branch)
    fi
    CLONE_ARGS+=("${GIT_REPO_SSH_URL}" "${CLONE_DIR}")

    run_as_target_user env "GIT_SSH_COMMAND=${GIT_SSH_CMD}" "${CLONE_ARGS[@]}"
    log_info "Cloned ${GIT_REPO_SSH_URL} into ${CLONE_DIR}"
fi

if [[ -f "${CLONE_DIR}/infra/systemd/node/node.sh" ]]; then
    chmod +x "${CLONE_DIR}/infra/systemd/node/node.sh"
fi

printf '\n==============================================================================\n'
printf 'Shuriko VPN Launch Script Complete\n'
printf '  Hostname    : %s\n' "$(hostnamectl --static 2>/dev/null || hostname)"
printf '  SSH Keypair : %s / %s\n' "${PRIVATE_KEY_PATH}" "${PUBLIC_KEY_PATH}"
printf '  Repository  : %s\n' "${CLONE_DIR}"
printf '\nNext steps after SSH login as %s:\n' "${TARGET_USER}"
printf '  1. cd %s\n' "${CLONE_DIR}"
printf '  2. Create infra/systemd/node/.env (or paste output from `bun run node:config`)\n'
printf '  3. sudo ./infra/systemd/node/node.sh\n'
printf '==============================================================================\n'
