// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
import SwiftUI

// MARK: - Obsidian & Crimson Adaptive Theme System for iOS

struct IosPalette {
    let canvas: Color
    let surfaceLow: Color
    let surface: Color
    let surfaceHigh: Color
    let border: Color
    let textPrimary: Color
    let textSecondary: Color
    let textMuted: Color
    let crimson: Color
    let crimsonBright: Color
    let emerald: Color
    let amber: Color

    static let obsidian = IosPalette(
        canvas: Color(red: 0.043, green: 0.055, blue: 0.067),       // #0B0E11
        surfaceLow: Color(red: 0.063, green: 0.082, blue: 0.102),   // #10151A
        surface: Color(red: 0.086, green: 0.110, blue: 0.133),      // #161C22
        surfaceHigh: Color(red: 0.122, green: 0.153, blue: 0.188),  // #1F2730
        border: Color.white.opacity(0.10),
        textPrimary: Color(red: 0.941, green: 0.957, blue: 0.973),  // #F0F4F8
        textSecondary: Color(red: 0.722, green: 0.769, blue: 0.808),// #B8C4CE
        textMuted: Color(red: 0.510, green: 0.573, blue: 0.627),    // #8292A0
        crimson: Color(red: 0.851, green: 0.220, blue: 0.161),      // #D93829
        crimsonBright: Color(red: 1.0, green: 0.302, blue: 0.239),  // #FF4D3D
        emerald: Color(red: 0.0, green: 0.902, blue: 0.463),        // #00E676
        amber: Color(red: 1.0, green: 0.702, blue: 0.0)             // #FFB300
    )

    static let alabaster = IosPalette(
        canvas: Color(red: 0.949, green: 0.961, blue: 0.973),       // #F2F5F8
        surfaceLow: Color(red: 0.914, green: 0.933, blue: 0.953),   // #E9EEF3
        surface: Color.white,                                       // #FFFFFF
        surfaceHigh: Color(red: 0.890, green: 0.914, blue: 0.941),  // #E3E9F0
        border: Color.black.opacity(0.10),
        textPrimary: Color(red: 0.063, green: 0.082, blue: 0.102),  // #10151A
        textSecondary: Color(red: 0.243, green: 0.298, blue: 0.349),// #3E4C59
        textMuted: Color(red: 0.392, green: 0.455, blue: 0.510),    // #647482
        crimson: Color(red: 0.769, green: 0.169, blue: 0.110),      // #C42B1C
        crimsonBright: Color(red: 0.851, green: 0.220, blue: 0.161),// #D93829
        emerald: Color(red: 0.0, green: 0.541, blue: 0.231),        // #008A3B
        amber: Color(red: 0.851, green: 0.467, blue: 0.024)         // #D97706
    )
}

@main
struct ShurikoVpnIosApp: App {
    @StateObject private var vpn = ShurikoIosVpnManager()
    @StateObject private var crashReports = IosCrashReports()

    var body: some Scene {
        WindowGroup {
            ShurikoRootView(vpn: vpn, crashReports: crashReports)
        }
    }
}

struct ShurikoRootView: View {
    @ObservedObject var vpn: ShurikoIosVpnManager
    @ObservedObject var crashReports: IosCrashReports
    @Environment(\.colorScheme) private var systemScheme
    @State private var activeTab: Int = 0

    private var palette: IosPalette {
        switch vpn.themeMode {
        case "ALABASTER": return .alabaster
        case "SYSTEM": return systemScheme == .light ? .alabaster : .obsidian
        default: return .obsidian
        }
    }

    var body: some View {
        ZStack {
            palette.canvas.ignoresSafeArea()

            if vpn.sessionToken == nil {
                IosAuthView(vpn: vpn, palette: palette)
            } else {
                TabView(selection: $activeTab) {
                    IosHomeView(
                        vpn: vpn,
                        palette: palette,
                        onOpenServers: { activeTab = 1 },
                        onOpenSettings: { activeTab = 2 },
                        onOpenPro: { activeTab = 3 }
                    )
                    .tabItem {
                        Label("Home", systemImage: "shield.lefthalf.filled")
                    }
                    .tag(0)

                    IosServerPickerView(vpn: vpn, palette: palette, onSelected: { activeTab = 0 })
                        .tabItem {
                            Label("Locations", systemImage: "globe")
                        }
                        .tag(1)

                    IosSettingsView(vpn: vpn, crashReports: crashReports, palette: palette)
                        .tabItem {
                            Label("Settings", systemImage: "slider.horizontal.3")
                        }
                        .tag(2)

                    IosProView(vpn: vpn, palette: palette)
                        .tabItem {
                            Label("Shuriko Pro", systemImage: "bolt.shield.fill")
                        }
                        .tag(3)
                }
                .tint(palette.crimson)
            }
        }
    }
}

