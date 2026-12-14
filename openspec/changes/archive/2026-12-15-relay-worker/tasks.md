## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the exact names, values, wire format and code shape. Use them as written. Do not touch `spikes/remote-foundation/` (Decision 11).

## 1. Workspace package

- [ ] 1.1 Create `apps/relay/package.json`, `apps/relay/wrangler.jsonc` and `apps/relay/tsconfig.json` exactly as in Decision 1. Run `pnpm install` at the repository root, so `pnpm-lock.yaml` gets wrangler 4.173.1 for `@pi-gui/relay`.
- [ ] 1.2 Write `apps/relay/src/limits.ts` exactly as in Decision 6, and a first `apps/relay/src/worker.ts` that exports the Worker `fetch` and an empty `Room extends DurableObject<Env>`. Run `pnpm --filter @pi-gui/relay run types` to write `apps/relay/worker-configuration.d.ts`, and commit it.
- [ ] 1.3 Add `/apps/relay/worker-configuration.d.ts` to `.prettierignore`. Add `typedProject(["apps/relay/**/*.{ts,tsx,mts,cts}"], "apps/relay/tsconfig.json")` to `eslint.config.mjs`, after the `apps/website` entry. Add `"relay:deploy": "pnpm --filter @pi-gui/relay run deploy"` to the root `package.json` scripts.
- [ ] 1.4 Run `pnpm --filter @pi-gui/relay run typecheck`, `pnpm check:workspaces` and `node --test scripts/typed-lint.test.mjs`. All must pass.

## 2. Test harness and client helpers

- [ ] 2.1 Write `apps/relay/test/wrangler-dev.mjs` with `startRelay()` as in Decision 9 (start from `startRelay` in `spikes/remote-foundation/relay/test/relay.test.mjs`; drop `vars`; add `stop({ keep })`).
- [ ] 2.2 Write `apps/relay/scripts/relay-client.mjs` with `relayKey`, `phoneId`, `connect`, `connectDesktop`, `connectPhone` and `startPings` as in Decision 9. `connect` sends `ping` as soon as the socket opens. A `next*` call that timed out must remove its waiter, so it takes no later message.

## 3. Forwarding, desktop auth and the one phone (write each test first, see it fail, then the code)

- [ ] 3.1 In `apps/relay/test/relay.test.mjs`, write the test `frames pass between the room's desktop and phone only` from the spec scenario. Room A: desktop first (expect `{"type":"ready","phone":false}`), then a phone (expect `{"type":"phone-joined"}` at the desktop). Room B: one desktop and one phone. The room A phone sends 4 random bytes; the room A desktop gets exactly those bytes. The room A desktop sends 4 other random bytes; the room A phone gets exactly those. After 500 ms no room B client has any binary message in `received`. Close the room A phone; the desktop gets `{"type":"phone-left"}`.
- [ ] 3.2 Implement Decisions 2, 3, 4 and 8 in `apps/relay/src/worker.ts`: the Worker `fetch`, `Room` with `clients`, `desktop`, `phone`, `send`, `fetch`, `webSocketMessage`, `authenticate`, `closeClient`, `left`, `webSocketClose`, `webSocketError`. Leave `sweep`, `updateAlarm` and `alarm` for section 4, but call them where Decision 8 says (stub bodies are fine until then). Run the 3.1 check. Commit and push.
- [ ] 3.3 Write the test `a desktop that cannot sign for the room is closed with auth failed`. Make a room key and a phone in its room (first message `offline`). Then three desktop connections to that room, one after the other: `connectDesktop(url, otherKey, { room })`; `connectDesktop(url, roomKey, { nonce: <43 random base64url characters> })`; and a raw `connect` to `/v1/rooms/<room>/desktop` that reads the challenge and sends a 4-byte binary frame. Each `closed` must be `{ code: 4401, reason: "auth failed" }`. Then a raw `connect` that reads its challenge and sends nothing more, then a second raw `connect` to the same room: the first is closed with `{ code: 4401, reason: "auth failed" }` and the second gets a `challenge`. After 500 ms the phone's `received` must hold no message. Run it. Commit and push.
- [ ] 3.4 Write the test `a new desktop with the same key replaces the old one` from the spec scenario. The second desktop gets `{"type":"ready","phone":true}`. The phone must have exactly one `online` after the second `ready` and no `offline` (check `received` after 500 ms). The phone's next frame reaches the second desktop. Run it. Commit and push.
- [ ] 3.5 Write the test `the same phone replaces its socket and another phone is refused` from the spec scenario, with phone ids `idP` and `idQ` from `phoneId()`. Step 1: desktop, then phone P1 with `idP`. Step 2: phone Q1 with `idQ`: `closed` within 1000 ms is `{ code: 4403, reason: "another phone connected" }`; after 500 ms P1 has `readyState` 1 and the desktop's `received` is empty. Step 3: phone P2 with `idP`: P2 gets `online`; P1's `closed` is `{ code: 4409, reason: "replaced" }`; the desktop gets `phone-joined`, and after 500 ms its `received` holds no `phone-left`; the desktop sends 4 bytes; P2 gets them and P1's `received` has no binary message. Step 4: close P2; the desktop gets `phone-left`. Phone Q2 with `idQ` gets `online`, and the desktop gets `phone-joined`. Run it. Commit and push.

