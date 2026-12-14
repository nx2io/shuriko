#!/usr/bin/env bash
# ==============================================================================
# Shuriko VPN — Atomic Caddy ACME -> Hysteria 2 TLS Certificate Sync
# ==============================================================================
# Copies Caddy's publicly trusted ACME certificate (including Let's Encrypt
# shortlived IP certificates) into /etc/shuriko-hysteria/tls.{crt,key} with
# atomic rename so Hysteria 2's LocalCertificateLoader hot-reloads on mtime
# change without restarting or dropping active QUIC sessions.
#
# Environment (loaded from /etc/shuriko-node/node.env or overridden in tests):
#   NODE_HOSTNAME      Public IP literal or DNS name managed by Caddy
#   CADDY_CERT_ROOT    Default: /var/lib/caddy/.local/share/caddy/certificates
#   HYSTERIA_CERT_DIR  Default: /etc/shuriko-hysteria
#   HYSTERIA_GROUP     Default: shuriko-hysteria (skipped if non-root test)
# ==============================================================================
set -euo pipefail

NODE_HOSTNAME="${NODE_HOSTNAME:-}"
CADDY_CERT_ROOT="${CADDY_CERT_ROOT:-/var/lib/caddy/.local/share/caddy/certificates}"
HYSTERIA_CERT_DIR="${HYSTERIA_CERT_DIR:-/etc/shuriko-hysteria}"
HYSTERIA_GROUP="${HYSTERIA_GROUP:-shuriko-hysteria}"

if [[ -z "${NODE_HOSTNAME}" ]]; then
    echo "shuriko-cert-sync: NODE_HOSTNAME is required" >&2
    exit 1
fi

find_cert_pair() {
    local issuer_dir cert key
    for issuer_dir in "${CADDY_CERT_ROOT}"/*; do
        [[ -d "${issuer_dir}" ]] || continue
        cert="${issuer_dir}/${NODE_HOSTNAME}/${NODE_HOSTNAME}.crt"
        key="${issuer_dir}/${NODE_HOSTNAME}/${NODE_HOSTNAME}.key"
        if [[ -s "${cert}" && -s "${key}" ]]; then
            printf '%s\n%s\n' "${cert}" "${key}"
            return 0
        fi
    done
    return 1
}

pair="$(find_cert_pair || true)"
if [[ -z "${pair}" ]]; then
    echo "shuriko-cert-sync: waiting for Caddy ACME certificate for ${NODE_HOSTNAME} under ${CADDY_CERT_ROOT}" >&2
    exit 0
fi

SRC_CRT="$(printf '%s\n' "${pair}" | sed -n '1p')"
SRC_KEY="$(printf '%s\n' "${pair}" | sed -n '2p')"
DST_CRT="${HYSTERIA_CERT_DIR}/tls.crt"
DST_KEY="${HYSTERIA_CERT_DIR}/tls.key"

mkdir -p "${HYSTERIA_CERT_DIR}"

sha_of() {
    if [[ -f "$1" ]]; then
        sha256sum "$1" | awk '{print $1}'
    else
        printf 'missing'
    fi
}

if [[ "$(sha_of "${SRC_CRT}")" == "$(sha_of "${DST_CRT}")" && "$(sha_of "${SRC_KEY}")" == "$(sha_of "${DST_KEY}")" ]]; then
    exit 0
fi

TMP_CRT="${HYSTERIA_CERT_DIR}/.tls.crt.tmp.$$"
TMP_KEY="${HYSTERIA_CERT_DIR}/.tls.key.tmp.$$"
trap 'rm -f "${TMP_CRT}" "${TMP_KEY}"' EXIT

umask 027
cp -f "${SRC_CRT}" "${TMP_CRT}"
cp -f "${SRC_KEY}" "${TMP_KEY}"
chmod 0640 "${TMP_CRT}" "${TMP_KEY}"

if [[ "${EUID}" -eq 0 ]] && getent group "${HYSTERIA_GROUP}" >/dev/null 2>&1; then
    chown "root:${HYSTERIA_GROUP}" "${TMP_CRT}" "${TMP_KEY}"
fi

# Atomic rename updates mtime cleanly so Hysteria 2 LocalCertificateLoader hot-reloads
mv -f "${TMP_CRT}" "${DST_CRT}"
mv -f "${TMP_KEY}" "${DST_KEY}"
trap - EXIT
