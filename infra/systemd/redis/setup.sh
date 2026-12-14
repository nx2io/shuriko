#!/usr/bin/env bash
# ==============================================================================
# Shuriko VPN — Ubuntu 24.04 Redis bootstrap (infra/systemd/redis/setup.sh)
# ==============================================================================
# Installs redis-server on the API host and configures it for this control plane:
#   - Listens on this server's IPv4 address and on 127.0.0.1
#   - Opens TCP 6379 to that address in ufw (or firewalld) and in nftables
#     input chains whose policy is drop or reject
#   - Requires a password (generated once, reused on later runs)
#   - AOF enabled (everysec) + RDB fallback so spent blind-token hashes survive
#     restarts until their TTL expires; no user data is persisted in spent:* keys
#   - maxmemory with noeviction so spent-token tombstones are never silently evicted
#     before expiry (central token redemption fails closed on OOM)
#   - Dangerous admin commands disabled (CONFIG, FLUSHALL, FLUSHDB, DEBUG, ...)
#   - vm.overcommit_memory=1, a larger somaxconn, and transparent hugepages off
#
# Run on the Redis host:
#   sudo ./infra/systemd/redis/setup.sh
#
# Optional environment:
#   REDIS_BIND        IPv4 to bind when REDIS_ALLOW_FROM is non-loopback (default: source address of the default route)
#   REDIS_ALLOW_FROM  source IP or CIDR allowed to connect (default: 127.0.0.1/32 loopback-only; 0.0.0.0/0 is refused)
#   REDIS_PASSWORD    alphanumeric password to set on first run
#   REDIS_MAXMEMORY   Redis maxmemory value (default 1024mb), for example 512mb
# ==============================================================================

set -euo pipefail

PASSWORD_FILE="/etc/shuriko/redis.env"
REDIS_CONFIG="/etc/redis/shuriko.conf"
DROPIN_DIR="/etc/systemd/system/redis-server.service.d"
SYSCTL_FILE="/etc/sysctl.d/99-shuriko-redis.conf"
THP_UNIT="/etc/systemd/system/shuriko-disable-thp.service"
FIREWALL_HELPER="/usr/local/sbin/shuriko-redis-firewall.sh"
FIREWALL_UNIT="/etc/systemd/system/shuriko-redis-firewall.service"
REDIS_MAXMEMORY="${REDIS_MAXMEMORY:-1024mb}"
REDIS_PORT="6379"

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