## 4. Presence and heartbeats

- [ ] 4.1 Write the test `the phone learns at once when the desktop closes and when it comes back` from the spec scenario. Time each wait with `next(1000)`. Run it (it should pass with section 3 code). Commit and push.
- [ ] 4.2 Write the test `a phone that joins while the desktop is away is told it is offline`. Case 1: a phone in a new room. Case 2: a raw desktop `connect` to another new room that reads the challenge and sends nothing more, then a phone in that room. Each phone's `nextJson(1000)` is `{"type":"presence","desktop":"offline"}`. Run it. Commit and push.
- [ ] 4.3 Write the test `the phone learns within 30 seconds when the desktop stops sending heartbeats` from the spec scenario. Use `startPings` on both clients. Record `lastPing` as the time of the desktop's last `ping` (stop its pings right after one is sent). Stop the desktop's pings after 20 s. Check that the phone's `received` holds no message at that point. Then wait for the phone's next message with `next(35000)`; it must be `offline`, and `Date.now() - lastPing` must be between 14000 and 30000. The desktop's `closed` is `{ code: 4408, reason: "heartbeat timeout" }`. Give this test a 90 s timeout (`{ timeout: 90_000 }`). It fails before 4.4.
- [ ] 4.4 Implement `sweep`, `updateAlarm` and `alarm` as in Decision 5. Run 4.1 to 4.3 and 3.5 again. Commit and push.

## 5. Limits

- [ ] 5.1 Write the test `frames over the size limit are refused with frame too large` from the spec scenario. Use frames filled with a byte pattern and compare them in full. After the oversized desktop frame, the phone gets `offline`. Implement if needed. Run it. Commit and push.
- [ ] 5.2 Write the test `a client over the message rate is refused with rate limited` from the spec scenario. Send the 200 frames in one synchronous loop. Count binary messages at the desktop 500 ms after the close. Implement if needed. Run it. Commit and push.

## 6. No stored data

- [ ] 6.1 Write the test `the relay stores no frame contents and no state after everyone leaves` as in Decision 9. The marker is `randomBytes(32)`. The phone sends it, and the desktop sends it back; check both arrive. Both close; wait 500 ms; `stop({ keep: true })`. Assert as in the spec scenario (the phone id only under `v3/do/`, because the local trace store under `v3/observability/` logs request URLs), then delete the folder. Run it. Commit and push.

## 7. Deploy, smoke client and docs

