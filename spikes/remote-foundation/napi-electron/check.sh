#!/usr/bin/env bash
# Spike (b): loads a napi-rs addon in an Electron utility process of a packaged macOS pi-gui build.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export PATH="$HOME/.cargo/bin:$PATH"

SPIKE=spikes/remote-foundation/napi-electron
STAGE=apps/desktop/out/remote-spike

pnpm install --frozen-lockfile
cargo build --locked --release -p pi-remote-napi-spike
pnpm --filter @pi-gui/desktop run build

trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE"
cp target/release/libpi_remote_napi_spike.dylib "$STAGE/pi_remote_spike.node"
cp "$SPIKE/entry.js" "$STAGE/entry.js"

pnpm --dir apps/desktop exec electron-builder --mac --dir --publish never \
  -c.directories.output=release-remote-spike

PI_APP_TEST_MODE=background PI_APP_TEST_RELEASE_DIR=release-remote-spike \
  pnpm exec playwright test -c apps/desktop/playwright.config.ts \
  apps/desktop/tests/production/remote-napi-addon.spec.ts

rm -rf "$STAGE"
if [ -e "$STAGE" ]; then
  echo "FAIL: $STAGE is still there after the check" >&2
  exit 1
fi
echo "OK: the napi addon ran in a utility process of the packaged app"