valid_ipv4() {
    local ip="$1" octet
    [[ "${ip}" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1
    for octet in "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}" "${BASH_REMATCH[4]}"; do
        if ((10#${octet} > 255)); then
            return 1
        fi
    done
}

# ------------------------------------------------------------------------------
# Stage 1: Preflight
# ------------------------------------------------------------------------------
log_step "1/7" "Preflight checks"

if [[ "${EUID}" -ne 0 ]]; then
    die "Run this script as root (sudo ./infra/systemd/redis/setup.sh)."
fi

if [[ -f /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    if [[ "${ID:-}" != "ubuntu" ]]; then
        log_warn "Detected OS '${ID:-unknown}' (expected Ubuntu 24.04). Continuing with apt."
    elif [[ "${VERSION_ID:-}" != "24.04" ]]; then
        log_warn "Detected Ubuntu ${VERSION_ID:-unknown} (this script targets 24.04)."
    else
        log_info "Detected Ubuntu ${VERSION_ID} LTS."
    fi
else
    die "Cannot detect the operating system (/etc/os-release is missing)."
fi

if [[ ! "${REDIS_MAXMEMORY}" =~ ^[0-9]+[kKmMgG][bB]?$ ]]; then
    die "REDIS_MAXMEMORY must look like 256mb or 1gb (got '${REDIS_MAXMEMORY}')."
fi

if [[ -n "${REDIS_PASSWORD:-}" && ! "${REDIS_PASSWORD}" =~ ^[A-Za-z0-9]+$ ]]; then
    die "REDIS_PASSWORD must be alphanumeric so it is safe in redis.conf and in REDIS_URL."
fi

if [[ -n "${REDIS_BIND:-}" ]] && ! valid_ipv4 "${REDIS_BIND}"; then
    die "REDIS_BIND must be an IPv4 address (got '${REDIS_BIND}')."
fi

if [[ "${REDIS_BIND:-}" == "0.0.0.0" || "${REDIS_BIND:-}" == 127.* ]]; then
    die "REDIS_BIND must be this server's address (got '${REDIS_BIND}')."
fi

REDIS_ALLOW_FROM="${REDIS_ALLOW_FROM:-127.0.0.1/32}"
if [[ ! "${REDIS_ALLOW_FROM}" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}(/([0-9]|[1-2][0-9]|3[0-2]))?$ && ! "${REDIS_ALLOW_FROM}" =~ ^[0-9A-Fa-f:]+(/([0-9]|[1-9][0-9]|1[0-1][0-9]|12[0-8]))?$ ]]; then
    die "REDIS_ALLOW_FROM must be an IP or CIDR (got '${REDIS_ALLOW_FROM}')."
fi
if [[ "${REDIS_ALLOW_FROM}" == "0.0.0.0/0" || "${REDIS_ALLOW_FROM}" == "::/0" ]]; then
    die "REDIS_ALLOW_FROM refuses wildcard '${REDIS_ALLOW_FROM}'. Specify the API host IP/CIDR or leave default 127.0.0.1/32."
fi
LOOPBACK_ONLY=0
if [[ "${REDIS_ALLOW_FROM}" == "127.0.0.1" || "${REDIS_ALLOW_FROM}" == "127.0.0.1/32" || "${REDIS_ALLOW_FROM}" == "::1" || "${REDIS_ALLOW_FROM}" == "::1/128" ]]; then
    LOOPBACK_ONLY=1
fi

# ------------------------------------------------------------------------------
# Stage 2: Install Redis
# ------------------------------------------------------------------------------
log_step "2/7" "Install redis-server"

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y redis-server openssl iproute2 ufw

if ! id redis >/dev/null 2>&1; then
    die "The redis package did not create the redis user."
fi

log_info "Installed $(redis-server --version | awk '{print $1, $2, $3}')"

# ------------------------------------------------------------------------------
# Stage 3: Kernel settings and transparent hugepages
# ------------------------------------------------------------------------------
log_step "3/7" "Kernel settings"

install -d -m 0755 /etc/sysctl.d
cat > "${SYSCTL_FILE}" <<'EOF'
# Redis background work can fork. Overcommit lets that fork succeed.
vm.overcommit_memory = 1
# Match Redis tcp-backlog.
net.core.somaxconn = 1024
EOF
sysctl -p "${SYSCTL_FILE}" >/dev/null
log_info "Applied ${SYSCTL_FILE}"

cat > "${THP_UNIT}" <<'EOF'
[Unit]
Description=Disable Transparent Huge Pages for Redis
DefaultDependencies=no
Before=redis-server.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'for f in /sys/kernel/mm/transparent_hugepage/enabled /sys/kernel/mm/transparent_hugepage/defrag; do if [ -w "$f" ]; then printf never > "$f"; fi; done'

[Install]
WantedBy=redis-server.service
EOF

systemctl daemon-reload
systemctl enable --now shuriko-disable-thp.service
log_info "Transparent hugepages unit enabled"

# ------------------------------------------------------------------------------
# Stage 4: Password and Redis config
# ------------------------------------------------------------------------------
log_step "4/7" "Write Redis config"

if [[ "${LOOPBACK_ONLY}" -eq 1 ]]; then
    SERVER_IP="127.0.0.1"
    REDIS_BIND_LINE="bind 127.0.0.1 -::1"
    log_info "REDIS_ALLOW_FROM is loopback (${REDIS_ALLOW_FROM}); Redis will listen on 127.0.0.1 only"
else
    if [[ -n "${REDIS_BIND:-}" ]]; then
        SERVER_IP="${REDIS_BIND}"
    else
        SERVER_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{
            for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit }
        }')"
    fi

    if [[ -z "${SERVER_IP}" ]] || ! valid_ipv4 "${SERVER_IP}"; then
        die "Could not detect this server's IPv4 address. Set REDIS_BIND and rerun."
    fi

    if [[ "${SERVER_IP}" == "0.0.0.0" || "${SERVER_IP}" == 127.* ]]; then
        die "Detected ${SERVER_IP}. Set REDIS_BIND to this server's address and rerun."
    fi

    REDIS_BIND_LINE="bind 127.0.0.1 ${SERVER_IP} -::1"
    log_info "Redis will listen on ${SERVER_IP} and 127.0.0.1 (allowed from ${REDIS_ALLOW_FROM})"
fi

install -d -m 0755 /etc/shuriko

if [[ -f "${PASSWORD_FILE}" ]]; then
    existing_password="$(grep -E '^REDIS_PASSWORD=' "${PASSWORD_FILE}" | head -n 1 | cut -d= -f2- || true)"
    existing_password="${existing_password//$'\r'/}"
    if [[ -z "${existing_password}" ]]; then
        die "${PASSWORD_FILE} has no REDIS_PASSWORD. Fix or remove that file, then rerun."
    fi
    if [[ -n "${REDIS_PASSWORD:-}" && "${REDIS_PASSWORD}" != "${existing_password}" ]]; then
        die "REDIS_PASSWORD does not match ${PASSWORD_FILE}. Unset it to reuse the saved password, or remove the file to rotate."
    fi
    REDIS_PASSWORD="${existing_password}"
    log_info "Reusing the password in ${PASSWORD_FILE}"
else
    if [[ -z "${REDIS_PASSWORD:-}" ]]; then
        REDIS_PASSWORD="$(openssl rand -hex 32)"
    fi
    log_info "Generated a new Redis password"
fi

# Stop the package default (loopback, no password) before switching the unit
# over to the locked-down config.
systemctl stop redis-server

install -d -m 0755 /etc/redis
umask 027
cat > "${REDIS_CONFIG}" <<EOF
# Managed by infra/systemd/redis/setup.sh. The systemd drop-in starts this file.
${REDIS_BIND_LINE}
protected-mode yes
port ${REDIS_PORT}
tcp-backlog 1024
timeout 0
tcp-keepalive 60

daemonize no
supervised systemd
pidfile /run/redis/redis-server.pid
loglevel notice
logfile /var/log/redis/redis-server.log
always-show-logo no

databases 16
dir /var/lib/redis
dbfilename dump.rdb

# Persist spent blind-token tombstones ('spent:<sha256>', TTL = token exp) and
# monthly free-tier token budget counters across restarts. All keys carry explicit
# TTLs so expired spent-token hashes are automatically deleted by Redis.
save 300 100
stop-writes-on-bgsave-error yes
appendonly yes
appendfilename "appendonly.aof"
appendfsync everysec
aof-use-rdb-preamble yes
auto-aof-rewrite-percentage 100
auto-aof-rewrite-min-size 64mb

requirepass ${REDIS_PASSWORD}
maxclients 10000
maxmemory ${REDIS_MAXMEMORY}
# Never silently evict spent:* tombstones before expiry; fail closed on OOM.
maxmemory-policy noeviction

lazyfree-lazy-eviction yes
lazyfree-lazy-expire yes
lazyfree-lazy-server-del yes

# The API calls KEYS. Leave that command in place.
rename-command FLUSHDB ""
rename-command FLUSHALL ""
rename-command DEBUG ""
rename-command CONFIG ""
rename-command REPLICAOF ""
rename-command SLAVEOF ""
rename-command MIGRATE ""
rename-command MODULE ""
EOF
chown root:redis "${REDIS_CONFIG}"
chmod 640 "${REDIS_CONFIG}"

umask 077
cat > "${PASSWORD_FILE}" <<EOF
REDIS_PASSWORD=${REDIS_PASSWORD}
REDIS_BIND=${SERVER_IP}
REDIS_ALLOW_FROM=${REDIS_ALLOW_FROM:-}
REDIS_URL=redis://:${REDIS_PASSWORD}@${SERVER_IP}:${REDIS_PORT}
EOF
chown root:root "${PASSWORD_FILE}"
chmod 600 "${PASSWORD_FILE}"
log_info "Wrote ${REDIS_CONFIG} and ${PASSWORD_FILE}"

# ------------------------------------------------------------------------------
# Stage 5: systemd
# ------------------------------------------------------------------------------
log_step "5/7" "Point redis-server at the Shuriko config"

install -d -m 0755 "${DROPIN_DIR}"
cat > "${DROPIN_DIR}/shuriko.conf" <<'EOF'
[Service]
ExecStart=
ExecStart=/usr/bin/redis-server /etc/redis/shuriko.conf --supervised systemd --daemonize no
Restart=always
RestartSec=1s
EOF

systemctl daemon-reload
systemctl enable redis-server
if ! systemctl restart redis-server; then
    journalctl -u redis-server -n 40 --no-pager >&2 || true
    die "redis-server failed to start."
fi
systemctl is-active --quiet redis-server
log_info "redis-server is active"

# ------------------------------------------------------------------------------
# Stage 6: Firewall
# ------------------------------------------------------------------------------
log_step "6/7" "Open TCP ${REDIS_PORT} for ${SERVER_IP}"

install -d -m 0755 /usr/local/sbin
cat > "${FIREWALL_HELPER}" <<'EOF'
#!/usr/bin/env bash
# Allow Redis on the address recorded in /etc/shuriko/redis.env.
# systemd runs this after nftables and ufw so a reboot keeps the port open.
set -euo pipefail

ENV_FILE="/etc/shuriko/redis.env"
PORT="6379"

if [[ ! -f "${ENV_FILE}" ]]; then
    echo "shuriko-redis-firewall: ${ENV_FILE} is missing; skipping" >&2
    exit 0
fi

server_ip="$(grep -E '^REDIS_BIND=' "${ENV_FILE}" | head -n 1 | cut -d= -f2- || true)"
server_ip="${server_ip//$'\r'/}"
allow_from="$(grep -E '^REDIS_ALLOW_FROM=' "${ENV_FILE}" | head -n 1 | cut -d= -f2- || true)"
allow_from="${allow_from//$'\r'/}"

if [[ -z "${server_ip}" || -z "${allow_from}" ]]; then
    echo "shuriko-redis-firewall: REDIS_BIND or REDIS_ALLOW_FROM is empty; refusing open firewall rule" >&2
    exit 1
fi

if [[ "${server_ip}" == "127.0.0.1" || "${allow_from}" == "127.0.0.1" || "${allow_from}" == "127.0.0.1/32" || "${allow_from}" == "::1" || "${allow_from}" == "::1/128" ]]; then
    echo "shuriko-redis-firewall: loopback-only mode; no external port opened"
    exit 0
fi

if systemctl is-active --quiet firewalld 2>/dev/null && command -v firewall-cmd >/dev/null 2>&1; then
    rich="rule family=\"ipv4\" source address=\"${allow_from}\" destination address=\"${server_ip}\" port port=\"${PORT}\" protocol=\"tcp\" accept"
    if ! firewall-cmd --permanent --query-rich-rule="${rich}" >/dev/null 2>&1; then
        firewall-cmd --permanent --add-rich-rule="${rich}"
        firewall-cmd --reload
    fi
    echo "firewalld allows tcp/${PORT} to ${server_ip} from ${allow_from}"
    exit 0
elif command -v ufw >/dev/null 2>&1; then
    rule="ufw allow from ${allow_from} to ${server_ip} port ${PORT} proto tcp"
    if ! ufw show added 2>/dev/null | grep -F "${rule}" >/dev/null; then
        ufw allow from "${allow_from}" to "${server_ip}" port "${PORT}" proto tcp comment 'shuriko-redis'
    fi
    if ufw status | grep -qi 'Status: active'; then
        echo "ufw is active and allows tcp/${PORT} to ${server_ip} from ${allow_from}"
    else
        echo "ufw rule saved for tcp/${PORT} to ${server_ip} from ${allow_from}; ufw is not enforcing"
    fi
fi

if ! command -v nft >/dev/null 2>&1; then
    exit 0
fi

ruleset="$(nft list ruleset 2>/dev/null || true)"
if [[ -z "${ruleset}" ]]; then
    exit 0
fi

family=""
table=""
chain=""
while IFS= read -r line; do
    if [[ "${line}" =~ ^table[[:space:]]+([a-z0-9]+)[[:space:]]+([^[:space:]{]+) ]]; then
        family="${BASH_REMATCH[1]}"
        table="${BASH_REMATCH[2]}"
        chain=""
    elif [[ "${line}" =~ ^[[:space:]]*chain[[:space:]]+([^[:space:]{]+) ]]; then
        chain="${BASH_REMATCH[1]}"
    elif [[ -n "${family}" && -n "${table}" && -n "${chain}" && "${line}" == *"hook input"* && "${line}" =~ policy[[:space:]]+(drop|reject) ]]; then
        rule_expr="ip saddr ${allow_from} ip daddr ${server_ip} tcp dport ${PORT} accept"
        if nft list chain "${family}" "${table}" "${chain}" 2>/dev/null | grep -F "${rule_expr}" >/dev/null; then
            continue
        fi
        nft add rule "${family}" "${table}" "${chain}" ip saddr "${allow_from}" ip daddr "${server_ip}" tcp dport "${PORT}" accept
        echo "nftables ${family} ${table} ${chain} accepts tcp/${PORT} to ${server_ip} from ${allow_from}"
    fi
done <<< "${ruleset}"
EOF
chmod 755 "${FIREWALL_HELPER}"

cat > "${FIREWALL_UNIT}" <<EOF
[Unit]
Description=Allow Shuriko Redis through the host firewall
After=network-online.target nftables.service firewalld.service ufw.service
Wants=network-online.target
PartOf=nftables.service

[Service]
Type=oneshot
ExecStart=${FIREWALL_HELPER}
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target nftables.service
EOF
chmod 644 "${FIREWALL_UNIT}"

systemctl daemon-reload
systemctl enable shuriko-redis-firewall.service
if ! systemctl restart shuriko-redis-firewall.service; then
    journalctl -u shuriko-redis-firewall.service -n 40 --no-pager >&2 || true
    die "Could not apply the Redis firewall rule."
fi
if systemctl is-active --quiet firewalld 2>/dev/null; then
    log_info "firewalld allows TCP ${REDIS_PORT} to ${SERVER_IP}"
elif ufw status | grep -qi 'Status: active'; then
    log_info "ufw allows TCP ${REDIS_PORT} to ${SERVER_IP}"
else
    log_info "Stored a ufw allow for TCP ${REDIS_PORT} to ${SERVER_IP}"
    log_warn "ufw is not enforcing. This host is not blocking the port."
fi

# ------------------------------------------------------------------------------
# Stage 7: Verify
# ------------------------------------------------------------------------------
log_step "7/7" "Verify"

redis_targets=("${SERVER_IP}" "127.0.0.1")
for redis_host in "${redis_targets[@]}"; do
    unauth_reply="$(timeout 5 redis-cli -h "${redis_host}" -p "${REDIS_PORT}" ping 2>&1 || true)"
    if printf '%s\n' "${unauth_reply}" | grep -q PONG; then
        die "Redis at ${redis_host} answered PING without a password."
    fi
    if ! printf '%s\n' "${unauth_reply}" | grep -q 'NOAUTH'; then
        printf '%s\n' "${unauth_reply}" >&2
        die "Redis at ${redis_host}:${REDIS_PORT} did not answer."
    fi
done
log_info "Unauthenticated PING is rejected on ${SERVER_IP} and 127.0.0.1"

# redis-cli exits non-zero when CONFIG is rejected. Keep that output and continue.
ping_reply="$(printf 'AUTH %s\nPING\n' "${REDIS_PASSWORD}" | timeout 5 redis-cli -h "${SERVER_IP}" -p "${REDIS_PORT}" --no-auth-warning)"
persist_reply="$(printf 'AUTH %s\nINFO persistence\n' "${REDIS_PASSWORD}" | timeout 5 redis-cli -h "${SERVER_IP}" -p "${REDIS_PORT}" --no-auth-warning)"
config_reply="$(printf 'AUTH %s\nCONFIG GET maxmemory\n' "${REDIS_PASSWORD}" | timeout 5 redis-cli -h "${SERVER_IP}" -p "${REDIS_PORT}" --no-auth-warning)" || true

printf '%s\n' "${ping_reply}" | grep -q PONG || die "Authenticated PING did not return PONG."
printf '%s\n' "${persist_reply}" | grep -q 'aof_enabled:1' || die "AOF is not enabled."
printf '%s\n' "${config_reply}" | grep -q 'unknown command' || die "CONFIG is still available."
log_info "Authenticated PING succeeded on ${SERVER_IP}, AOF is enabled, CONFIG is disabled"

local_addrs="$(ss -lntH "sport = :${REDIS_PORT}" | awk '{print $4}' || true)"
if [[ -z "${local_addrs}" ]]; then
    die "Redis is not listening on port ${REDIS_PORT}."
fi
found_server=0
found_loopback=0
while IFS= read -r addr; do
    [[ -z "${addr}" ]] && continue
    if [[ "${addr}" == "${SERVER_IP}:${REDIS_PORT}" ]]; then
        found_server=1
    fi
    if [[ "${addr}" == "127.0.0.1:${REDIS_PORT}" ]]; then
        found_loopback=1
    fi
    case "${addr}" in
        "0.0.0.0:${REDIS_PORT}" | "[::]:${REDIS_PORT}" | "*:${REDIS_PORT}")
            printf '%s\n' "${local_addrs}" >&2
            die "Redis is listening on every interface (${addr})."
            ;;
    esac
done <<< "${local_addrs}"
if [[ "${found_server}" -ne 1 || "${found_loopback}" -ne 1 ]]; then
    printf '%s\n' "${local_addrs}" >&2
    die "Redis must listen on ${SERVER_IP}:${REDIS_PORT} and 127.0.0.1:${REDIS_PORT}."
fi
log_info "Listening on ${SERVER_IP}:${REDIS_PORT} and 127.0.0.1:${REDIS_PORT}"

cat <<EOF

Redis is ready.

Credentials and REDIS_URL were written to ${PASSWORD_FILE} (mode 600) and are
intentionally not printed to stdout. Inspect with:
  sudo grep '^REDIS_URL=' ${PASSWORD_FILE}

TCP ${REDIS_PORT} on ${SERVER_IP} is restricted to ${REDIS_ALLOW_FROM}.
127.0.0.1 answers for local clients on this host.
Re-running this script keeps the current password. To rotate it, stop the API,
delete ${PASSWORD_FILE}, rerun the script, and update REDIS_URL.
EOF
