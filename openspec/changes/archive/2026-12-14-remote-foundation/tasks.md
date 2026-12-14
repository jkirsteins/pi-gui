## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the exact names, versions and commands. Use them as written. In every shell script, start with `set -euo pipefail`, `cd "$(git rev-parse --show-toplevel)"` and `export PATH="$HOME/.cargo/bin:$PATH"`.

## 1. Repository hygiene (before any build output exists)

- [x] 1.1 Append to `.gitignore`: `/target/`, `.wrangler/`, `.dev.vars`, `/spikes/remote-foundation/crux-ios/apple/generated/`, `/spikes/remote-foundation/crux-ios/apple/*.xcodeproj/`, `/spikes/remote-foundation/crux-ios/apple/SpikeApp/Info.plist`.
- [x] 1.2 In `eslint.config.mjs`, add `"target/**"`, `"**/.wrangler/**"` and `"spikes/remote-foundation/crux-ios/apple/generated/**"` to the first `ignores` list.

## 2. Rust workspace and `pnpm check:rust`

- [x] 2.1 Write `scripts/check-rust.test.mjs` (node:test) first, with one test named exactly `check:rust passes on the repository workspace and fails on a format, clippy or test failure`. It fails before 2.2 because the script does not exist.
  - Run `node scripts/check-rust.mjs` with `cwd` at the repository root and expect exit 0. Run `cargo metadata --format-version 1 --no-deps --locked` and expect a workspace member package named `pi-remote-protocol`.
  - Make three temporary workspaces with `mkdtemp`. Each has `Cargo.toml` (`[package] name = "probe"`, `version = "0.1.0"`, `edition = "2024"`) and `src/lib.rs`, and runs `cargo generate-lockfile` before the script (the script uses `--locked`). The three `lib.rs` bodies, as JavaScript strings, are: `"pub fn f()->u8{1}\n"` (fails only fmt), `"pub fn f() -> bool {\n    let x = 1;\n    x == x\n}\n"` (fails only clippy, `eq_op`), and `"#[cfg(test)]\nmod tests {\n    #[test]\n    fn fails() {\n        assert_eq!(1, 2);\n    }\n}\n"` (fails only the test). The designer checked that each one fails only its own step. Expect a non-zero exit from `node <repo>/scripts/check-rust.mjs` with `cwd` at each temporary workspace.
  - Every spawn gets `PATH` with `$HOME/.cargo/bin` first.
- [x] 2.2 Write `scripts/check-rust.mjs` as described in design.md ("Rust workspace and its check"). Use `spawnSync` with `stdio: "inherit"` and `cwd: process.cwd()`.
- [x] 2.3 Add `"check:rust": "node scripts/check-rust.mjs"` to the root `package.json` scripts.
- [x] 2.4 Write the root `Cargo.toml` from design.md. Write `crates/pi-remote-protocol/Cargo.toml` (name `pi-remote-protocol`, version `0.1.0`, the four workspace fields) and `src/lib.rs` with `pub const PROTOCOL_VERSION: u32 = 0;` and one unit test `protocol_version_starts_at_zero`. Add the three spike crates of sections 3, 4 and 5 before running `cargo generate-lockfile`; commit `Cargo.lock`.
- [x] 2.5 Run the scenario check. Commit and push.

## 3. Spike (a): Crux core in the iOS simulator

- [x] 3.1 Create `spikes/remote-foundation/crux-ios/core/` from the crux tag `crux_core-v0.20.0`, folder `examples/counter/shared` (`git clone --depth 1 --branch crux_core-v0.20.0 https://github.com/redbadger/crux.git` into `/tmp`). Copy `src/app.rs`, `src/ffi.rs`, `src/lib.rs` and `src/bin/codegen.rs`.
  - `Cargo.toml`: package `pi-remote-crux-spike`, the four workspace fields, `[lib] crate-type = ["cdylib", "lib", "staticlib"]`, `[[bin]] name = "codegen"` with `required-features = ["codegen"]`, features `facet_typegen = ["crux_core/facet_typegen"]` and `codegen = ["dep:anyhow", "facet_typegen"]`, dependencies `boltffi = "=0.32.1"`, `crux_core = "=0.20.0"`, `facet = "=0.46.5"`, `serde = { version = "1", features = ["derive"] }`, optional `anyhow = "1"`, dev-dependency `crux_core = { version = "=0.20.0", features = ["testing"] }`.
  - In `ffi.rs`, write `EffectId(id)` instead of `EffectId::from(id)`.
  - Keep only the `increments_count` test in `app.rs`.
  - `codegen.rs`: read the output folder from the first argument (no clap), run `TypeRegistry::new().register_app::<Counter>()?.build()?` and `.swift(&Config::builder("SpikeTypes", &out).build())`.
  - `boltffi.toml`: as in design.md (package `pi-remote-crux-spike`, `crate = "pi_remote_crux_spike"`, output `../apple/generated/SpikeCore`, module and package `SpikeCore`, layout `ffi-only`, `include_macos = false`, `ios_architectures = []`, `simulator_architectures = ["arm64"]`).
  - Also add `boltffi-device.toml`, an overlay with only `[targets.apple]` and `ios_architectures = ["arm64"]`, for the one-time App ID step in 7.4.
