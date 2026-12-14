#!/usr/bin/env bash
# Spike (b): loads a napi-rs addon in an Electron utility process of a packaged macOS pi-gui build.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export PATH="$HOME/.cargo/bin:$PATH"

SPIKE=spikes/remote-foundation/napi-electron

pnpm install --frozen-lockfile
cargo build --locked --release -p pi-remote-napi-spike
pnpm --filter @pi-gui/desktop run build

# The stage lives under target/ (gitignored, read by no normal package). It cannot live under /tmp:
# electron-builder refuses files that reach outside the package through a symbolic link.
REPO="$(pwd)"
STAGE="$REPO/target/napi-spike-stage"
rm -rf "$STAGE"
mkdir -p "$STAGE/app"
cp target/release/libpi_remote_napi_spike.dylib "$STAGE/app/pi_remote_spike.node"
cp "$SPIKE/entry.js" "$STAGE/app/entry.js"
node -e '
  const [repo, stage] = process.argv.slice(1);
  require("fs").writeFileSync(`${stage}/electron-builder.json`, JSON.stringify({
    extends: `${repo}/apps/desktop/electron-builder.yml`,
    directories: { output: `${repo}/apps/desktop/release-remote-spike` },
    files: [{ from: `${stage}/app`, to: "out/remote-spike" }],
  }, null, 2));
' "$REPO" "$STAGE"
pnpm --dir apps/desktop exec electron-builder --mac --dir --publish never --config "$STAGE/electron-builder.json"

PI_APP_TEST_MODE=background PI_APP_TEST_RELEASE_DIR=release-remote-spike \
  pnpm exec playwright test -c apps/desktop/playwright.config.ts \
  apps/desktop/tests/production/remote-napi-addon.spec.ts

if [ -e apps/desktop/out/remote-spike ]; then
  echo "FAIL: apps/desktop/out/remote-spike exists; the spike must not be in the normal package input" >&2
  exit 1
fi
echo "OK: the napi addon ran in a utility process of the packaged app"
