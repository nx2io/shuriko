package dev.shuriko.vpn.desktop.core.platform

/** Source compatibility for callers of the former Linux-only helper client. */
@Deprecated("Use DesktopHelperClient", ReplaceWith("DesktopHelperClient"))
typealias LinuxHelperClient = DesktopHelperClient
