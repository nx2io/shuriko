#!/usr/bin/env python3
import os
import subprocess
import sys


def classify_license(text: str) -> str:
    u = text.upper()
    if "GNU AFFERO GENERAL PUBLIC LICENSE" in u or "AGPL" in u:
        return "AGPL"
    if "GNU GENERAL PUBLIC LICENSE" in u:
        return "GPL"
    if "GNU LESSER GENERAL PUBLIC LICENSE" in u:
        return "LGPL"
    if "MOZILLA PUBLIC LICENSE" in u:
        return "MPL"
    if "APACHE LICENSE" in u:
        return "Apache-2.0"
    if "MIT LICENSE" in u or "PERMISSION IS HEREBY GRANTED, FREE OF CHARGE" in u:
        return "MIT"
    if "REDISTRIBUTION AND USE IN SOURCE AND BINARY FORMS" in u:
        return "BSD"
    return "UNKNOWN"


def main() -> int:
    out = subprocess.check_output(
        [
            "go",
            "list",
            "-deps",
            "-f",
            "{{if .Module}}{{.Module.Path}} {{.Module.Dir}}{{end}}",
            "./pkg/mobile",
            "./cmd/cshared",
            "./internal/...",
        ]
    ).decode()

    seen: dict[str, str] = {}
    for line in out.splitlines():
        line = line.strip()
        if not line or line.startswith("dev.shuriko.vpn/engine"):
            continue
        mod, mod_dir = line.split(" ", 1)
        seen.setdefault(mod, mod_dir)

    print(f"Auditing {len(seen)} transitive third-party Go modules...")
    bad: list[tuple[str, str]] = []
    for mod, mod_dir in sorted(seen.items()):
        text = ""
        if os.path.isdir(mod_dir):
            for entry in sorted(os.listdir(mod_dir)):
                if entry.upper().startswith(("LICENSE", "COPYING")):
                    with open(os.path.join(mod_dir, entry), encoding="utf-8", errors="ignore") as f:
                        text += f.read() + "\n"
        kind = classify_license(text)
        print(f"  {mod:52s} {kind}")
        if kind in ("GPL", "LGPL", "AGPL", "MPL", "UNKNOWN"):
            bad.append((mod, kind))

    if bad:
        print(f"FAIL: copyleft or unknown licenses detected: {bad}", file=sys.stderr)
        return 1

    print(f"PASS: 0 GPL, 0 LGPL, 0 AGPL, 0 MPL across {len(seen)} modules.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
