// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "ShurikoVpnIos",
    platforms: [
        .iOS(.v15),
    ],
    products: [
        .library(name: "ShurikoVpnIosCore", targets: ["ShurikoVpnIosCore"]),
    ],
    dependencies: [
        // Official WireGuard Apple kit (MIT License, embeds wireguard-go).
        .package(url: "https://git.zx2c4.com/wireguard-apple", from: "1.0.16"),
    ],
    targets: [
        .target(
            name: "ShurikoVpnIosCore",
            dependencies: [
                .product(name: "WireGuardKit", package: "wireguard-apple", condition: .when(platforms: [.iOS])),
            ],
            path: "ShurikoVpnIos"
        ),
    ]
)
