## Why

For you, away from the Mac with the phone app. Pushes about MCP sign-in open read-only subagents, and the phone has nothing you can use to act on them. Most of these pushes are noise: they are sent when a thread starts with a signed-out server, even if no agent needs that server.

The opposite case is silent. When a run stops to wait for an MCP server, pi-gui sends no notification, shows no "Needs you" mark, and the phone shows nothing. The run waits until you are back at the Mac.

No backlog task is linked. The confirmed understanding is the scope.

## What Changes

- A signed-out or failed MCP server sends no notification, on the Mac or the phone, when no agent is waiting for it. The Mac's card, sidebar and Settings still show it.
- When an agent's run stops to wait for an MCP server, you get one notification that names the server. Tapping it on the phone opens the thread with a card. The thread has the "Needs you" mark while it waits. Role workers (implementer, reviewer and so on) stay silent and show only the mark. Helpers notify.
- The card lets you sign in on the phone. The sign-in page opens in the app, and after you approve, the server connects on the Mac and the run continues. The Mac's browser does not open.
- The card also lets you continue without the server. If the server failed and does not need sign-in, it lets you check again.
- If the sign-in fails or you close the page, the card stays, says what happened, and you can try again.
- The card closes when the server connects or is skipped on the Mac, or when the run stops. An open sign-in page closes with it.
- The card works in read-only threads too: helpers, workers and workflow subtask leads.
- The remote protocol gets version 17. Older phones and older desktops keep working. An older phone gets the notification and the mark, but no card, because it could not answer it.

Not changing: the Mac's MCP card, its Settings and its sign-in; no list of MCP servers on the phone; the wider MCP rethink (TASK-350) stays separate.

This needs a new phone build.

### Simpler options that were considered

- Quiet pushes only: the least code. A waiting agent stays stuck and the phone does not show it.
- A card with only "Continue without it": moderate desktop code, little phone code. You must go to the Mac to sign in.
- Sign-in on the card (chosen): the most code of the three, on the desktop and the phone.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-notifications`: MCP server notices are silent; a run that waits for a server notifies once.
- `mcp-sign-in`: a waiting run marks its thread; a sign-in can be started on the phone and finished on the Mac.
- `epic-workflow`: a subtask lead's thread can have the waiting mark for an MCP server.
- `desktop-remote-api`: the phone gets the open thread's MCP waits and can act on them.
- `remote-protocol`: version 17 with the MCP waits and their actions.
- `remote-client-core`: the core shows the MCP card and runs the sign-in page.
- `ios-app`: the card, the sign-in page and the capture of its redirect.

## Impact

- `apps/desktop/electron/mcp/mcp-thread-cards.ts`, `mcp-status-owner.ts`, new `phone-sign-in.ts`; `apps/desktop/electron/application/app-store.ts`, `main.ts`.
- `packages/pi-sdk-driver/src/bundled-mcp.ts`; `packages/session-driver/src/types.ts` (one new event).
- `apps/desktop/electron/platform/thread-notifier.ts`; `apps/desktop/contracts/desktop-state.ts`, `desktop-state-delta.ts`, `thread-groups.ts`.
- `apps/desktop/electron/remote/phone-projection.ts`, `phone-view.ts`, `phone-commands.ts`; `apps/desktop/electron/ipc/request-validation.ts`.
- `crates/pi-remote-protocol` (envelope, version, README, generated types), `crates/pi-remote-core`.
- `apps/ios/Pi/Shell/CoreShell.swift`, new `SignInPage.swift` and `RedirectListener.swift`; new `Views/McpCardBar.swift`; `Views/ThreadScreen.swift`.
- `docs/remote-threat-model.md`.
