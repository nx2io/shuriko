#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
HELPER_SRC="${1:-$REPO_ROOT/clients/engine/build/linux/shuriko-helper}"
HELPER_DST="/usr/local/libexec/shuriko-helper"
POLKIT_ACTION="/usr/share/polkit-1/actions/dev.shuriko.vpn.helper.policy"
POLKIT_RULE="/etc/polkit-1/rules.d/50-shuriko-vpn.rules"

if [[ "$(id -u)" -ne 0 ]]; then
    echo "Please run as root: sudo $0 $*" >&2
    exit 1
fi

if [[ ! -x "$HELPER_SRC" ]]; then
    echo "shuriko-helper binary not found at $HELPER_SRC" >&2
    echo "Build it first with: (cd clients/engine && make build-helper)" >&2
    exit 1
fi

install -d -m 0755 /usr/local/libexec
install -m 0755 -o root -g root "$HELPER_SRC" "$HELPER_DST"

install -d -m 0755 /usr/share/polkit-1/actions
cat > "$POLKIT_ACTION" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE policyconfig PUBLIC
 "-//freedesktop//DTD PolicyKit Policy Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/PolicyKit/1/policyconfig.dtd">
<policyconfig>
  <action id="dev.shuriko.vpn.helper">
    <description>Manage Shuriko VPN tunnels and firewall kill switch</description>
    <message>Authentication is required to manage Shuriko VPN network tunnels</message>
    <defaults>
      <allow_any>auth_admin</allow_any>
      <allow_inactive>auth_admin</allow_inactive>
      <allow_active>auth_admin_keep</allow_active>
    </defaults>
    <annotate key="org.freedesktop.policykit.exec.path">/usr/local/libexec/shuriko-helper</annotate>
  </action>
</policyconfig>
EOF
chmod 0644 "$POLKIT_ACTION"

install -d -m 0755 /etc/polkit-1/rules.d
cat > "$POLKIT_RULE" <<'EOF'
polkit.addRule(function(action, subject) {
    if ((action.id == "dev.shuriko.vpn.helper" ||
         (action.id == "org.freedesktop.policykit.exec" &&
          action.lookup("program") == "/usr/local/libexec/shuriko-helper")) &&
        subject.local && subject.active &&
        (subject.isInGroup("wheel") || subject.isInGroup("sudo"))) {
        return polkit.Result.YES;
    }
});
EOF
chmod 0644 "$POLKIT_RULE"

echo "Installed $HELPER_DST and Polkit policy/rule."
echo "Local active sessions in 'wheel' or 'sudo' can now connect/disconnect without repeated password prompts."
