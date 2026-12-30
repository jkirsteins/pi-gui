#!/bin/bash
# Xcode Cloud post-clone: install the tools, build the Rust core and its bindings, generate Pi.xcodeproj.
set -euo pipefail
cd "${CI_PRIMARY_REPOSITORY_PATH:?CI_PRIMARY_REPOSITORY_PATH is not set}"
for tool in xcodegen node; do
  command -v "$tool" >/dev/null || brew install "$tool"
done
if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none --no-modify-path
fi
export PATH="$HOME/.cargo/bin:$PATH"
node apps/ios/scripts/ios.mjs generate
