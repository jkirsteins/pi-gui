# Design

## Context

pi's MCP extension reports servers that need the person once per session with `ctx.ui.notify(..., "warning")` (`@earendil-works/pi-coding-agent/dist/extensions/mcp/index.js`, `reportProblems`). pi-gui turns every notify into a toast above the composer that main removes after 6 s (`apps/desktop/electron/extensions/extension-notices.ts`, `app-store.ts` `case "notify"`); only error notifies also go into the transcript (`app-store-timeline.ts`).

The `mcp-sign-in-ui` change added `McpStatusOwner` (`apps/desktop/electron/mcp/mcp-status-owner.ts`): one live status per folder from `pi mcp list --json`, sign-in and sign-out through `pi mcp login|logout`, pushed to every window. A sign-in of a global server is visible to every folder.

The transcript of a thread is rebuilt from pi's session file on several paths (`reloadTranscriptFromDriver`: focus reconcile after an outside change, tree navigation, worktree moves), so anything held only in the transcript cache is lost on reload.

## Spike results

Run against the bundled pi CLI in RPC mode with the `oauth-mcp-server` test fixture (`/tmp/spike-mcp-reconnect`):

- The warning text is exactly `MCP servers need attention:\n` + one line per problem indented by two spaces + `\nRun /mcp to fix.`. Line forms: `config: <file>: <message>`, `<name>: needs sign-in`, `<name>: failed: <first line of error>`.
- A server that was down when the session started stays `failed` in that session after it comes up. pi does not retry it on the next turn.
- `/mcp reconnect <name>` in the session reconnects it and notifies info `Reconnected to MCP server "<name>" (connected · 1 tool).`; afterwards `/mcp` lists it connected with its tool. On failure pi notifies the error at level `error`.
- A sign-in stored by `pi mcp login` outside the session is picked up at the session's next `turn_start` (already covered by `mcp-sign-in-ui`'s "a thread opened before sign-in calls the server tool on its next turn").

## Goals / Non-Goals

**Goals:**

- Replace pi's MCP warning with an actionable card in the thread's transcript.
- Block composer sends in that thread until every listed server is connected or skipped.
- One sign-in or reconnect resolves the server in every thread that lists it.

**Non-Goals:**

- Changing pi or its warning text. pi-gui recognizes the text pi sends today.
- Writing the card into pi's session file. The card belongs to the running session; after an app restart pi warns again in the new session and a new card appears.
- Blocking messages that do not come from this thread's composer (messages from other threads, scheduled tasks, extension commands). Blocking them could deadlock a lead waiting on a worker.
- Stopping a turn that is already running when the warning arrives.
- Showing a card for servers that go wrong later in a session; pi does not warn for those either.

## Decisions

### Recognize the warning in main, by its text

In main, a `notify` with level `warning` whose message starts with `MCP servers need attention:\n` and ends with `\nRun /mcp to fix.` is parsed into lines with the forms above. It is not added as a toast and not added to the transcript. Any other notify behaves as today. A message that starts this way but does not parse falls back to the toast, so a future pi wording change degrades to today's behavior instead of hiding the warning.

Alternatives considered: a pi-side event or an API on the MCP extension. Rejected: pi has none and the repo keeps `pi-sdk-driver` thin over pi. The core tests run against the bundled pi, so a wording change fails CI.

### Card state lives in main per session, and is placed into the published transcript

Main keeps, per session key, the card: an id, the transcript item it follows (anchor), its config lines, and its server rows (name, kind `needs-auth` or `failed`, pi's error, skipped flag, running action, last action error). When a thread's transcript is published, the card item is inserted after its anchor, or at the end when the anchor is not found. Because insertion happens at publish time from separate state, a reload from the session file keeps the card.

The anchor follows the rule existing cards use: if a reply is streaming when the warning arrives, the card goes before that reply; otherwise after the last item. A second warning in the same session adds its rows to the open card, or starts a new card when the previous one is resolved.

Alternatives considered: writing a `pi-gui.card` custom entry into the session file. Rejected: pi-gui would write app state into pi's files, and the card's live states (waiting, connected elsewhere) change after it is written.

### Row state is derived, so every thread stays in sync

A row's displayed state is computed, not stored:

- `skipped` if skipped in this thread.
- `needs-auth` rows are `connected` when the folder's `McpStatusOwner` status shows the server connected. Sign-in runs through `McpStatusOwner.signIn`, so waiting, link, Cancel and errors are the same as in Settings, and every thread whose folder sees the server (same folder, or any folder for a global server) gets the change from the status push.
- `failed` rows are `connected` when this session's own reconnect succeeded.

Check again on a `failed` row runs `/mcp reconnect <name>` in that session through the existing extension-command path (`sendExtensionCommand` in `app-store-composer.ts`, no user bubble). Notifies from that session while the app's own reconnect runs are attributed to the row: the `Reconnected to MCP server "<name>"` info marks it connected, an error notify becomes the row's error. Neither shows as a toast or a transcript row. When it succeeds, main runs the same reconnect in every other session with an open `failed` row for that server (same folder, or any folder for a global server), and refreshes the folder's `McpStatusOwner` status so the badge and Settings follow.

After a sign-in from a card completes, main also runs `/mcp reconnect <name>` in every session with an open row for that server, so the server's tools are there before the next prompt instead of relying only on `turn_start`.

### Blocking the composer

A session is blocked while its card has a row whose derived state is not `connected` or `skipped`. Main refuses the composer's send IPC for a blocked session with a clear error, and the renderer disables send and shows the reason under the composer, keeping the draft. Only the composer send path checks this.

### Card UI

A new transcript item kind rendered by its own component next to `extension-card.tsx`: title, one row per server with state, error text, and buttons (Sign in / Cancel with the waiting link, Check again, Skip), config lines as plain text. Resolved cards keep their rows with the final state and no buttons. All new text goes through the i18n messages in English and zh-CN.

## Risks / Trade-offs

- [pi changes the warning wording] -> the parse falls back to the toast; the core tests fail on the bundled pi so it is caught when pi is bumped.
- [Attributing notifies during an app-run reconnect] -> pi runs the command to completion before the driver call returns, and only notifies from that session in that window are taken; a stray notify in that window would be swallowed. Acceptable for a command that takes seconds.
- [Anchor item not found after a reload, e.g. after compaction] -> the card moves to the end of the transcript instead of disappearing.

## Testing

A new core Electron spec `apps/desktop/tests/core/mcp-thread-card.spec.ts`, run by a new `test:core:mcp-thread-card` script in `apps/desktop/package.json` (same form as `test:core:mcp-sign-in`). It reuses `oauth-mcp-server`, the stub browser and the scripted OpenAI model server from `mcp-sign-in-ui`. Tests that send messages use the scripted model to call the server's tool and assert the tool call reached the server.