// MARK: - 1. AuthView

struct IosAuthView: View {
    @ObservedObject var vpn: ShurikoIosVpnManager
    let palette: IosPalette
    @State private var email: String = ""
    @State private var password: String = ""

    var body: some View {
        VStack(spacing: 22) {
            Spacer()

            VStack(spacing: 8) {
                HStack(spacing: 0) {
                    Text("SHURI")
                        .font(.system(size: 26, weight: .bold, design: .monospaced))
                        .foregroundColor(palette.textPrimary)
                    Text("KO")
                        .font(.system(size: 26, weight: .bold, design: .monospaced))
                        .foregroundColor(palette.crimson)
                    Text(" VPN")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                        .foregroundColor(palette.crimsonBright)
                }

                Text("Zero-Link Blind Token Authentication")
                    .font(.system(size: 20, weight: .bold))
                    .foregroundColor(palette.textPrimary)

                Text("Your account identity is cryptographically unlinked from your WireGuard peer using RFC 9474 RSAPBSSA-SHA384-PSS blind signatures.")
                    .font(.system(size: 13))
                    .foregroundColor(palette.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 24)
            }

            VStack(spacing: 14) {
                TextField("Email address", text: $email)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.emailAddress)
                    .padding(14)
                    .background(palette.surface)
                    .cornerRadius(12)
                    .foregroundColor(palette.textPrimary)

                SecureField("Password (8+ chars)", text: $password)
                    .padding(14)
                    .background(palette.surface)
                    .cornerRadius(12)
                    .foregroundColor(palette.textPrimary)

                if let msg = vpn.statusMessage {
                    Text(msg)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundColor(palette.crimsonBright)
                }

                Button {
                    Task {
                        await vpn.authenticate(email: email, password: password)
                    }
                } label: {
                    HStack {
                        if vpn.isBusy {
                            ProgressView().tint(.white)
                        } else {
                            Text("SIGN IN / CREATE ACCOUNT")
                                .font(.system(size: 14, weight: .bold, design: .monospaced))
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 15)
                    .background(palette.crimson)
                    .foregroundColor(.white)
                    .cornerRadius(12)
                }
                .disabled(vpn.isBusy)
            }
            .padding(24)
            .background(palette.surfaceLow)
            .cornerRadius(18)
            .padding(.horizontal, 20)

            Spacer()
        }
    }
}

// MARK: - 2. HomeView (Ensō Shuriken Dial + 60s Monotone Cubic Chart)

struct IosHomeView: View {
    @ObservedObject var vpn: ShurikoIosVpnManager
    let palette: IosPalette
    let onOpenServers: () -> Void
    let onOpenSettings: () -> Void
    let onOpenPro: () -> Void
    @State private var shurikenAngle: Double = 0

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                // Header
                HStack {
                    HStack(spacing: 0) {
                        Text("SHURI")
                            .font(.system(size: 20, weight: .bold, design: .monospaced))
                            .foregroundColor(palette.textPrimary)
                        Text("KO")
                            .font(.system(size: 20, weight: .bold, design: .monospaced))
                            .foregroundColor(palette.crimson)
                    }
                    Spacer()
                    Button(action: onOpenPro) {
                        Text(vpn.plan == "paid" ? "PRO ACTIVE" : "UPGRADE PRO")
                            .font(.system(size: 11, weight: .bold, design: .monospaced))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(vpn.plan == "paid" ? palette.emerald.opacity(0.18) : palette.crimson.opacity(0.18))
                            .foregroundColor(vpn.plan == "paid" ? palette.emerald : palette.crimsonBright)
                            .cornerRadius(12)
                    }
                    Button(action: onOpenSettings) {
                        Image(systemName: "gearshape.fill")
                            .foregroundColor(palette.textSecondary)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 10)

                // Status Badge
                Text(vpn.phase.rawValue)
                    .font(.system(size: 12, weight: .bold, design: .monospaced))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 5)
                    .background(vpn.phase == .connected ? palette.emerald.opacity(0.18) : palette.surfaceHigh)
                    .foregroundColor(vpn.phase == .connected ? palette.emerald : palette.textSecondary)
                    .cornerRadius(20)

