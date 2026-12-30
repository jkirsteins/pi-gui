## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Add the script `"test:core:mcp-use-hold": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/mcp-use-hold.spec.ts"` to `apps/desktop/package.json`, next to `test:core:mcp-thread-card`.

## 1. The state read keeps what worked (Decision 1)

- [x] 1.1 In `apps/desktop/tests/unit/mcp-status-owner.spec.ts`, write `a failed mcp.json read keeps the bundled servers listed with the error` from its scenario. See it fail.
- [x] 1.2 Change `McpStatusOwner.performRead` as Decision 1 says. Update the test `output that is not the list shows pi's last error line and no servers`: rename it to `output that is not the list shows pi's last error line`, and expect `status.servers` to equal `[]`. Run the whole `mcp-status-owner.spec.ts`.
- [x] 1.3 In `apps/desktop/tests/core/bundled-mcp-servers.spec.ts`, write `sign in on a bundled server's card works while another bundled server cannot be read` (see Decision 8). See it fail with the `pi has not listed MCP server` error.
- [x] 1.4 Change `AppStore.readBundledMcpStatus` as Decision 1 says, and the `readError` comment in `apps/desktop/contracts/ipc.ts`. Run the scenario's `Verified by` command.

## 2. No send block (Decisions 2 and 3)

- [x] 2.1 In `apps/desktop/tests/core/mcp-thread-card.spec.ts`, replace `composer cannot send while the card has an open row` with `the composer sends while the card has an open row and a topic search gets the hint` from its scenario (give `oauth` the `mcp.json` description "OAuth test server."; model: `tool_search` with query "model prices", then the text "Plain reply."). See it fail. It passes only after section 5.
- [x] 2.1b In `apps/desktop/tests/core/remote-api.spec.ts`, write `a phone message is sent while the thread's MCP card has an open row` (Decision 8). See it fail; it passes after 2.2.
- [x] 2.2 Delete everything Decision 2 lists. Make the card changes of Decision 3 that do not need holds: the header label `mcpCard.open` "Not needed yet" with `data-testid="mcp-card-status"`, and the `data-holding` attribute (always `"false"` for now). Add the i18n keys `mcpCard.waiting` and `mcpCard.rowHolding` in `en.ts` and `zh-CN.ts`.
- [x] 2.3 In `mcp-thread-card.spec.ts`, delete the tests `the blocked notice names each open server and what it needs`, `show card scrolls the card into view`, `the disabled send button explains why in its tooltip` and `enter while blocked scrolls the card into view`, and the helpers `blockedReason`, `expectComposerBlocked`, `expectComposerFree` and any helper only they used. Rename `signing in from the card unblocks the thread and the next turn uses the server` to `signing in from the card connects the server and the next turn uses it`, `a denied sign-in from the card keeps the thread blocked` to `a denied sign-in from the card keeps the row open`, and `cancelling a sign-in from the card keeps the thread blocked` to `cancelling a sign-in from the card keeps the row open`. In every remaining test, replace an `expectComposerBlocked` with a check that the card has `data-resolved="false"`, and drop an `expectComposerFree` or replace it with a check that the card has `data-resolved="true"` where the scenario says the card is resolved.
- [x] 2.4 In `bundled-mcp-servers.spec.ts` test `switching a bundled server off hides it from threads and the badge`, delete the two `composer-mcp-blocked` assertions.
- [x] 2.5 In `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, replace every `cards.sendBlock(x)` check with a check of the placed card's `resolved` field (`placeInto(...)` then the `mcp-card` item): `toBeUndefined()` becomes `resolved === true` or no card, `toBe(MCP_SEND_BLOCKED_MESSAGE)` becomes `resolved === false`. Rename `a thread is blocked until each row is connected or skipped` to `a card is resolved once each row is connected or skipped`, and `a server switched off in Settings no longer blocks the thread` to `a server switched off in Settings resolves its row`.
- [x] 2.6 Run the `Verified by` commands of the scenarios in `specs/mcp-sign-in/spec.md` under `Signing in from the card`, `Check again reconnects a failed server in the thread`, `Resolving a server in one thread resolves it in every thread` and `The MCP card does not block sending`, plus `tests/unit/mcp-thread-cards.spec.ts` and `tests/unit/phone-commands.spec.ts`.

## 3. Which call names a server (Decision 4)

- [x] 3.1 Write `apps/desktop/tests/unit/mcp-use.spec.ts` with `a call names a server by its tool name or a word of its input` from its scenario. See it fail.
- [x] 3.2 Write `apps/desktop/electron/mcp/mcp-use.ts`. Run the scenario's `Verified by` command.

## 4. The hold on a named call (Decisions 5, 6 and 3)

- [x] 4.1 Write `apps/desktop/tests/core/mcp-use-hold.spec.ts` with the three scenarios of `A tool call that names a server needing attention waits on the card` (Decision 8). See them fail.
- [x] 4.2 Write `packages/pi-sdk-driver/src/mcp-attention.ts` with the types and steps 2 and 3 of Decision 5 (no request tool and no `tool_result` handler yet), export it, and wire `mcpAttention` into `SessionSupervisor`. In `runtime-entry.ts` pass `wait` only for now, with `hint` resolving `undefined` and `request` rejecting.
- [x] 4.3 Add the `"mcpUse.wait"` host handler in `app-store.ts`.
- [x] 4.4 Add `openRows`, `hold`, `holdForUse`, `settleHolds`, `changed` and the `holding` fields to `McpThreadCards` and the timeline types, as Decision 6 says. Show the waiting note and header in `mcp-card.tsx` (Decision 3).
- [x] 4.5 Run the `Verified by` commands of the three scenarios.

## 5. The search hint and request_mcp_server (Decisions 5, 6 and 7)

- [x] 5.1 Write `a thread's hint lists only its open rows with their descriptions` in `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, and `the hint and the request tool appear only while a server needs attention` in `packages/pi-sdk-driver/test/mcp-attention.test.mts`, from their scenarios. See them fail.
- [x] 5.2 Add `mcpAttentionHint` to `mcp-use.ts` (Decision 7), `hint`, `holdForRequest` and the `descriptions` host function to `McpThreadCards` and `AppStore` (Decision 6), and the `"mcpUse.hint"` and `"mcpUse.request"` host handlers.
- [x] 5.3 Add steps 1 and 4 of Decision 5 to the driver extension, and pass the real `hint` and `request` in `runtime-entry.ts`. Run both unit scenarios' `Verified by` commands and `pnpm --dir packages/pi-sdk-driver test`.
- [x] 5.4 Add `request_mcp_server waits on the card and sign in continues the run`, `skip answers request_mcp_server with the server unavailable` and `check again answers request_mcp_server for a failed server` to `mcp-use-hold.spec.ts`. Run them and the `Verified by` command of `A message sends while the card is open and a topic search gets the hint`.

