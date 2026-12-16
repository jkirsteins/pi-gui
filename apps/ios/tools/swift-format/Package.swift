// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "PiIosTools",
    dependencies: [
        .package(url: "https://github.com/swiftlang/swift-format.git", exact: "604.0.0")
    ],
    targets: [
        .target(
            name: "PiIosTools",
            dependencies: [.product(name: "SwiftFormat", package: "swift-format")]
        )
    ]
)
