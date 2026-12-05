#!/bin/sh
set -eu
if [ -z "${TOKEN_PUBLIC_KEY_PEM:-}" ]; then
  i=0
  while [ ! -s /keys/dev-public-key.pem ]; do
    i=$((i + 1))
    if [ "$i" -gt 180 ]; then
      echo "timed out waiting for /keys/dev-public-key.pem" >&2
      exit 1
    fi
    sleep 1
  done
  TOKEN_PUBLIC_KEY_PEM="$(cat /keys/dev-public-key.pem)"
  export TOKEN_PUBLIC_KEY_PEM
fi
exec bun run src/index.ts