                // Ensō Shuriken Connect Dial
                Button {
                    Task { await vpn.toggleConnect() }
                } label: {
                    ZStack {
                        Circle()
                            .stroke(palette.surfaceHigh, lineWidth: 6)
                            .frame(width: 210, height: 210)

                        if vpn.phase == .connected || vpn.phase == .connecting || vpn.phase == .preparing {
                            Circle()
                                .trim(from: 0, to: vpn.phase == .connected ? 1.0 : 0.68)
                                .stroke(
                                    vpn.phase == .connected ? palette.crimson : palette.amber,
                                    style: StrokeStyle(lineWidth: 6, lineCap: .round)
                                )
                                .frame(width: 210, height: 210)
                                .rotationEffect(.degrees(-90))
                        }

                        Circle()
                            .fill(palette.surface)
                            .frame(width: 172, height: 172)

                        IosShurikenStarShape()
                            .fill(vpn.phase == .connected ? palette.crimsonBright : palette.textSecondary)
                            .frame(width: 88, height: 88)
                            .rotationEffect(.degrees(shurikenAngle))

                        Circle()
                            .fill(palette.canvas)
                            .frame(width: 16, height: 16)
                    }
                }
                .onAppear {
                    withAnimation(.linear(duration: 8).repeatForever(autoreverses: false)) {
                        shurikenAngle = 360
                    }
                }

                Text(vpn.phase == .connected ? "STEALTH ACTIVE — TAP TO DISCONNECT" : "TAP TO VANISH")
                    .font(.system(size: 12, weight: .semibold, design: .monospaced))
                    .foregroundColor(palette.textSecondary)

                if let msg = vpn.statusMessage {
                    Text(msg)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundColor(palette.amber)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 20)
                }

                // Current Server Card
                Button(action: onOpenServers) {
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("EXIT LOCATION")
                                .font(.system(size: 10, weight: .bold, design: .monospaced))
                                .foregroundColor(palette.textMuted)
                            if let srv = vpn.selectedServer {
                                Text("\(srv.countryName) · \(srv.regionLabel)")
                                    .font(.system(size: 16, weight: .semibold))
                                    .foregroundColor(palette.textPrimary)
                                Text("Load \(srv.load)% · \(srv.endpoint)")
                                    .font(.system(size: 12, design: .monospaced))
                                    .foregroundColor(palette.textSecondary)
                            } else {
                                Text("Select Exit Server")
                                    .font(.system(size: 15, weight: .semibold))
                                    .foregroundColor(palette.textSecondary)
                            }
                        }
                        Spacer()
                        Image(systemName: "chevron.right")
                            .foregroundColor(palette.textSecondary)
                    }
                    .padding(16)
                    .background(palette.surface)
                    .cornerRadius(14)
                }
                .padding(.horizontal, 20)

                // 60-Second Speed History Card (Monotone Cubic Interpolation)
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("DOWNSTREAM")
                                .font(.system(size: 10, weight: .bold, design: .monospaced))
                                .foregroundColor(palette.emerald)
                            Text(String(format: "%.2f Mbps", vpn.downMbps))
                                .font(.system(size: 16, weight: .bold, design: .monospaced))
                                .foregroundColor(palette.textPrimary)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text("UPSTREAM")
                                .font(.system(size: 10, weight: .bold, design: .monospaced))
                                .foregroundColor(palette.crimsonBright)
                            Text(String(format: "%.2f Mbps", vpn.upMbps))
                                .font(.system(size: 16, weight: .bold, design: .monospaced))
                                .foregroundColor(palette.textPrimary)
                        }
                    }

                    IosMonotoneCubicTelemetryChart(
                        downHistory: vpn.downHistory,
                        upHistory: vpn.upHistory,
                        downColor: palette.emerald,
                        upColor: palette.crimsonBright
                    )
                    .frame(height: 80)
                }
                .padding(16)
                .background(palette.surface)
                .cornerRadius(14)
                .padding(.horizontal, 20)

                // Monthly Bandwidth Quota Card
                IosQuotaCard(
                    plan: vpn.plan,
                    usedBytes: vpn.effectiveQuotaUsedBytes,
                    limitBytes: vpn.quotaLimitBytes,
                    exceeded: vpn.quotaExceeded,
                    palette: palette,
                    onUpgrade: onOpenPro
                )
                .padding(.horizontal, 20)

                // Kill Switch Quick Toggle
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Kill Switch")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundColor(palette.textPrimary)
                        Text("Block traffic outside the encrypted WireGuard tunnel")
                            .font(.system(size: 11))
                            .foregroundColor(palette.textSecondary)
                    }
                    Spacer()
                    Toggle("", isOn: $vpn.killSwitch)
                        .labelsHidden()
                        .tint(palette.crimson)
                }
                .padding(16)
                .background(palette.surface)
                .cornerRadius(14)
                .padding(.horizontal, 20)
            }
            .padding(.bottom, 24)
        }
    }
}

