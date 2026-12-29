#!/usr/bin/env bash
# Connects to throwaway WireGuard, VLESS + REALITY and Hysteria 2 servers and checks real traffic.
#   scripts/live-tunnel.sh           helper in clients/engine/build/app-resources, on this machine
#   scripts/live-tunnel.sh android   app and test APKs from clients/android/build, on an emulator
# It changes this machine's routes and DNS while it runs. Use it on CI or a spare machine.
set -euo pipefail
cd "$(dirname "$0")/.."

XRAY_VERSION=26.11.9
WORK="$(mktemp -d)"
EXE=""
AS_ROOT=()
case "$(uname -s)" in
    Linux) HOST_OS=linux; ASSET=Xray-linux-64; AS_ROOT=(sudo -E) ;;
    Darwin)
        HOST_OS=macos; AS_ROOT=(sudo -E)
        if [[ "$(uname -m)" == arm64 ]]; then ASSET=Xray-macos-arm64-v8a; else ASSET=Xray-macos-64; fi ;;
    *) HOST_OS=windows; ASSET=Xray-windows-64; EXE=.exe; WORK="$(cygpath -m "$WORK")" ;;
esac

URL="https://github.com/XTLS/Xray-core/releases/download/v${XRAY_VERSION}/${ASSET}.zip"
curl -fsSL --retry 3 -o "$WORK/xray.zip" "$URL"
WANT="$(curl -fsSL --retry 3 "$URL.dgst" | tr -d '\r' | awk '/^SHA2-256=/ {print $2}')"
if command -v sha256sum >/dev/null; then GOT="$(sha256sum "$WORK/xray.zip")"; else GOT="$(shasum -a 256 "$WORK/xray.zip")"; fi
[[ -n "$WANT" && "${GOT#\\}" == "$WANT"* ]] || { echo "Xray checksum mismatch" >&2; exit 1; }
unzip -q "$WORK/xray.zip" "xray$EXE" -d "$WORK"

HOST_ARGS=()
if [[ "${1:-}" == android ]]; then HOST_ARGS=(--host 10.0.2.2); fi
(
    cd clients/engine
    CGO_ENABLED=0 go build -o "$WORK/live-server$EXE" ./cmd/live-server
    CGO_ENABLED=0 go test -c -o "$WORK/live-test$EXE" ./cmd/shuriko-helper
)
"$WORK/live-server$EXE" ${HOST_ARGS[@]+"${HOST_ARGS[@]}"} --xray "$WORK/xray$EXE" --out "$WORK/live.json" >"$WORK/server.log" 2>&1 &
SERVER=$!
finish() {
    local code=$?
    kill "$SERVER" 2>/dev/null || true
    if [[ $code != 0 ]]; then tail -n 40 "$WORK/server.log" || true; fi
    exit "$code"
}
trap finish EXIT
for _ in $(seq 60); do [[ -f "$WORK/live.json" ]] && break; sleep 0.5; done
[[ -f "$WORK/live.json" ]] || { echo "The live test server did not start" >&2; exit 1; }

if [[ "${1:-}" == android ]]; then
    adb install -r -t "$(find clients/android/build/outputs/apk/dev/debug -name '*.apk' | head -n 1)"
    adb install -r -t "$(find clients/android/build/outputs/apk/androidTest/dev/debug -name '*.apk' | head -n 1)"
    CONFIG="$(base64 < "$WORK/live.json" | tr -d '\n')"
    adb logcat -c
    adb shell am instrument -w -e liveConfig "$CONFIG" \
        dev.shuriko.vpn.dev.test/androidx.test.runner.AndroidJUnitRunner | tee "$WORK/android.log"
    grep -q '^OK (3 tests)' "$WORK/android.log" || { adb logcat -d -t 300 '*:W'; exit 1; }
    exit 0
fi

export SHURIKO_LIVE_CONFIG="$WORK/live.json"
export SHURIKO_LIVE_HELPER="$PWD/clients/engine/build/app-resources/$HOST_OS/shuriko-helper$EXE"
if [[ $HOST_OS == windows ]]; then SHURIKO_LIVE_HELPER="$(cygpath -w "$SHURIKO_LIVE_HELPER")"; fi
${AS_ROOT[@]+"${AS_ROOT[@]}"} "$WORK/live-test$EXE" -test.run '^TestLiveTunnel$' -test.v -test.timeout 8m