- [x] 3.2 Create `spikes/remote-foundation/crux-ios/apple/`:
  - `project.yml`: name `SpikeApp`, local packages `SpikeCore` (`./generated/SpikeCore`) and `SpikeTypes` (`./generated/SpikeTypes`), one iOS application target `SpikeApp` with deployment target `18.0`, sources `SpikeApp`, both packages as dependencies, `info.path: SpikeApp/Info.plist` with `UILaunchScreen: {}`, and setting `PRODUCT_BUNDLE_IDENTIFIER: me.kirsteins.pi`.
  - `SpikeApp/core.swift`: the tag's `apple/CounterApp/core.swift` with `import SpikeTypes` and `import SpikeCore`, plus a method `currentCount() -> String` that deserializes `core.view()` and returns `view.count`.
  - `SpikeApp/SpikeApp.swift`: an `AppDelegate` (registers for remote notifications in `didFinishLaunching`, prints `APNS_DEVICE_TOKEN=<lowercase hex>` or `APNS_REGISTER_FAILED=<error>` and flushes stdout), and the `@main` app. In `init()`, when `CommandLine.arguments` contains `--spike-exit`, it creates a `Core`, calls `update(.increment)`, prints `CRUX_SPIKE_VIEW=\(core.currentCount())`, flushes stdout and calls `exit(0)`. The window shows the count text.
  - `SpikeApp/SpikeApp.entitlements` with `aps-environment` = `development`.
- [x] 3.3 Write `spikes/remote-foundation/crux-ios/check.sh`:
  1. `rustup target add aarch64-apple-ios-sim`.
  2. If `target/tools/bin/boltffi --version` does not print `0.32.1`, run `cargo install --locked boltffi_cli --version 0.32.1 --root target/tools`.
  3. `rm -rf spikes/remote-foundation/crux-ios/apple/generated`, then `cargo run --locked -q -p pi-remote-crux-spike --bin codegen --features codegen,facet_typegen -- spikes/remote-foundation/crux-ios/apple/generated`.
  4. In `spikes/remote-foundation/crux-ios/core`, run `<repo>/target/tools/bin/boltffi pack apple`.
  5. In `spikes/remote-foundation/crux-ios/apple`, run `xcodegen generate --quiet`.
  6. `xcodebuild -project spikes/remote-foundation/crux-ios/apple/SpikeApp.xcodeproj -scheme SpikeApp -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath target/ios-spike -skipPackagePluginValidation ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO build`.
  7. Pick the newest available iOS runtime and the first iPhone device type it supports from `xcrun simctl list runtimes -j` (use `node -e` to parse). `UDID=$(xcrun simctl create "pi-remote-spike-check-$$" <device type id> <runtime id>)`. Set `trap 'xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true; xcrun simctl delete "$UDID"' EXIT`.
  8. `xcrun simctl boot`, `xcrun simctl bootstatus "$UDID" -b`, `xcrun simctl install "$UDID" target/ios-spike/Build/Products/Debug-iphonesimulator/SpikeApp.app`.
  9. `xcrun simctl launch --console-pty "$UDID" me.kirsteins.pi --spike-exit > "$OUT" 2>&1 || true`, where `OUT` is a `mktemp` file. Print the output. `grep -q 'CRUX_SPIKE_VIEW=Count is: 1' "$OUT"` decides the exit code; print a clear failure message when it does not match.
- [x] 3.4 Run `bash spikes/remote-foundation/crux-ios/check.sh` and `pnpm check:rust`. Then run `git status --porcelain` and expect it empty: the check must change no tracked file. Commit and push.

## 4. Spike (b): napi-rs addon in the packaged app

- [x] 4.1 Write `apps/desktop/tests/production/remote-napi-addon.spec.ts` first, with one test named `a napi-rs addon loads in a utility process of the packaged app`, `test.setTimeout(120_000)`.
  - Launch with `launchPackagedDesktop(await makeUserDataDir("pi-gui-remote-napi-"), { testMode: "background" })` and wait for `harness.firstWindow()`.
  - Call `harness.electronApp.evaluate(async ({ app, utilityProcess }) => { ... })`. Build the entry path as the string `` `${app.getAppPath()}/out/remote-spike/entry.js` `` (dynamic `import()` does not work there), fork it with `serviceName: "remote napi spike"`, await the first `message`, kill the child and return `{ entry, message, isPackaged: app.isPackaged }`.
  - Expect `isPackaged` true, `entry` to contain `app.asar/out/remote-spike/entry.js`, and `message` to match `{ ok: true, processType: "utility", sum: 5 }`. Close the harness in `finally`.