struct IosQuotaCard: View {
    let plan: String
    let usedBytes: Int64
    let limitBytes: Int64
    let exceeded: Bool
    let palette: IosPalette
    let onUpgrade: () -> Void

    private var isPaid: Bool { plan == "paid" }

    private var progress: Double {
        guard limitBytes > 0 else { return 0 }
        return min(1.0, max(0.0, Double(usedBytes) / Double(limitBytes)))
    }

    private func formatBytes(_ bytes: Int64) -> String {
        let clamped = max(0, bytes)
        let gb = Double(clamped) / 1_073_741_824.0
        if gb >= 1.0 {
            return String(format: "%.2f GB", gb)
        }
        let mb = Double(clamped) / 1_048_576.0
        if mb >= 1.0 {
            return String(format: "%.1f MB", mb)
        }
        let kb = Double(clamped) / 1024.0
        return String(format: "%.0f KB", kb)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("MONTHLY BANDWIDTH")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundColor(palette.textMuted)
                Spacer()
                if isPaid {
                    Text("UNLIMITED PRO")
                        .font(.system(size: 11, weight: .bold, design: .monospaced))
                        .foregroundColor(palette.emerald)
                } else {
                    Text("\(formatBytes(usedBytes)) / \(formatBytes(limitBytes))")
                        .font(.system(size: 12, weight: .bold, design: .monospaced))
                        .foregroundColor(exceeded ? palette.crimsonBright : palette.textPrimary)
                }
            }

            if !isPaid {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(palette.surfaceHigh)
                            .frame(height: 6)
                        Capsule()
                            .fill(exceeded ? palette.crimsonBright : (progress >= 0.85 ? palette.amber : palette.emerald))
                            .frame(width: geo.size.width * CGFloat(progress), height: 6)
                    }
                }
                .frame(height: 6)

                if exceeded {
                    HStack {
                        Text("Monthly free limit reached.")
                            .font(.system(size: 11, weight: .medium))
                            .foregroundColor(palette.crimsonBright)
                        Spacer()
                        Button("Upgrade", action: onUpgrade)
                            .font(.system(size: 11, weight: .bold, design: .monospaced))
                            .foregroundColor(palette.crimsonBright)
                    }
                }
            }
        }
        .padding(16)
        .background(palette.surface)
        .cornerRadius(14)
    }
}

struct IosShurikenStarShape: Shape {
    func path(in rect: CGRect) -> Path {
        let center = CGPoint(x: rect.midX, y: rect.midY)
        let outer = min(rect.width, rect.height) * 0.48
        let inner = min(rect.width, rect.height) * 0.16
        var path = Path()
        for i in 0..<4 {
            let angle = Double(i) * (.pi / 2.0)
            let nextAngle = angle + (.pi / 4.0)
            let tip = CGPoint(x: center.x + CGFloat(cos(angle)) * outer, y: center.y + CGFloat(sin(angle)) * outer)
            let valley = CGPoint(x: center.x + CGFloat(cos(nextAngle)) * inner, y: center.y + CGFloat(sin(nextAngle)) * inner)
            if i == 0 {
                path.move(to: tip)
            } else {
                path.addLine(to: tip)
            }
            path.addLine(to: valley)
        }
        path.closeSubpath()
        return path
    }
}

