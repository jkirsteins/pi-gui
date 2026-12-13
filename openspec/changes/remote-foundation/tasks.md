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
  - `project.yml`: name `SpikeApp`, local packages `SpikeCore` (`./generated/SpikeCore`) and `SpikeTypes` (`./generated/SpikeTypes`), one iOS application target `SpikeApp` with deployment target `18.0`, sources `SpikeApp`, both packages as dependencies, `info.path: SpikeApp/Info.plist` with `UILaunchScreen: {}`, and setting `PRODUCT_BUNDLE_IDENTIFIER: me.kirsteins.pi-remote.spike`.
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
  9. `xcrun simctl launch --console-pty "$UDID" me.kirsteins.pi-remote.spike --spike-exit > "$OUT" 2>&1 || true`, where `OUT` is a `mktemp` file. Print the output. `grep -q 'CRUX_SPIKE_VIEW=Count is: 1' "$OUT"` decides the exit code; print a clear failure message when it does not match.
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
  - `the push route needs the bearer secret and sends a signed APNs request`: generate the bearer with `randomBytes(24).toString("hex")` and a P-256 key with `generateKeyPairSync("ec", { namedCurve: "P-256" })`. Start a local `http` mock that records each request (path, headers, body) and answers 200 with header `apns-id: 11111111-2222-3333-4444-555555555555`. Start the relay with vars `PUSH_BEARER` and `APNS_ORIGIN=http://127.0.0.1:<mock port>`. Call `POST /push` with body `{ deviceToken: "abcd", topic: "me.kirsteins.pi-remote.spike", keyId: "TESTKEY123", teamId: "TEAM123456", keyPem }`: once without `Authorization` (expect 401, mock saw nothing), then with `Bearer <bearer>` (expect 200 and JSON `{ status: 200, apnsId: "11111111-2222-3333-4444-555555555555" }`). Expect the mock to have seen `/3/device/abcd`, `apns-topic`, `apns-push-type: alert`, and a JWT whose header decodes to `{ alg: "ES256", kid: "TESTKEY123" }`, whose claims hold `iss: "TEAM123456"` and a numeric `iat`, and whose signature verifies with `createVerify("SHA256")` and `{ key: publicKey, dsaEncoding: "ieee-p1363" }`. Then start a second relay without `PUSH_BEARER` and expect 401 for a call with `Authorization: Bearer anything`.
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
- [ ] 7.5 Run `PUSH_BEARER=$(cat /tmp/pi-remote-spike-bearer) node spikes/remote-foundation/relay/push-once.mjs --url https://pi-remote-spike.janis-kirsteins.workers.dev --key-file ~/Downloads/AuthKey_J8ZGU3RXT4.p8 --key-id J8ZGU3RXT4 --team-id FN5YR78T7X --topic me.kirsteins.pi-remote.spike --device-token-file /tmp/pi-remote-spike-token`.
  - On `status: 200`, keep the output.
  - On `TopicDisallowed`, `DeviceTokenNotForTopic` or `BadDeviceToken`: register the App ID once. Run `boltffi pack apple --overlay boltffi-device.toml` in the core folder, then `xcodebuild ... -destination 'generic/platform=iOS' DEVELOPMENT_TEAM=FN5YR78T7X CODE_SIGN_STYLE=Automatic CODE_SIGN_ENTITLEMENTS=SpikeApp/SpikeApp.entitlements -allowProvisioningUpdates build`, so Xcode registers `me.kirsteins.pi-remote.spike` with the Push capability. Then get a new token with 7.4 and run 7.5 again. If Xcode cannot register the App ID, stop and report to the lead.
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
- [ ] 8.4 Run the five doc scenario checks. Commit and push.

## 9. Close

- [ ] 9.1 Run every scenario check of this change, `pnpm format:check`, `pnpm lint` and `pnpm check:workspaces`. Expect `git status --porcelain` to be empty afterwards. Report what ran and what happened.
- [ ] 9.2 Review the diff for leftovers: no files under `/tmp` paths, no secret, no spike code in `apps/desktop/electron` or `apps/desktop/src`.
