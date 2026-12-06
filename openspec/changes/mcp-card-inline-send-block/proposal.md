# Proposal

## Why

When pi reports MCP servers that need attention, the thread's MCP card is placed after whatever was last in the transcript at that moment, which is usually the very top of the thread. As the conversation grows the card scrolls out of sight, while the composer stays blocked. The only explanation is a small grey line under the composer that says "the card above" and names no server. The Send button just looks disabled, and pressing Enter does nothing visible. People cannot tell why they cannot send or where to fix it.

## What Changes

- While the MCP card has a server that is neither connected nor skipped, it is shown after the last item of the thread's transcript and moves down as new items arrive, so it sits where the conversation is happening.
- Once every server on the card is resolved, the card stays after the item that was last when it got resolved. It no longer moves.
- The grey hint under the composer is replaced by a warning notice attached to the composer. It names each open server and what it needs (sign-in, or a failed connection), and has a "Show card" button that scrolls the card into view.
- The disabled Send button gets a tooltip that gives the same reason.
- Pressing Enter (or clicking Send) while blocked scrolls the card into view instead of doing nothing. The typed text stays in the composer, as today.
- The block message main sends back for a refused send no longer says "the card above".

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `mcp-sign-in`: where the thread's MCP card is placed in the transcript, and how the composer explains that sending is blocked.

## Impact

- `apps/desktop/electron/mcp/mcp-thread-cards.ts`: card placement (open card at the end, resolved card pinned).
- `apps/desktop/src/features/conversation/mcp-card.tsx`, `composer-panel.tsx`, `hooks/use-session-composer.tsx`, `App.tsx`: blocked notice, Send tooltip, scroll-to-card on Show card and on Enter.
- `apps/desktop/src/features/conversation/conversation-timeline.tsx`: a way to scroll the (virtualized) timeline to the card.
- `apps/desktop/src/i18n/messages/en.ts`, `zh-CN.ts`, `apps/desktop/src/styles/*`: new copy and warning style.
- Tests: `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, `apps/desktop/tests/core/mcp-thread-card.spec.ts`.
