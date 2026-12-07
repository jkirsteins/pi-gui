# Tasks

## 1. Card placement in main

- [x] 1.1 Write the unit test "an open card follows the last item and a resolved card stays where it was resolved" in `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, and update the existing placement unit tests to the new rule for open cards. Verify: they fail before 1.2.
- [x] 1.2 In `apps/desktop/electron/mcp/mcp-thread-cards.ts`, place an unresolved card after the last transcript item and pin a card's anchor to the last item the first time it is seen resolved. Verify: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts` passes.
- [x] 1.3 Add the core tests "an open card stays after the last transcript item" and "a resolved card stays where it was resolved", and update "card keeps its place after the transcript is reloaded" to expect the open card last. Verify: `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "transcript item|where it was resolved|keeps its place"` passes.

## 2. Composer explains the block

- [x] 2.1 Replace `McpComposerBlockedNotice` with a warning notice built from the open card's rows, naming each server and what it needs, with a Show card button; new `en` and `zh-CN` copy, old "card above" key removed, `MCP_SEND_BLOCKED_MESSAGE` reworded. Verify: core tests "the blocked notice names each open server and what it needs" and "composer cannot send while the card has an open row" pass.
- [x] 2.2 Give the send button a `title` with the reason while MCP-blocked. Verify: core test "the disabled send button explains why in its tooltip" passes.
- [x] 2.3 Add scroll-to-item on the conversation timeline (works with virtualization) and call it from Show card and from Enter while blocked. Verify: core tests "show card scrolls the card into view" and "enter while blocked scrolls the card into view" pass.

## 3. Integration

- [x] 3.1 Run the full `pnpm --dir apps/desktop run test:core:mcp-thread-card` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts apps/desktop/tests/unit/renderer-copy.spec.ts`, plus the repo typecheck and lint from `docs/ci-baseline.md`. Verify: all pass.
- [x] 3.2 Check the result on the real Electron surface with a screenshot of a blocked thread showing the card at the bottom and the composer notice. Verify: screenshot saved and described in the report.