// MARK: - Fritsch–Carlson Monotone Cubic Spline Renderer

struct IosMonotoneCubicTelemetryChart: View {
    let downHistory: [Double]
    let upHistory: [Double]
    let downColor: Color
    let upColor: Color

    var body: some View {
        Canvas { context, size in
            let maxVal = max(1.0, max(downHistory.max() ?? 1.0, upHistory.max() ?? 1.0) * 1.15)
            drawSpline(context: context, size: size, values: downHistory, maxVal: maxVal, color: downColor)
            drawSpline(context: context, size: size, values: upHistory, maxVal: maxVal, color: upColor)
        }
    }

    private func drawSpline(
        context: GraphicsContext,
        size: CGSize,
        values: [Double],
        maxVal: Double,
        color: Color
    ) {
        let n = values.count
        guard n >= 2 else { return }

        let xs = (0..<n).map { idx in CGFloat(idx) / CGFloat(n - 1) * size.width }
        let ys = (0..<n).map { idx in
            let norm = min(1.0, max(0.0, values[idx] / maxVal))
            return size.height - CGFloat(norm) * (size.height * 0.88)
        }

        var dxs = [CGFloat](repeating: 0, count: n - 1)
        var ms = [CGFloat](repeating: 0, count: n - 1)
        for i in 0..<(n - 1) {
            dxs[i] = max(1e-4, xs[i + 1] - xs[i])
            ms[i] = (ys[i + 1] - ys[i]) / dxs[i]
        }

        var tangents = [CGFloat](repeating: 0, count: n)
        tangents[0] = ms[0]
        tangents[n - 1] = ms[n - 2]
        for i in 1..<(n - 1) {
            let m0 = ms[i - 1]
            let m1 = ms[i]
            if m0 * m1 <= 0 {
                tangents[i] = 0
            } else {
                let dx0 = dxs[i - 1]
                let dx1 = dxs[i]
                let common = dx0 + dx1
                tangents[i] = 3.0 * common / ((common + dx1) / m0 + (common + dx0) / m1)
            }
        }

        var path = Path()
        path.move(to: CGPoint(x: xs[0], y: ys[0]))
        for i in 0..<(n - 1) {
            let dx = dxs[i] / 3.0
            path.addCurve(
                to: CGPoint(x: xs[i + 1], y: ys[i + 1]),
                control1: CGPoint(x: xs[i] + dx, y: ys[i] + tangents[i] * dx),
                control2: CGPoint(x: xs[i + 1] - dx, y: ys[i + 1] - tangents[i + 1] * dx)
            )
        }

        context.stroke(path, with: .color(color), lineWidth: 2)
    }
}

// MARK: - 3. ServerPickerView

struct IosServerPickerView: View {
    @ObservedObject var vpn: ShurikoIosVpnManager
    let palette: IosPalette
    let onSelected: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            TextField("Search country or city…", text: $vpn.searchQuery)
                .padding(12)
                .background(palette.surface)
                .cornerRadius(10)
                .foregroundColor(palette.textPrimary)
                .padding(.horizontal, 16)
                .padding(.top, 12)

            Picker("Filter", selection: $vpn.filterMode) {
                Text("All Locations").tag("ALL")
                Text("Free Tier").tag("FREE")
                Text("Optimal").tag("OPTIMAL")
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)

            List(vpn.filteredServers) { server in
                Button {
                    vpn.selectedServerId = server.id
                    onSelected()
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(server.countryName) · \(server.regionLabel)")
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundColor(palette.textPrimary)
                            Text("Load \(server.load)% · \(server.freeTier ? "FREE TIER" : "PRO TIER")")
                                .font(.system(size: 12, design: .monospaced))
                                .foregroundColor(server.freeTier ? palette.textSecondary : palette.amber)
                        }
                        Spacer()
                        if vpn.selectedServerId == server.id {
                            Image(systemName: "checkmark.circle.fill")
                                .foregroundColor(palette.emerald)
                        }
                    }
                }
                .listRowBackground(palette.surface)
            }
            .scrollContentBackground(.hidden)
        }
        .background(palette.canvas)
    }
}

// MARK: - 4. SettingsView

