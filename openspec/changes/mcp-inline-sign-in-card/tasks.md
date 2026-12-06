# Tasks

## 1. Tests first

- [x] 1.1 Add the `test:core:mcp-thread-card` script to `apps/desktop/package.json` (same form as `test:core:mcp-sign-in`) and write `apps/desktop/tests/core/mcp-thread-card.spec.ts` with one test per scenario in `specs/mcp-sign-in/spec.md`, named exactly as in each scenario's Verified-by line. Reuse `oauth-mcp-server`, the stub browser and the scripted OpenAI server helpers. Verify: the script runs the file and the tests fail for the missing card.

## 2. Main process

- [x] 2.1 Parse pi's "MCP servers need attention" notify into config lines and server rows; drop it from toasts and the transcript; fall back to the toast when it does not parse. Add a unit test for the parser in `apps/desktop/tests/unit/` using the exact text from design.md's spike results. Verify: the unit test passes.
- [x] 2.2 Per-session card state with anchor, insertion into the published transcript (surviving `reloadTranscriptFromDriver`), merging a second warning, and derived row state from `McpStatusOwner` status, skip and per-session reconnect results. Verify: scenarios "warning shows as a card in the transcript and not as a toast", "config errors are listed on the card as text", "no card when every server is connected", "card keeps its place after the transcript is reloaded".
- [x] 2.3 Card actions over IPC with request validation (sign in, cancel, check again, skip). Check again runs `/mcp reconnect <name>` through the extension-command path and attributes its notifies to the row; success fans out to other sessions with an open row for that server; a completed sign-in runs the reconnect in every session listing the server. Extend `apps/desktop/tests/unit/ipc-request-validation.spec.ts`. Verify: that unit spec and `pnpm typecheck`.
- [x] 2.4 Refuse composer sends for a blocked session. Verify: scenario "composer cannot send while the card has an open row".

## 3. Renderer

- [x] 3.1 The MCP card component in the transcript (rows, states, errors, waiting link, buttons, resolved state) and the composer's blocked state with its reason. Add English and zh-CN strings. Verify: scenarios "signing in from the card unblocks the thread and the next turn uses the server", "a denied sign-in from the card keeps the thread blocked", "cancelling a sign-in from the card keeps the thread blocked", "check again reconnects a server that came up and the next turn uses it", "check again on a server that is still down keeps the row failed", and `apps/desktop/tests/unit/renderer-copy.spec.ts`.

## 4. Across threads

- [x] 4.1 Verify: scenarios "sign in from one thread resolves the same server in another thread", "check again in one thread reconnects the same server in another thread", "skip resolves the server only in the thread where it was clicked".

## 5. Whole change

- [x] 5.1 Run `pnpm check` and every scenario's Verified-by command; all pass. Check the real surface in the dev app with the user's real `mcp.json` (vercel, cloudflare, openrouter need sign-in): a new thread shows the card with three Sign in rows and no toast, the composer refuses to send, Skip on all three in that thread unblocks it, and a second thread still shows its card. Capture a screenshot.