- [ ] 7.1 Write `apps/relay/scripts/smoke.mjs` as in Decision 10.
- [ ] 7.2 Write `apps/relay/test/deploy.test.mjs` with the test `one command deploys the relay to pi-relay.kirsteins.me`: read and check both `package.json` files and `JSON.parse` of `apps/relay/wrangler.jsonc` as in the spec scenario (`routes` deep-equals `[{ "pattern": "pi-relay.kirsteins.me", "custom_domain": true }]`). Run `apps/relay/node_modules/.bin/wrangler deploy --dry-run --outdir <temp>` with `cwd` `apps/relay` and an env that has `HOME` set to a new empty temp folder, `WRANGLER_SEND_METRICS=false`, and no `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` or `CLOUDFLARE_API_KEY`; expect exit 0. Start the local relay and run `node apps/relay/scripts/smoke.mjs <url>`; expect exit 0 and `RELAY_SMOKE_OK` in stdout. Delete the temp folders. Run it. Commit and push.
- [x] 7.3 The live run, once, exactly as in Decision 10, steps 1 to 10: build the bundle with `wrangler deploy --dry-run --outdir /tmp/pi-relay-bundle`, then use only the Cloudflare MCP tools (`mcp__cloudflare__search`, `mcp__cloudflare__execute`) to find the account and zone, check that no `pi-relay` Worker, DNS record or custom domain exists, record the before state, upload exactly `worker.js` with the `ROOM` binding and migration `v1`, turn the workers.dev URL off, attach `pi-relay.kirsteins.me`, record the after state, and wait for the domain. Then run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20`. Do not run `wrangler deploy` or `wrangler login`. Stop and report to the lead if anything for `pi-relay` already exists, a call is refused, or the domain does not answer in 10 minutes. Never delete or change anything that already exists in the account or the kirsteins.me zone. Keep the SHA-256 of `worker.js`, the API results and the smoke output for 7.4, without account ids, zone ids or tokens.
- [x] 7.4 Write `apps/relay/README.md` as in Decision 12, with the live run's date, commands and output under `## Deployed run`. Edit `docs/remote-architecture.md` as in Decision 12.
- [x] 7.5 Write `apps/relay/test/readme.test.mjs` with the test `the readme documents the protocol, the limits, self-hosting and the live run`. Import `apps/relay/src/limits.ts` directly (Node 26 runs it). Split the readme by `## ` headings. For each exported number, the `## Limits` section has a line that starts with ``| `<NAME>` | <value> |``. For each entry of `CLOSE`, the `## Close codes` section has a line that starts with ``| <code> | `<reason>` |``. `## Self-hosting` contains `wrangler login`, `routes` and `pnpm relay:deploy`. `## Deployed run` matches `/\d{4}-\d{2}-\d{2}/` and contains `wss://pi-relay.kirsteins.me`, `scripts/smoke.mjs` and `RELAY_SMOKE_OK`. `docs/remote-architecture.md` contains `](../apps/relay/README.md)`. Run it. Commit and push.

## 8. Finish

- [ ] 8.1 Run every `Verified by` command of `specs/relay/spec.md` once more, and also `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm check:architecture`, `node --test scripts/typed-lint.test.mjs scripts/check-workspace-typechecks.test.mjs`, and `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "no APNs key, device token or bearer secret is committed"`. Fix what fails.
- [ ] 8.2 Check that `git status` is clean after the checks (wrangler writes only `.wrangler/`, which is ignored). Review the diff for code nobody uses, duplicate paths and any logging. Commit and push.

## Review fix round 1

The designer checked every finding in a scratch copy of the PR head (`4c8e741f`) under `/tmp/rf1`. The code below was run there: all 12 tests pass on the unchanged relay, and each named mutation makes its check fail. The full scratch diff is in `/tmp/relay-review-fix-round-1.diff`. No product code in `apps/relay/src/` changes in this round.

- [x] R1.1 (finding 1, rule 1: demonstrated defect) Make `pnpm --filter @pi-gui/relay test` run the tests.
  - In `apps/relay/package.json`, set `"test": "node --test test/*.test.mjs"`. Node 26 loads `test/` as a module and fails with `MODULE_NOT_FOUND`. The glob also keeps `test/wrangler-dev.mjs` out of the run.
  - Regression check, inside the existing test `the readme documents the protocol, the limits, self-hosting and the live run` in `apps/relay/test/readme.test.mjs`, after the deployed-run checks:
    - Assert that `sections.get("Develop and test")` contains `pnpm --filter @pi-gui/relay test`.
    - Run that command with no test selected. Use `spawnSync(process.execPath, [path.join(repoRoot, "node_modules", "pnpm", "bin", "pnpm.cjs"), "--filter", "@pi-gui/relay", "test"], { cwd: repoRoot, env, encoding: "utf8", timeout: 60_000 })`, where `repoRoot` is `path.join(relayDir, "..", "..")`.
    - Build `env` as `Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(npm_|PNPM_|NODE_TEST_)/i.test(name)))`, then set `env.NODE_OPTIONS = "--test-reporter=tap --test-name-pattern=^__no_such_test__$"`. Two reasons. First, pnpm appends extra arguments after the file glob, and `node --test` ignores options that come after the files, so the options go through `NODE_OPTIONS`. Second, when this test runs inside `pnpm --filter @pi-gui/relay test`, the inherited `npm_*` and `PNPM_*` variables make the inner pnpm print nothing and exit 0 (seen in scratch).
    - Assert exit status 0. Assert that the number in the line `# tests <n>` of its stdout equals the count of files in `apps/relay/test/` whose name ends in `.test.mjs`. With no test selected, the runner reports one entry per file (3 now), and no test runs, so the check takes under 1 s and does not recurse.
    - Add `spawnSync` from `node:child_process` and `readdirSync` from `node:fs` to the imports.
  - Must fail on: `"test": "node --test test/"` (exit 1, `MODULE_NOT_FOUND`), and on a glob that matches no file, such as `test/no-such-*.test.mjs` (`# tests 0`).