- [x] 4.2 Create `spikes/remote-foundation/napi-electron/addon/` (crate from design.md, `build.rs` calling `napi_build::setup()`, `src/lib.rs` with `#[napi] pub fn spike_add(a: u32, b: u32) -> u32 { a + b }`) and `spikes/remote-foundation/napi-electron/entry.js` (CommonJS, from design.md).
- [x] 4.3 Write `spikes/remote-foundation/napi-electron/check.sh`:
  1. `pnpm install --frozen-lockfile`.
  2. `cargo build --locked --release -p pi-remote-napi-spike`.
  3. `pnpm --filter @pi-gui/desktop run build`.
  4. `STAGE=apps/desktop/out/remote-spike`, `trap 'rm -rf "$STAGE"' EXIT`, `mkdir -p "$STAGE"`, copy `target/release/libpi_remote_napi_spike.dylib` to `$STAGE/pi_remote_spike.node` and `spikes/remote-foundation/napi-electron/entry.js` to `$STAGE/entry.js`.
  5. `pnpm --dir apps/desktop exec electron-builder --mac --dir --publish never -c.directories.output=release-remote-spike`.
  6. `PI_APP_TEST_MODE=background PI_APP_TEST_RELEASE_DIR=release-remote-spike pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/production/remote-napi-addon.spec.ts`.
  7. `rm -rf "$STAGE"`, then fail with a message when `$STAGE` still exists.
- [x] 4.4 Run `bash spikes/remote-foundation/napi-electron/check.sh`, then `git status --porcelain` (expect empty). Commit and push.

## 5. Spikes (c), (d) and (e): relay, push route and Noise

- [x] 5.1 Create `spikes/remote-foundation/relay/package.json` (`"name": "pi-remote-relay-spike"`, `"private": true`, `"type": "module"`, dev dependency `"wrangler": "4.173.1"`) and run `pnpm --dir spikes/remote-foundation/relay install --ignore-workspace` once to write its `pnpm-lock.yaml`. Commit the lockfile. Create `wrangler.jsonc` from design.md with `"compatibility_date": "2026-12-01"`.
- [x] 5.2 Write `spikes/remote-foundation/relay/test/relay.test.mjs` first, with these three tests (names exact). Add a helper `startRelay({ vars })` that picks a free port (`net.createServer().listen(0)`, read the port, close), writes `vars` (if given) as `KEY="value"` lines with `\n` escaped to a `.dev.vars` file in a `mkdtemp` folder, spawns `node_modules/.bin/wrangler dev --ip 127.0.0.1 --port <port> --persist-to <temp> [--env-file <file>]` in the relay folder with `WRANGLER_SEND_METRICS=false`, waits up to 60 s for `Ready on` in its output, and returns `{ url, stop }`. Every test stops its relay in `finally`.
  - `two clients exchange text and binary frames and the other learns of a disconnect`: `relayExchange("ws://127.0.0.1:<port>", { room: "r1" })` returns the text `hello-from-a` at "b", the hex `010203` at "a", and the presence object `{ presence: "peer-left", role: "a" }` at "b".
  - `two Rust peers complete a Noise XX handshake through the relay`: `spawnSync("cargo", ["run", "--locked", "-q", "-p", "pi-remote-noise-spike", "--", <ws url>])` from the repository root, `PATH` with `$HOME/.cargo/bin` first, timeout 300 s. Expect status 0 and stdout to contain `NOISE_OK initiator=pong responder=ping`.
  - `the push route needs the bearer secret and sends a signed APNs request`: generate the bearer with `randomBytes(24).toString("hex")` and a P-256 key with `generateKeyPairSync("ec", { namedCurve: "P-256" })`. Start a local `http` mock that records each request (path, headers, body) and answers 200 with header `apns-id: 11111111-2222-3333-4444-555555555555`. Start the relay with vars `PUSH_BEARER` and `APNS_ORIGIN=http://127.0.0.1:<mock port>`. Call `POST /push` with body `{ deviceToken: "abcd", topic: "me.kirsteins.pi", keyId: "TESTKEY123", teamId: "TEAM123456", keyPem }`: once without `Authorization` (expect 401, mock saw nothing), then with `Bearer <bearer>` (expect 200 and JSON `{ status: 200, apnsId: "11111111-2222-3333-4444-555555555555" }`). Expect the mock to have seen `/3/device/abcd`, `apns-topic`, `apns-push-type: alert`, and a JWT whose header decodes to `{ alg: "ES256", kid: "TESTKEY123" }`, whose claims hold `iss: "TEAM123456"` and a numeric `iat`, and whose signature verifies with `createVerify("SHA256")` and `{ key: publicKey, dsaEncoding: "ieee-p1363" }`. Then start a second relay without `PUSH_BEARER` and expect 401 for a call with `Authorization: Bearer anything`.