struct IosSettingsView: View {
    @ObservedObject var vpn: ShurikoIosVpnManager
    @ObservedObject var crashReports: IosCrashReports
    let palette: IosPalette

    var body: some View {
        Form {
            Section("Security & Routing") {
                Toggle("Kill Switch", isOn: $vpn.killSwitch)
                Toggle("Local Network (LAN Bypass)", isOn: $vpn.lanBypass)
                    .onChange(of: vpn.lanBypass) { _ in
                        Task { await vpn.reconfigureActiveTunnelIfNeeded() }
                    }

                Picker("DNS Resolver", selection: $vpn.selectedDns) {
                    ForEach(IosDnsPreset.all) { preset in
                        Text(preset.label).tag(preset.servers)
                    }
                }
                .onChange(of: vpn.selectedDns) { _ in
                    Task { await vpn.reconfigureActiveTunnelIfNeeded() }
                }
            }
            .listRowBackground(palette.surface)

            Section("Appearance") {
                Picker("Theme Mode", selection: $vpn.themeMode) {
                    Text("Obsidian Dark").tag("OBSIDIAN")
                    Text("Alabaster Light").tag("ALABASTER")
                    Text("System").tag("SYSTEM")
                }
            }
            .listRowBackground(palette.surface)

            if crashReports.isAvailable {
                Section {
                    Toggle(
                        "Send Crash Reports",
                        isOn: Binding(
                            get: { crashReports.isEnabled },
                            set: { crashReports.setEnabled($0) }
                        )
                    )
                } header: {
                    Text("Privacy")
                } footer: {
                    Text("Off by default. Sends crash details, app version, iOS version, and device model to Instatus, our error tracking provider. Instatus also sees the IP address the report comes from. Never sends your account, browsing, or VPN server.")
                }
                .listRowBackground(palette.surface)
            }

            Section("Account") {
                Text(vpn.userEmail)
                    .foregroundColor(palette.textSecondary)
                Button("Sign Out", role: .destructive) {
                    Task { await vpn.logout() }
                }
            }
            .listRowBackground(palette.surface)
        }
        .scrollContentBackground(.hidden)
        .background(palette.canvas)
    }
}

// MARK: - 5. ProView (Unified Stripe Checkout)

struct IosProView: View {
    @ObservedObject var vpn: ShurikoIosVpnManager
    let palette: IosPalette
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(spacing: 20) {
            Spacer()

            Text("SHURIKO // PRO")
                .font(.system(size: 13, weight: .bold, design: .monospaced))
                .foregroundColor(palette.amber)
                .tracking(3)

            Text(vpn.plan == "paid" ? "Shuriko Pro Active" : "Unlock High-Speed Global Exit Relays")
                .font(.system(size: 24, weight: .bold))
                .foregroundColor(palette.textPrimary)
                .multilineTextAlignment(.center)

            Text("One Stripe subscription unlocks Pro exit nodes across Android, iOS, Windows, Linux, and macOS with zero identity correlation to your WireGuard tunnel.")
                .font(.system(size: 14))
                .foregroundColor(palette.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 28)

            VStack(spacing: 12) {
                Button {
                    Task {
                        if let url = await vpn.createStripeCheckoutUrl() {
                            openURL(url)
                        }
                    }
                } label: {
                    Text(vpn.plan == "paid" ? "MANAGE STRIPE SUBSCRIPTION" : "SUBSCRIBE MONTHLY VIA STRIPE")
                        .font(.system(size: 14, weight: .bold, design: .monospaced))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 15)
                        .background(palette.crimson)
                        .foregroundColor(.white)
                        .cornerRadius(12)
                }

                Button {
                    Task {
                        await vpn.verifyStripeSubscription()
                    }
                } label: {
                    Text("CHECK SUBSCRIPTION STATUS")
                        .font(.system(size: 13, weight: .semibold, design: .monospaced))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(palette.surfaceHigh)
                        .foregroundColor(palette.textPrimary)
                        .cornerRadius(12)
                }
            }
            .padding(.horizontal, 24)

            if let msg = vpn.statusMessage {
                Text(msg)
                    .font(.system(size: 12))
                    .foregroundColor(palette.amber)
                    .padding(.horizontal, 24)
            }

            Spacer()
        }
        .background(palette.canvas)
    }
}
