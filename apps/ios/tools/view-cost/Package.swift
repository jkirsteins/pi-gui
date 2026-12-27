// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "ViewCost",
    platforms: [.macOS(.v15)],
    dependencies: [
        .package(path: "../../../../target/ios/view-cost/PiRemoteTypes")
    ],
    targets: [
        .executableTarget(
            name: "ViewCost",
            dependencies: [.product(name: "PiRemoteTypes", package: "PiRemoteTypes")]
        )
    ]
)