- [x] 5.3 Write `src/worker.js`, `relay-client.mjs` and `push-once.mjs` as described in design.md. `relay-client.mjs` sets `binaryType = "arraybuffer"` on each socket and has a 20 s limit per wait.
- [x] 5.4 Create `spikes/remote-foundation/noise/` (crate `pi-remote-noise-spike` from design.md: `src/lib.rs` with `initiator` and `responder`, `src/main.rs` with the binary). Dependencies: `snow = "=0.10.3"`, `tokio = { version = "1", features = ["macros", "rt-multi-thread", "time"] }`, `tokio-tungstenite = { version = "0.30", features = ["native-tls"] }`, `futures-util = "0.3"`.
- [x] 5.5 Run the three relay scenario checks and `pnpm check:rust`, then `git status --porcelain` (expect empty). Commit and push.

## 6. Repository guards

- [x] 6.1 Run `pnpm format:check`, `pnpm lint` and `pnpm check:workspaces`. Fix the reported files with `pnpm exec prettier --write <files>` and by changing the code. Do not add spike source folders to ESLint or Prettier ignores; only generated output is ignored (1.2). Commit and push.

## 7. One-time cloud proofs (run once; record everything for section 8)

- [x] 7.1 Load the Cloudflare tools with `tool_search` (`mcp__cloudflare__execute`). Never run `wrangler login` or `wrangler deploy`. Before the deploy, list the account's Workers and Durable Object namespaces and record them. Deploy `spikes/remote-foundation/relay/src/worker.js` as Worker `pi-remote-spike` with the Durable Object migration, and enable its workers.dev route, exactly as in design.md ("One-time cloud proofs and their safety"). If any write call fails, stop and report to the lead. After the deploy, list again and confirm that only `pi-remote-spike` and its namespace were added.
- [x] 7.2 Run `node spikes/remote-foundation/relay/relay-client.mjs wss://pi-remote-spike.janis-kirsteins.workers.dev --idle 15` and `cargo run --locked -q -p pi-remote-noise-spike -- wss://pi-remote-spike.janis-kirsteins.workers.dev`. Keep the exact commands and output.
- [x] 7.3 Write a random bearer: `openssl rand -hex 32 > /tmp/pi-remote-spike-bearer`. Set it as secret `PUSH_BEARER` on `pi-remote-spike` through the MCP tool (`PUT .../workers/scripts/pi-remote-spike/secrets` with `{ "name": "PUSH_BEARER", "text": <value>, "type": "secret_text" }`).
- [x] 7.4 Get a device token:
  1. Build the spike app with `bash spikes/remote-foundation/crux-ios/check.sh` steps 1 to 5, then build it with `xcodebuild` as in step 6 but with `CODE_SIGN_IDENTITY=- CODE_SIGN_ENTITLEMENTS=SpikeApp/SpikeApp.entitlements` instead of `CODE_SIGNING_ALLOWED=NO`.
  2. Create and boot a new simulator, install the app, and launch it normally with `--console-pty` in the background.
  3. Copy the hex after `APNS_DEVICE_TOKEN=` into `/tmp/pi-remote-spike-token`. Do not print the token anywhere else.
- [x] 7.5 Run `PUSH_BEARER=$(cat /tmp/pi-remote-spike-bearer) node spikes/remote-foundation/relay/push-once.mjs --url https://pi-remote-spike.janis-kirsteins.workers.dev --key-file <(security find-generic-password -s apns-authkey -a A73TG8U67Y -w | base64 -d) --key-id A73TG8U67Y --team-id FN5YR78T7X --topic me.kirsteins.pi --device-token-file /tmp/pi-remote-spike-token`.
  - On `status: 200`, keep the output.
  - On `TopicDisallowed`, `DeviceTokenNotForTopic` or `BadDeviceToken`: register the App ID once. Run `boltffi pack apple --overlay boltffi-device.toml` in the core folder, then `xcodebuild ... -destination 'generic/platform=iOS' DEVELOPMENT_TEAM=FN5YR78T7X CODE_SIGN_STYLE=Automatic CODE_SIGN_ENTITLEMENTS=SpikeApp/SpikeApp.entitlements -allowProvisioningUpdates build`, so Xcode registers `me.kirsteins.pi` with the Push capability. Then get a new token with 7.4 and run 7.5 again. If Xcode cannot register the App ID, stop and report to the lead.
  - On 403 or `InvalidProviderToken`: stop and report to the lead. Never try another key.
- [x] 7.6 Delete the secret: `DELETE .../workers/scripts/pi-remote-spike/secrets/PUSH_BEARER`. List the Worker's secrets and record that the list is empty. Delete `/tmp/pi-remote-spike-bearer` and `/tmp/pi-remote-spike-token`. Delete the simulator you created.

## 8. The remote architecture doc

