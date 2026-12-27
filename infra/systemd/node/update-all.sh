#!/usr/bin/env bash
# Updates VPN nodes over SSH, one at a time, and stops at the first failure.
# Run from your own computer. Each node restarts its VPN services.
#
#   bash infra/systemd/node/update-all.sh                 # every host in servers.txt
#   bash infra/systemd/node/update-all.sh ubuntu@host     # only the hosts given
#
# servers.txt sits next to this script, one user@host per line. It is gitignored.
set -euo pipefail

SERVERS_FILE="${SERVERS_FILE:-$(dirname "${BASH_SOURCE[0]}")/servers.txt}"

hosts=("$@")
if (( $# == 0 )); then
    [[ -f "${SERVERS_FILE}" ]] || { echo "No hosts given and ${SERVERS_FILE} does not exist." >&2; exit 1; }
    while read -r host _ || [[ -n "${host}" ]]; do
        [[ -z "${host}" || "${host}" == \#* ]] || hosts+=("${host}")
    done < <(tr -d '\r' < "${SERVERS_FILE}")
    (( ${#hosts[@]} )) || { echo "No hosts listed in ${SERVERS_FILE}." >&2; exit 1; }
fi

# Dropping FREE_PEER_MAX_BYTES lets node.sh apply the current default.
# core.fileMode=false keeps an earlier chmod +x from blocking the pull.
remote='set -e
cd ~/shuriko
git config core.fileMode false
git pull --ff-only origin main
sudo sed -i "/^FREE_PEER_MAX_BYTES=/d" infra/systemd/node/.env
sudo bash infra/systemd/node/node.sh'

for host in "${hosts[@]}"; do
    printf '\n===== %s =====\n' "${host}"
    ssh -t "${host}" "${remote}" || { echo "FAILED on ${host}. Later servers were not touched." >&2; exit 1; }
done
printf '\nUpdated %d server(s).\n' "${#hosts[@]}"