## 6. Finish

- [x] 6.1 Run every `Verified by` command in `specs/mcp-sign-in/spec.md` of this change, and the whole `mcp-thread-card.spec.ts`, `bundled-mcp-servers.spec.ts` and `mcp-sign-in.spec.ts` core specs.
- [x] 6.2 Run the repository checks of `docs/ci-baseline.md` that cover the changed packages (typecheck and lint of `apps/desktop` and `packages/pi-sdk-driver`).
- [x] 6.3 Review the diff for dead code left by the removed block (unused props, CSS, i18n keys, helpers) and delete it.

## Review fix round 1

- [x] R1.1 (Rule 1, reproduced with `node /tmp/pi-gui-pr202-repro.mjs`) A needs-sign-in row whose folder probe says connected but whose own thread reconnect failed shows Connected, so the card is Resolved, the hold never settles, and the row has no actions. Fix in `apps/desktop/electron/mcp/mcp-thread-cards.ts`:
  - Add `reconnectFailed: boolean` to `RowRecord`. Set it to `false` where rows are created and in the `fresh` object of `acceptWarning`.
  - In `reconnectRow`, after the result: on `result.ok` set `row.reconnected = true` and `row.reconnectFailed = false`; otherwise set `row.actionError = result.message` and `row.reconnectFailed = true`. Do not change `reconnectFailed` when the reconnect starts.
  - In `rowState`, the needs-auth branch, replace `if (server?.state === "connected") return { ...base, state: "connected" };` with: when `server?.state === "connected"`, return `{ ...base, state: "checking" }` if `row.reconnectFailed && row.checking`; return `{ ...base, state: "failed", ...(row.actionError ? { error: row.actionError } : {}) }` if `row.reconnectFailed && !row.reconnected`; else return `{ ...base, state: "connected" }`.
  - In `settleHolds`, change the auto-reconnect condition from `!row.checking && !row.actionError` to `!row.checking && !row.reconnectFailed`, so a failed reconnect is not retried in a loop.
  - In `apps/desktop/src/features/conversation/mcp-card.tsx`, show the Check again button when `row.state === "failed" || row.state === "checking"` instead of `row.kind === "failed"`. For a failed-kind row this is the same set of states as before (its settled `connected` and `skipped` states show no actions). The `check-again` action already reconnects any row through `checkAgain` -> `reconnectRow`.
  - Test, in `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`: `a thread whose own reconnect fails after a sign-in shows the error, and check again settles its hold`. Set up a folder whose status lists `srv` (`scope: "project"`, `usesOAuth: true`) as `needs-auth`; accept a needs-auth warning for `srv`; start `holdForUse(ref, "tool_search", { query: "srv echo" }, signal)`. Switch the status to `connected`, call `statusChanged` and `signInFinished({ ..., name: "srv", connected: true })` with a `runCommand` that rejects with `connection closed`. Expect the placed card's row `state` to be `"failed"`, its `error` to be `"connection closed"`, `holding` to be true, the card's `resolved` to be false, and the hold to be still pending. Then make `runCommand` answer as the existing `check again reconnects in the thread without a toast, and a success fans out` test does, run `cards.run(ref, "srv", "check-again")`, and expect the hold to resolve to `{}` and the row to be `"connected"`. Before the fix the first expectations fail: the row is `"connected"` with no error and the card is resolved.