- [x] 8.1 Write `scripts/remote-architecture-doc.test.mjs` (node:test) with the five tests named in the spec's doc scenarios, using the section rules in design.md ("The doc and its check"). Read sections by their exact headings. Find a `### (x)` section by its heading prefix `### (a)` to `### (e)`. Use these patterns:
  - result: `^\*\*Result:\*\* (Holds|Fails)\s*$` (multiline); versions: a line starting with `**Versions:**` that contains `\d+\.\d+`; commands: `**Commands:**` followed by a fenced block with at least one non-blank line; a `Fails` section also needs lines starting with `**Replacement:**` and `**User agreement:**` with text after them;
  - deployed run: the strings `pi-remote-spike.janis-kirsteins.workers.dev`, `Workers Free`, `relay-client.mjs`, `pi-remote-noise-spike`, `"presence":"peer-left"`, `NOISE_OK`, and a date `\d{4}-\d{2}-\d{2}`;
  - APNs: the strings `api.sandbox.push.apple.com`, `push-once.mjs`, `status: 200`, `Secrets left on the Worker: none`, a date, and `apns-id: [0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}`;
  - decisions: lines `1. **` to `10. **` in `## Confirmed decisions`, and, case-insensitive, `source of truth`, `Durable Object`, `Hibernation`, `Noise`, `Crux`, `napi-rs`, `APNs`, `App Store`, `kirsteins.me`, `dogfood`; layout: the seven paths in the spec scenario inside `## Repository layout`; link: `docs/architecture.md` contains `](remote-architecture.md)`;
  - secrets: as in design.md, over `git ls-files -z`.
- [x] 8.2 Write `docs/remote-architecture.md` with the sections from design.md. Copy the ten decisions from TASK-360 (read it with the backlog tools) in simplified technical English. For (a) to (e), use the results, versions and commands of your own runs in sections 3 to 7, not the designer's spike notes. Run each assumption's commands exactly as you write them.
- [x] 8.3 Add one sentence with a link `[remote access architecture](remote-architecture.md)` to `docs/architecture.md`, in the section `## Product and support tooling`.
- [x] 8.4 Run the five doc scenario checks. Commit and push.

## 9. Close

- [x] 9.1 Run every scenario check of this change, `pnpm format:check`, `pnpm lint` and `pnpm check:workspaces`. Expect `git status --porcelain` to be empty afterwards. Report what ran and what happened.
- [x] 9.2 Review the diff for leftovers: no files under `/tmp` paths, no secret, no spike code in `apps/desktop/electron` or `apps/desktop/src`.

## Review fix round 1

Fixes for the BLOCKING findings of the review at `b23027fb`. The scenarios in `specs/` and their `Verified by` lines do not change. Nothing is deployed again and no push is sent to APNs again. Do every task, then run every scenario check of this change, the regression test of R1.1, `pnpm check:rust`, `pnpm format:check`, `pnpm lint` and `pnpm check:workspaces`, and expect `git status --porcelain` to be empty afterwards. Commit and push after each task that passes.

- [x] R1.1 (finding 1, rule 4: the private APNs key could go over plain HTTP or follow a redirect) `spikes/remote-foundation/relay/push-once.mjs`.
  - Right after the usage check and before any `readFileSync`, parse the destination: `let destination; try { destination = new URL(args.url); } catch { destination = undefined; }`. When `destination?.protocol !== "https:"`, write `push-once: --url must be an https:// URL\n` to stderr and `process.exit(2)`. Then build the request URL as `new URL("push", destination.href.endsWith("/") ? destination.href : destination.href + "/")`.
  - Pass `redirect: "error"` to `fetch`, so the credentials go in exactly one request and a 3xx answer throws instead of being followed.
  - Regression test, new file `spikes/remote-foundation/relay/test/push-once.test.mjs` (node:test), one test named `push-once sends nothing to a non-https url`. Start a local `http` server on `127.0.0.1` port 0 that counts requests and answers 200 with `{"status":200,"apnsId":"x","body":""}`. Write a throwaway key file (any text) and token file (`abcd`) into a `mkdtemp` folder. Run `spawnSync(process.execPath, [<relay dir>/push-once.mjs, "--url", "http://127.0.0.1:<port>", "--key-file", <key>, "--key-id", "K", "--team-id", "T", "--topic", "me.kirsteins.pi", "--device-token-file", <token>], { env: { ...process.env, PUSH_BEARER: "test-bearer" }, encoding: "utf8" })`. Expect status 2, stderr to match `/https:\/\//`, and the server's count to be 0. Close the server and remove the folder in `finally`. Before the fix the tool sends the request, so the count is 1 and the test fails. Run it with `node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/push-once.test.mjs "push-once sends nothing to a non-https url"`.
  - The redirect rule has no test: a test would need a local TLS server. It is the one `fetch` option above.
  - Do not change `docs/remote-architecture.md`: its recorded command already uses an `https://` URL.

