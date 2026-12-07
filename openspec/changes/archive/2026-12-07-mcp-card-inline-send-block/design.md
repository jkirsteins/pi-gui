# Design

## Context

Cards live in main (`apps/desktop/electron/mcp/mcp-thread-cards.ts`), not in pi's session file, and `placeInto` splices them into the transcript each time it is published. Each card has an `anchor` (`{ after: id }`, `"start"`, `"pending"`, `"end"`). Whether a card is resolved is worked out on demand (`isResolved`) from the folder's shared MCP state and the thread's own skips, so a card can become resolved because of a sign-in in another thread. The renderer derives `mcpSendBlocked` from the transcript's `mcp-card` items (`App.tsx`) and shows `McpComposerBlockedNotice` under the composer. The timeline is virtualized and rows move once measured.

## Goals / Non-Goals

**Goals:** the open card is always where the conversation is, and the composer says plainly why it will not send and how to get to the fix.

**Non-Goals:** letting slash or shell commands through the block (TASK-135), the anchor and reconnect robustness items of TASK-136, and changing what rows or actions the card has.

## Decisions

- **Open card placed at the end in `placeInto`.** An unresolved card ignores its anchor and goes after the last transcript item. Doing this in main keeps one placement rule for every window and for `getSelectedTranscript`. Alternative: pin it in the renderer below the timeline. Rejected because the card would then not be part of the transcript the tests and other windows see.
- **Pin on resolve.** The first time `placeInto` sees a card resolved, it sets the card's anchor to the last transcript item of that call, or `"start"` for an empty transcript. Resolution is lazy and can come from another thread, so the first placement that sees it is the moment the person sees it change. The memoized `placed` result must not hide this: the item identity changes when the row state changes, so the cache already misses.
- **Notice built from the card rows in the renderer.** `McpComposerBlockedNotice` takes the open rows of the thread's open card (name and state) from the transcript the renderer already has. No new IPC. "Needs sign-in" covers `needs-auth` and `signing-in`; "failed to connect" covers `failed` and `checking`. Copy goes through i18n with `en` and `zh-CN` entries. The old `mcpCard.composerBlocked` key and its "card above" wording are removed. `MCP_SEND_BLOCKED_MESSAGE` in main is reworded to not say "above".
- **Warning look.** The notice uses the app's existing warning colour tokens with an icon, attached to the composer, not a grey hint line. It keeps `data-testid="composer-mcp-blocked"` and `role="status"`.
- **Tooltip via `title`.** A disabled button gets no pointer events, so a custom hover tooltip would not open. The send button's `title` carries the reason while blocked, which Chromium shows on disabled buttons and tests can read.
- **Scroll to card.** The timeline exposes a way to scroll to an item id, which works with virtualization by scrolling to the item's index rather than calling `scrollIntoView` on a DOM node that may not be rendered. Show card and a blocked Enter both call it (the disabled Send button cannot be clicked) with the open card's id.

## Risks / Trade-offs

- [The open card jumps down while an agent turn is streaming] -> intended: it stays next to the newest output, which is the point of the change.
- [A card resolved in another thread is pinned when this thread is next published, not at the exact resolve moment] -> acceptable; the visible placement only changes on publish anyway.
- [Existing tests that expect the card before later items] -> the reload test's expected order changes as written in the spec; the unit test "a card whose anchor is gone, or was never read, goes to the end" and the start-anchor test must be updated to the new rule for open cards.
