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
- [ ] 7.3 The live run, once, exactly as in Decision 10: `wrangler whoami`, `pnpm relay:deploy`, then `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20`. Stop and report to the lead if the login does not refresh, wrangler asks for an account, or the domain already has a record. Never deploy any other way, and change nothing else in the account or the zone. Keep the command output for 7.4.
- [ ] 7.4 Write `apps/relay/README.md` as in Decision 12, with the live run's date, commands and output under `## Deployed run`. Edit `docs/remote-architecture.md` as in Decision 12.
- [ ] 7.5 Write `apps/relay/test/readme.test.mjs` with the test `the readme documents the protocol, the limits, self-hosting and the live run`. Import `apps/relay/src/limits.ts` directly (Node 26 runs it). Split the readme by `## ` headings. For each exported number, the `## Limits` section has a line that starts with ``| `<NAME>` | <value> |``. For each entry of `CLOSE`, the `## Close codes` section has a line that starts with ``| <code> | `<reason>` |``. `## Self-hosting` contains `wrangler login`, `routes` and `pnpm relay:deploy`. `## Deployed run` matches `/\d{4}-\d{2}-\d{2}/` and contains `wss://pi-relay.kirsteins.me`, `scripts/smoke.mjs` and `RELAY_SMOKE_OK`. `docs/remote-architecture.md` contains `](../apps/relay/README.md)`. Run it. Commit and push.

## 8. Finish

- [ ] 8.1 Run every `Verified by` command of `specs/relay/spec.md` once more, and also `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm check:architecture`, `node --test scripts/typed-lint.test.mjs scripts/check-workspace-typechecks.test.mjs`, and `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "no APNs key, device token or bearer secret is committed"`. Fix what fails.
- [ ] 8.2 Check that `git status` is clean after the checks (wrangler writes only `.wrangler/`, which is ignored). Review the diff for code nobody uses, duplicate paths and any logging. Commit and push.