- [x] R1.2 (finding 2, rule 2: a killed check leaves the spike in the normal package input) `spikes/remote-foundation/napi-electron/check.sh`. Replace the staging and packaging steps (lines 8 and 14 to 20 at `b23027fb`) with this. The designer ran it against this worktree: the files reached `app.asar` and `app.asar.unpacked` under `out/remote-spike`, `apps/desktop/out` stayed `main`, `preload` and `renderer` only, and `remote-napi-addon.spec.ts` passed.

  ```bash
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
  ```
  - Keep `pnpm install`, the cargo build, the desktop build and the Playwright step as they are. Remove the `trap 'rm -rf "$STAGE"' EXIT` line and the final `rm -rf "$STAGE"`. Replace the final existence check with: when `apps/desktop/out/remote-spike` exists, print `FAIL: apps/desktop/out/remote-spike exists; the spike must not be in the normal package input` to stderr and exit 1. The stage stays in the gitignored `target/` folder, which no normal package reads.
  - Keep the stage under `target/`: electron-builder refuses a stage under `/tmp`, because `/tmp` is a symbolic link ("Cannot copy file ... symlinked to file ... outside the package").
  - Proof: run `bash spikes/remote-foundation/napi-electron/check.sh` and expect exit 0 and `ls apps/desktop/out` to list only `main`, `preload` and `renderer`. Then run `grep -n 'apps/desktop/out' spikes/remote-foundation/napi-electron/check.sh` and expect only the final existence check.

- [x] R1.3 (finding 3, rule 3: `Count is: 10` passed) `spikes/remote-foundation/crux-ios/check.sh`. Replace the substring `grep -q 'CRUX_SPIKE_VIEW=Count is: 1'` with the anchored match `grep -Eq $'^CRUX_SPIKE_VIEW=Count is: 1\r?$' "$OUT"`. `--console-pty` output may end lines with a carriage return, and the `\r?` allows it. The designer checked the pattern: it matches `CRUX_SPIKE_VIEW=Count is: 1` with and without a carriage return, and rejects `Count is: 10` and a line with a prefix.
  - Proof: in a scratch copy (`git worktree add /tmp/rf-r13 HEAD`, removed afterwards with `git worktree remove --force /tmp/rf-r13`), change `model.count += 1` to `model.count += 10` in `spikes/remote-foundation/crux-ios/core/src/app.rs` and run its `check.sh`. Expect it to exit non-zero. On the real worktree, expect `bash spikes/remote-foundation/crux-ios/check.sh` to exit 0.

- [x] R1.4 (finding 4, rule 2: a failed delete was ignored, and a failed `mktemp` left the simulator) same file. Reorder and split the cleanup:
  - Before `xcrun simctl create`, add `UDID=""` and `OUT="$(mktemp)"`, then define `cleanup()` and run `trap cleanup EXIT`. `cleanup()` does `if [ -n "$UDID" ]; then xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true; xcrun simctl delete "$UDID" >/dev/null 2>&1 || true; fi; rm -f "$OUT"`. This path only runs when the check already failed.
  - After the output match succeeds, delete the simulator on the success path where failures count: `xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true`, then `xcrun simctl delete "$UDID"` (with `set -e`, a failed delete fails the check). Then `if xcrun simctl list devices -j | grep -q "$UDID"; then echo "FAIL: simulator $UDID was not deleted" >&2; exit 1; fi`. Then `DELETED="$UDID"`, `UDID=""`, and print the OK line naming `$DELETED`.
  - Proof: run the check and expect exit 0, then `xcrun simctl list devices | grep pi-remote-spike-check-` prints nothing. In the R1.3 scratch copy, replace the success-path `xcrun simctl delete "$UDID"` with `true` and expect the check to exit non-zero with `was not deleted`. Delete the left-over simulator by hand afterwards.

- [x] R1.5 (finding 5, rule 1: `ENOTEMPTY` in teardown, reproduced by the reviewer) `spikes/remote-foundation/relay/test/relay.test.mjs`, `startRelay`. The designer measured that wrangler exits within 15 ms of SIGTERM while one of its workerd processes is still running, so waiting for wrangler is not enough. wrangler's node, esbuild and both workerd processes share wrangler's process group, and the group was empty about 55 ms after SIGTERM in 3 of 3 runs.
  - Spawn wrangler with `detached: true`, so it leads its own process group.
  - Add `const groupAlive = (pgid) => { try { process.kill(-pgid, 0); return true; } catch (error) { return error.code !== "ESRCH"; } };` and `async function waitForGroupExit(pgid, ms) { const deadline = Date.now() + ms; while (groupAlive(pgid)) { if (Date.now() > deadline) return false; await new Promise((resolve) => setTimeout(resolve, 50)); } return true; }`.
  - Make `stop` async: remove the early-exit listener (keep a named reference `onEarlyExit` to the `exit` handler of the ready promise and call `child.off("exit", onEarlyExit)` instead of `removeAllListeners`). Then `try { process.kill(-child.pid, "SIGTERM"); } catch {}`. When `await waitForGroupExit(child.pid, 15_000)` is false, `try { process.kill(-child.pid, "SIGKILL"); } catch {}` and, when `await waitForGroupExit(child.pid, 5_000)` is still false, throw `new Error("wrangler dev did not stop")`. Then `rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })`.
  - Every caller awaits it: `await relay.stop()`, `await open.stop()`, and `await stop()` in the `catch` around `await ready`.
  - Proof: run the push scenario check 5 times in a row and expect 5 passes, and afterwards `ls "${TMPDIR:-/tmp}" | grep pi-remote-relay-` prints nothing.