- [x] R1.2 (Rule 1, reproduced with `node /tmp/pi-gui-pr202-repro.mjs`) After a search turns `request_mcp_server` on, a Skip of the last open row during a non-search tool leaves the tool declared on the next model request. The spec says it is declared until no open row is left. Fix in `packages/pi-sdk-driver/src/mcp-attention.ts`, in the `tool_result` handler: when `tool?.reachesTools?.(event.input) !== "all"`, and `event.toolName !== REQUEST_MCP_SERVER_TOOL`, and `pi.getActiveTools()` includes `REQUEST_MCP_SERVER_TOOL`, ask `host.hint(refOf(context))` (a rejection counts as a hint, so the tool stays on) and call `setRequestTool(false)` when it gives `undefined`; return `undefined` in every case of this branch (the result is never changed). Leave the search branch and `execute` as they are. While the tool is off, a non-search result makes no call to main.
  - Test, in `packages/pi-sdk-driver/test/mcp-attention.test.mts`: `a non-search result turns request_mcp_server off once no open row is left`. With the fake `pi` and host: a `tool_search` result while the host gives a hint (the tool turns on); a `bash` result while the host still gives a hint (the tool stays on, the result is unchanged); a `bash` result after the host's hint became `undefined` (the tool is off, the result is unchanged); then a `bash` result counting host calls (no new `hint` call while the tool is off). Before the fix the third step fails: the tool stays active.

Contract: unchanged. No scenario text or `Verified by` command changes. Both fixes add regression tests only. R1.1 also changes how a needs-sign-in row looks after its thread's own reconnect failed (failed with the error and Check again, instead of Connected). No scenario describes that case.

## Review fix round 2

- [x] R2.1 (Rule 1, reproduced with `node /tmp/pi-gui-pr202-r1.mjs`) After a sign-in whose thread reconnect then failed, the row shows `failed` (R1.1), but `McpThreadCards.hint` still builds the hint from `row.kind`, so the agent reads `srv (needs sign-in)`. The requirement says the hint gives each open server's state. Fix in `apps/desktop/electron/mcp/mcp-thread-cards.ts`, `hint`: build each entry's `kind` from the row's shown state, not `row.kind`: `const { state } = this.rowState(sessionRef, row);` and `kind: state === "failed" || state === "checking" ? "failed" : "needs-auth"` (`needs-auth` and `signing-in` stay "needs sign-in"). Change nothing else.
  - Test, in `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`: `a thread's hint reports a row whose own reconnect failed as failed to connect`. Set up `srv` as in the R1.1 test (needs-auth warning, folder status switched to `connected`, `signInFinished` with a `runCommand` that rejects with `connection closed`). Expect `await cards.hint(ref)` to contain `srv (failed to connect)` and not to contain `needs sign-in`. Before the fix it contains `srv (needs sign-in)`.

Contract: unchanged. No scenario text or `Verified by` command changes; the fix adds a regression test only.
