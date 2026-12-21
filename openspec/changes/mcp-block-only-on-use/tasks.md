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