- [x] R1.6 (finding 6, rule 3: a broken `pnpm check:rust` entry point and a lost `-D warnings` both passed) `scripts/check-rust.test.mjs`, the one existing test.
  - Repository case: read the root `package.json` and `assert.equal(scripts["check:rust"], "node scripts/check-rust.mjs")`. Then run `run("pnpm", ["check:rust"], repoRoot)` instead of `run("node", [script], repoRoot)` and expect status 0. The temporary workspaces keep running `node <script>`: that is the exact command the asserted script runs, and pnpm cannot run the root script with another working directory.
  - Replace the clippy probe body with `"pub fn f() -> u8 {\n    return 1;\n}\n"`. `clippy::needless_return` only warns by default, so this probe fails only when `-D warnings` is in force. The designer checked it: `cargo fmt --check` passes, `cargo test` passes, clippy without `-D warnings` exits 0, and with it exits 101.
  - Proof: two scratch mutations, each reverted: removing `"--", "-D", "warnings"` from `scripts/check-rust.mjs`, and changing the root `check:rust` script to `node -e "process.exit(42)"`. With each, the scenario command `node plugins/lifecycle/bin/check.mjs scripts/check-rust.test.mjs "check:rust passes on the repository workspace and fails on a format, clippy or test failure"` must exit non-zero. On the real code it exits 0.

- [x] R1.7 (finding 7, rule 3: a text frame passed as the binary frame) `spikes/remote-foundation/relay/relay-client.mjs` and the frames test.
  - In `relayExchange`, read the frame for "a" into `aFrame`, set `const aKind = typeof aFrame === "string" ? "text" : "binary"`, set `aHex = aKind === "binary" ? toHex(aFrame) : ""`, and return `{ bText, aHex, aKind, bPresence }`. With `binaryType = "arraybuffer"`, a binary frame is an `ArrayBuffer` and a text frame is a `string`.
  - In the command line branch, when `aKind !== "binary"` or `typeof bText !== "string"`, print `RELAY_FAILED expected a text frame at b and a binary frame at a` to stderr and exit 1. Its printed lines stay the same, so the recorded deployed output in the doc stays true.
  - In `relay.test.mjs`, test `two clients exchange text and binary frames and the other learns of a disconnect`, add `assert.equal(result.aKind, "binary")`.
  - Proof: in a scratch change to `src/worker.js` that forwards a binary message as `new TextDecoder().decode(message)`, the frames scenario check exits non-zero. Revert it.

- [x] R1.8 (finding 8, rule 3: any non-empty bearer was accepted) `relay.test.mjs`, test `the push route needs the bearer secret and sends a signed APNs request`. Right after the call without `Authorization`, add a call whose `authorization` header is `"Bearer " + randomBytes(24).toString("hex")`, and expect 401 and `mock.requests.length` still 0. This is "a call without the secret" in the scenario's words.
  - Proof: in a scratch change to `src/worker.js` that accepts any header starting with `Bearer `, the push scenario check exits non-zero. Revert it.

- [x] R1.9 (finding 9, rule 3: a Noise NN handshake passed as XX) `spikes/remote-foundation/noise/`. Make the binary prove the XX shape from the wire. The designer measured with snow 0.10.3 and empty payloads: `Noise_XX_25519_ChaChaPoly_BLAKE2s` sends handshake frames of 32, 96 and 64 bytes and each side learns the other's static public key; `Noise_NN_25519_ChaChaPoly_BLAKE2s` sends 32 and 48 bytes and no static key.
  - `src/lib.rs`: `handshake_state(initiator)` returns `(HandshakeState, Vec<u8>)`, the state and the generated keypair's public key. Add `pub struct Side { pub received: String, pub handshake_lengths: Vec<usize>, pub local_static: Vec<u8>, pub remote_static: Option<Vec<u8>> }`. `initiator` and `responder` return `Result<Side, Error>`. The initiator records `[n of message 1, reply.len(), n of message 3]`; the responder records `[first.len(), n of message 2, last.len()]`. Both read `hs.get_remote_static().map(<[u8]>::to_vec)` just before `into_transport_mode()`.
  - `src/main.rs`: after `try_join!`, return an error `handshake frames differ: {:?} vs {:?}` when the two `handshake_lengths` differ, and an error `static keys were not exchanged` unless `initiator.remote_static.as_deref() == Some(responder.local_static.as_slice())` and `responder.remote_static.as_deref() == Some(initiator.local_static.as_slice())`. Print `NOISE_OK initiator={} responder={} handshake={} static-keys=exchanged`, where `handshake` is the lengths joined with `,`.
  - `relay.test.mjs`, test `two Rust peers complete a Noise XX handshake through the relay`: replace the regex with `/NOISE_OK initiator=pong responder=ping handshake=32,96,64 static-keys=exchanged/`.
  - The doc keeps its recorded deployed output `NOISE_OK initiator=pong responder=ping`: it is what that run printed, and the doc check still finds `NOISE_OK`. Do not run the deployed relay again.
  - Proof: in a scratch change of `NOISE_PARAMS` to `Noise_NN_25519_ChaChaPoly_BLAKE2s` with `handshake_state` building without a local key and both sides running two handshake messages, the Noise scenario check exits non-zero. Revert it.