- [x] R1.2 (finding 2, rule 3: review-bar gap) Send each oversized frame while the other side is connected, and check that it does not arrive.
  - The relay has no defect here. On the unchanged relay, a 65536-byte frame reached neither side: the desktop got only `phone-left`, and the phone got only `presence offline` (scratch probe). `webSocketMessage` closes on size at `apps/relay/src/worker.ts:138` and on rate at line 148. Both `return` before the forward at line 158. The auth (184) and heartbeat (227) closes never forward. After a close, later messages stop at `client.gone` (line 134). So no close path forwards first. Only the test changes.
  - Replace the body of the test `frames over the size limit are refused with frame too large` in `apps/relay/test/relay.test.mjs` with these steps:
    1. `const { key, desktop, phone, id } = await pair(url);` and `const tooLarge = { code: 4413, reason: "frame too large" };`.
    2. The two 65535-byte round trips, as now.
    3. `phone.send(pattern(65536))`. Assert `await phone.closedWithin()` deep-equals `tooLarge`. Assert `await desktop.nextJson(1000)` deep-equals `{ type: "phone-left" }`. `await sleep(500)`. Assert `desktop.received` deep-equals `[]`.
    4. `const again = await connectPhone(url, key.room, id);`. Assert `await again.nextJson(1000)` is `presence("online")`, and `await desktop.nextJson(1000)` is `{ type: "phone-joined" }`.
    5. `desktop.send(pattern(65536))`. Assert `await desktop.closedWithin()` deep-equals `tooLarge`. Assert `await again.nextJson(1000)` is `presence("offline")`. `await sleep(500)`. Assert `again.received` deep-equals `[]`.
  - Must fail on: `if (client.role === "phone") this.send(this.desktop(), message);` placed before the `closeClient` at line 138 (`desktop: expected text, got binary`), and the same line for `client.role === "desktop"` with `this.phone()` (`phone: expected text, got binary`).
  - Commit the reworded scenario "Frames over the size limit are refused" in `specs/relay/spec.md` with this fix. The designer already edited it. Its `Verified by` line is unchanged.

- [x] R1.3 (finding 3, rule 3: review-bar gap) Make the storage test catch encoded frames and key-value storage.
  - Durable Object key-value writes go into the table `_cf_KV` of the room's SQLite file, which the `_cf_` prefix rule let through. The unchanged relay writes only `__miniflare_do_name` and `_cf_METADATA` to the room file, and `_cf_ALARM` to `metadata.sqlite` (scratch dump).
  - In the test `the relay stores no frame contents and no state after everyone leaves` in `apps/relay/test/relay.test.mjs`:
    - Look for the marker in four forms in every file: `marker`, `Buffer.from(marker.toString("hex"))`, `Buffer.from(marker.toString("base64"))` and `Buffer.from(marker.toString("base64url"))`. Use the failure message `marker in ${file}`.
    - Replace the table-name `assert.match` with an exact list. For a file whose base name is `metadata.sqlite`, allow only `["_cf_ALARM"]`. For every other `.sqlite` file under `v3/do/`, allow only `["__miniflare_do_name", "_cf_METADATA"]`. Assert `allowed.includes(name)` with the message `table ${name} in ${file}`. Keep the `_cf_ALARM` row count check.
    - Replace `await Promise.all([desktop.closed, phone.closed])` with `await Promise.all([desktop.closedWithin(15_000), phone.closedWithin(15_000)])` (see R1.6). A close that the client starts takes about 10 s to finish on the local runtime.
  - Must fail on: `await this.ctx.storage.put("last", encodeBase64Url(message));` before the forward at line 158 (`marker in ...sqlite`), the same with `put("count", 1)` (`table _cf_KV in ...`), and a `CREATE TABLE f` plus an `INSERT` of the frame as hex through `ctx.storage.sql.exec` (fails on the marker and on the table).
  - Commit the reworded scenario "Nothing is stored after a session" in `specs/relay/spec.md` with this fix. The designer already edited it. Its `Verified by` line is unchanged.

