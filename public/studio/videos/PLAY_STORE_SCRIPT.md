# Shuriko VPN: BIND_VPN_SERVICE Declaration Script

**Format:** Screen recording with live voice-over  
**Target length:** 65 to 75 seconds (Google Play limit: 90 seconds)  
**Spoken words:** 145 total, leaving room for pauses and on-screen actions

---

## Before recording

- Record at 1080p or higher, in a quiet room.
- Keep touch indicators visible.
- Perform the actions calmly. Short pauses are fine; do not rush.
- Do a timed practice run first. The total must stay under 90 seconds.

---

## 1. Open the app (0:00 - 0:10)

**SCREEN**
- Start on the Android home screen.
- Tap the Shuriko VPN icon and let the app open.

**SAY**
> This is Shuriko VPN, an open-source VPN client. This video explains how our app uses Android's BIND_VPN_SERVICE permission.

---

## 2. Choose a server and connect (0:10 - 0:28)

**SCREEN**
- Tap the server selector, pick a location, then tap **Connect**.
- Show the Android VPN permission dialog and tap **Allow**.
- Let the app move from connecting to connected.

**SAY**
> Here, the user chooses a server and taps Connect. Android then shows the standard VPN permission dialog. Once allowed, our ShurikoVpnService creates a TUN interface and encrypts all device traffic through the tunnel.

---

## 3. Show the active VPN (0:28 - 0:45)

**SCREEN**
- Stay on the connected screen and let the live timer and traffic stats run.
- Briefly show the kill-switch setting, then return to the connected screen.

**SAY**
> Android requires BIND_VPN_SERVICE to bind to and control any VpnService. Without this permission, the TUN interface cannot be created. The service also supports zero-gap server switching and a kill switch that blocks all traffic if the VPN drops.

---

## 4. State the permitted use (0:45 - 0:57)

**SCREEN**
- Stay on the connected VPN screen or open the app's About screen.

**SAY**
> We use this permission only for user-initiated VPN tunnelling. Shuriko does not inject ads, intercept traffic for analytics, or use the VPN for any other purpose.

---

## 5. Disconnect and finish (0:57 - 1:12)

**SCREEN**
- Tap **Disconnect** and show the app return to the disconnected state.
- Optionally show the open-source repository or About screen.

**SAY**
> VPN is Shuriko's core functionality, and the app does nothing else. Our VpnService code is open source under AGPL-3.0 and publicly auditable. Thank you for reviewing this declaration.

---

## Quick reference

| # | Scene | Spoken length | Key point |
|---|---|---:|---|
| 1 | Open app | 20 words | App identity and declaration purpose |
| 2 | Choose server / connect | 34 words | Permission dialog, TUN interface, encrypted traffic |
| 3 | Active VPN | 40 words | Why BIND_VPN_SERVICE is required, kill switch |
| 4 | Permitted use | 26 words | Only user-initiated tunnelling, no ads or analytics |
| 5 | Disconnect / close | 26 words | VPN is core functionality, open source |

**Total spoken:** 146 words. At a calm pace, this should record in about 70 to 80 seconds.