- [x] R1.10 (finding 10, rule 3: tool names in prose passed as recorded commands) `scripts/remote-architecture-doc.test.mjs`. Add a helper `fencedBlocks(section, language)` that returns the bodies of the fenced blocks whose opening fence line is exactly three backticks followed by `language`.
  - Test `the deployed relay run on the Workers Free plan is recorded`: keep the existing needles and date. Also require one `sh` block with a line that starts with `node spikes/remote-foundation/relay/relay-client.mjs wss://pi-remote-spike.janis-kirsteins.workers.dev` and a line that starts with `cargo run --locked -q -p pi-remote-noise-spike -- wss://pi-remote-spike.janis-kirsteins.workers.dev`, and one `text` block that contains `b got: {"presence":"peer-left","role":"a"}`, `RELAY_OK` and `NOISE_OK`.
  - Test `the real APNs sandbox push is recorded`: keep the existing needles. Also require one `sh` block with a line that contains `node spikes/remote-foundation/relay/push-once.mjs --url https://pi-remote-spike.janis-kirsteins.workers.dev`, and one `text` block that has a line exactly `status: 200` and a line that matches `^apns-id: <UUID>$`.
  - The current doc already has these blocks, so it passes unchanged. That the runs really happened stays an accepted risk of the review bar.
  - Proof: with the `sh` block of either section removed in a scratch edit of the doc, that section's scenario check exits non-zero. Revert it.

Refuted findings: none. All ten were checked against the code at `b23027fb` and the designer's measurements above, and each meets the rule it names.

## Review fix round 2

Fixes for the two BLOCKING findings of the review at `91312891`. The scenarios in `specs/` and their `Verified by` lines do not change. Nothing is deployed again and no push is sent to APNs again. After both tasks, run the scenario checks of spike (a) and of the three relay scenarios, `pnpm format:check` and `pnpm lint`, and expect `git status --porcelain` to be empty. Commit and push after each task that passes.

- [x] R2.1 (finding 1, rule 3: with `pipefail`, `simctl list ... | grep -q` reports "not found" when grep stops early and the listing gets a broken pipe) `spikes/remote-foundation/crux-ios/check.sh`, the deletion postcondition after `xcrun simctl delete "$UDID"`. Replace the piped `if` with:

  ```bash
  DEVICES="$(xcrun simctl list devices -j)"
  if grep -qF "$UDID" <<<"$DEVICES"; then
    echo "FAIL: simulator $UDID was not deleted" >&2
    exit 1
  fi
  ```
  - The command substitution reads the whole listing, and with `set -e` a failing `simctl list` fails the check on its own. The here-string has no pipe, so an early grep exit cannot change the result. The designer reproduced the bug in bash with `set -euo pipefail` and a listing of the UDID followed by 20000 lines: the piped form said "not found", and this form said "found".
  - Leave the other piped `grep -q` alone: line 13, the BoltFFI version check. Its input is one short line, so grep cannot stop before the writer finishes, and a wrong answer there only reinstalls the pinned CLI. Check with `grep -rn --exclude-dir=node_modules '| grep -q' spikes/remote-foundation` and expect only line 13 of `crux-ios/check.sh`.
  - Proof: run `bash spikes/remote-foundation/crux-ios/check.sh` and expect exit 0, then `xcrun simctl list devices | grep pi-remote-spike-check-` prints nothing. In a scratch copy (`git worktree add /tmp/rf-r21 HEAD`, removed afterwards with `git worktree remove --force /tmp/rf-r21`), replace `xcrun simctl delete "$UDID"` on the success path with `true` and expect exit non-zero with `was not deleted`. Delete that left-over simulator by hand.

- [x] R2.2 (finding 2, rule 1: after an early wrangler exit the 60 s readiness timer keeps the test process alive, reproduced by the reviewer) `spikes/remote-foundation/relay/test/relay.test.mjs`, `startRelay`.
  - Declare `let readyTimer;` next to `let earlyExitReject;`. Inside the `ready` promise, assign `readyTimer = setTimeout(...)` instead of `const timer = ...`, and in `onData` call `clearTimeout(readyTimer)`.
  - In `onEarlyExit`, call `clearTimeout(readyTimer)` before `earlyExitReject(...)`.
  - At the start of `stop`, also call `clearTimeout(readyTimer)`, so every path that ends the relay clears it: ready, early exit, the 60 s timeout itself, and stop.
  - Proof: in a scratch copy of the relay folder's `node_modules/.bin/wrangler`, replace the launcher with a script that runs `exit 42` (keep the original and put it back afterwards). Run `time node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "two clients exchange text and binary frames and the other learns of a disconnect"` and expect exit 1 in under 10 s. Restore the launcher, run the three relay scenario checks and expect all three to pass.

Refuted findings: none.