- [x] R1.4 (finding 4, rule 3: review-bar gap) Make the deploy test run the documented root command.
  - In the test `one command deploys the relay to pi-relay.kirsteins.me` in `apps/relay/test/deploy.test.mjs`, replace the direct `spawnSync(wranglerBin, ["deploy", "--dry-run", "--outdir", outdir], ...)` with `spawnSync(process.execPath, [path.join(repoRoot, "node_modules", "pnpm", "bin", "pnpm.cjs"), "relay:deploy", "--dry-run", "--outdir", outdir], { cwd: repoRoot, env, encoding: "utf8", timeout: 120_000 })`. pnpm passes `--dry-run --outdir <dir>` through both scripts to `wrangler deploy`.
  - Build `env` the same way as in R1.1, without the `npm_*`, `PNPM_*` and `NODE_TEST_*` variables, then set `HOME` to the empty temp folder and `WRANGLER_SEND_METRICS` to `"false"`. Keep deleting `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_KEY`.
  - Keep the exit status 0 assertion, and add `assert.ok(existsSync(path.join(outdir, "worker.js")), ...)`. A pnpm filter that matches no workspace exits 0 and prints `No projects matched the filters`, so only the written bundle proves that the command reached wrangler.
  - Remove the now unused `wranglerBin` import from this file, and add `existsSync` to the `node:fs` import.
  - Must fail on: the workspace renamed to `@pi-gui/relay-renamed` (`pnpm relay:deploy --dry-run wrote no worker.js`), and the relay's `deploy` script set to `true`.

- [x] R1.5 (finding 5, rule 3: review-bar gap) Check the recorded smoke output, not the whole section.
  - In `apps/relay/test/readme.test.mjs`, after the existing deployed-run term checks, collect the fenced code blocks of the `Deployed run` section with `/^```[a-z]*\n([\s\S]*?)^```$/gm`. Find the first block that contains `scripts/smoke.mjs`, and take the block right after it as the output. Assert that it exists.
  - From its non-empty lines, assert that the last line equals `RELAY_SMOKE_OK` and that no line contains `RELAY_SMOKE_FAILED`.
  - The current README passes. Must fail on: the output block ending in `RELAY_SMOKE_FAILED timed out waiting for offline`, with `RELAY_SMOKE_OK` only in prose after the block.

- [x] R1.6 (finding 6, rule 5: lifecycle rule 2, a check must exit non-zero when the behaviour is wrong) Give every close wait a deadline.
  - In `apps/relay/scripts/relay-client.mjs`, add to `connect` a `closedWithin(ms = 5000)` function, and return it next to `closed`. It resolves with the value of `closed`, or rejects after `ms` with `new Error(\`${name}: not closed within ${ms} ms\`)`. It clears its timer when `closed` resolves.
  - In `apps/relay/test/relay.test.mjs`, replace every `await <client>.closed` with `await <client>.closedWithin()`. The race in the test `the same phone replaces its socket and another phone is refused` becomes `await q1.closedWithin(1000)`. The storage test uses `closedWithin(15_000)` (R1.3). Afterwards, `grep -n "\.closed\b" apps/relay/test/relay.test.mjs` must print nothing.
  - Must fail on: the `catch` in `authenticate` not calling `closeClient` (`desktop: not closed within 5000 ms`, after about 6 s instead of hanging), and the phone replacement in `fetch` not closing the old phone (`phone: not closed within 5000 ms`).

- [x] R1.7 Run, from the repository root:
  - every `Verified by` command of `specs/relay/spec.md`;
  - `pnpm --filter @pi-gui/relay test`, which must show 12 passing tests;
  - each "Must fail on" mutation of R1.1 to R1.6 once, in a scratch copy outside the worktree (never in the worktree), to confirm that its check fails;
  - `pnpm --filter @pi-gui/relay run typecheck`, `pnpm format:check` and `pnpm lint`.
    Commit the spec edits and the fixes, then push.
