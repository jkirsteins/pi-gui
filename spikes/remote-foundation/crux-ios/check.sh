#!/usr/bin/env bash
# Spike (a): builds a Crux core with BoltFFI Swift bindings and runs it in a new iOS simulator.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export PATH="$HOME/.cargo/bin:$PATH"

REPO="$(pwd)"
SPIKE=spikes/remote-foundation/crux-ios
BUNDLE_ID=me.kirsteins.pi

rustup target add aarch64-apple-ios-sim

if ! "$REPO/target/tools/bin/boltffi" --version 2>/dev/null | grep -q '0\.32\.1'; then
  cargo install --locked boltffi_cli --version 0.32.1 --root target/tools
fi

rm -rf "$SPIKE/apple/generated"
cargo run --locked -q -p pi-remote-crux-spike --bin codegen --features codegen,facet_typegen -- "$SPIKE/apple/generated"
(cd "$SPIKE/core" && "$REPO/target/tools/bin/boltffi" pack apple)
(cd "$SPIKE/apple" && xcodegen generate --quiet)

xcodebuild -project "$SPIKE/apple/SpikeApp.xcodeproj" -scheme SpikeApp -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath target/ios-spike \
  -skipPackagePluginValidation ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO build

IDS="$(xcrun simctl list runtimes -j | node -e '
  const { runtimes } = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const usable = runtimes.filter((r) => r.isAvailable && r.platform === "iOS");
  const version = (r) => r.version.split(".").map(Number);
  usable.sort((a, b) => {
    const [x, y] = [version(a), version(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    }
    return 0;
  });
  const runtime = usable[0];
  const phone = runtime?.supportedDeviceTypes.find((d) => d.productFamily === "iPhone");
  if (!runtime || !phone) { process.stderr.write("no iOS runtime with an iPhone device type\n"); process.exit(1); }
  console.log(phone.identifier, runtime.identifier);
')"
UDID=""
OUT="$(mktemp)"
cleanup() {
  if [ -n "$UDID" ]; then
    xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
    xcrun simctl delete "$UDID" >/dev/null 2>&1 || true
  fi
  rm -f "$OUT"
}
trap cleanup EXIT

# shellcheck disable=SC2086
UDID="$(xcrun simctl create "pi-remote-spike-check-$$" $IDS)"

xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" target/ios-spike/Build/Products/Debug-iphonesimulator/SpikeApp.app

# simctl sometimes reports FBSOpenApplicationServiceErrorDomain code=3 when the app exits during launch.
xcrun simctl launch --console-pty "$UDID" "$BUNDLE_ID" --spike-exit >"$OUT" 2>&1 || true
cat "$OUT"
if ! grep -Eq $'^CRUX_SPIKE_VIEW=Count is: 1\r?$' "$OUT"; then
  echo "FAIL: the app did not print CRUX_SPIKE_VIEW=Count is: 1" >&2
  exit 1
fi

xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
xcrun simctl delete "$UDID"
DEVICES="$(xcrun simctl list devices -j)"
if grep -qF "$UDID" <<<"$DEVICES"; then
  echo "FAIL: simulator $UDID was not deleted" >&2
  exit 1
fi
DELETED="$UDID"
UDID=""
echo "OK: the Rust core's view model reached the app in simulator $DELETED (deleted)"
