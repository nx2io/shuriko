// swift-tools-version: 5.9
import Foundation
import PackageDescription

// Check whether `clients/engine/build/ios/ShurikoEngine.xcframework` has been built via:
//   cd clients/engine && make ios-xcframework
let xcframeworkRelativePath = "../engine/build/ios/ShurikoEngine.xcframework"
let packageDir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let hasGoEngineXcframework = FileManager.default.fileExists(
    atPath: packageDir.appendingPathComponent(xcframeworkRelativePath).path
)

var coreDependencies: [Target.Dependency] = [
    .product(name: "WireGuardKit", package: "wireguard-apple", condition: .when(platforms: [.iOS])),
]
var packageTargets: [Target] = []

if hasGoEngineXcframework {
    coreDependencies.append(.target(name: "ShurikoEngine", condition: .when(platforms: [.iOS])))
    packageTargets.append(
        .binaryTarget(
            name: "ShurikoEngine",
            path: xcframeworkRelativePath
        )
    )
}

packageTargets.append(
    .target(
        name: "ShurikoVpnIosCore",
        dependencies: coreDependencies,
        path: "ShurikoVpnIos"
    )
)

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
    targets: packageTargets
)
