## ADDED Requirements

### Requirement: The pinned iOS tools are chosen per platform

`apps/ios/scripts/swift-tools.mjs` SHALL pin one SwiftLint 0.65.1 release zip by SHA-256 for macOS and one for Linux x64, and SHALL fail on any other platform. The default tools folder SHALL stay `~/Library/Caches/pi-gui/tools` on macOS and SHALL follow the XDG cache folder on Linux. `PI_GUI_TOOLS_DIR` SHALL override it.

#### Scenario: The SwiftLint pin and the tools folder follow the platform

- **WHEN** the test asks `swiftlintPin` and `toolsDir` for `darwin` with `arm64` and with `x64`, for `linux` with `x64`, and for `linux` with `arm64` and `win32` with `x64`
- **THEN** both `darwin` cases get `portable_swiftlint.zip` with SHA-256 `c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0` and the folder `<home>/Library/Caches/pi-gui/tools`
- **AND** `linux` with `x64` gets `swiftlint_linux_amd64.zip` with SHA-256 `caeed6f4a679c35539ffaf124f6c4ab4a8416917f7d8796279dc52b74026059d`, the folder `<XDG_CACHE_HOME>/pi-gui/tools` when that variable is `/xdg`, and `<home>/.cache/pi-gui/tools` when it is unset or relative
- **AND** the other two cases throw "SwiftLint is not pinned for linux-arm64" and "SwiftLint is not pinned for win32-x64"
- **AND** `PI_GUI_TOOLS_DIR` set to `/tools` gives `/tools` on both platforms
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/swift-tools.test.mjs "the SwiftLint pin and the tools folder follow the platform"`

### Requirement: A SwiftLint run that skips a rule fails the iOS lint

`node apps/ios/scripts/ios.mjs lint` SHALL exit non-zero when SwiftLint's output has a line "Skipping enabled rule '<rule>'", even when SwiftLint itself exits 0. It SHALL name each skipped rule. SwiftLint prints this line when it cannot load SourceKit, so a Linux machine without a usable SourceKit cannot pass the check with fewer rules.

#### Scenario: A skipped rule fails the lint

- **GIVEN** a temporary `PI_GUI_TOOLS_DIR` with a fake `swiftlint` and a fake `swift-format` at the folders that `swift-tools.mjs` uses. Both print their pinned versions. The fake `swiftlint` prints `warning: Skipping enabled rule 'statement_position' because it requires SourceKit and SourceKit access is prohibited.` for a lint and exits 0. The fake `swift-format` exits 0
- **WHEN** `node apps/ios/scripts/ios.mjs lint` runs with that tools folder
- **THEN** it exits non-zero, and its output names `statement_position`
- **AND** with a fake `swiftlint` that prints nothing for a lint, it exits 0
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/swift-tools.test.mjs "a SwiftLint run that skips a rule fails the iOS lint"`
