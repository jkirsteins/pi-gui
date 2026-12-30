## Context

- pi warns "MCP servers need attention" when a session starts. `applyHostUiRequest` in `app-store.ts` turns this notice into the Mac's MCP card. The notice is still emitted as a session event, so `ThreadNotifier` sends it to the Mac and the phone.
- `McpThreadCards` (`apps/desktop/electron/mcp/mcp-thread-cards.ts`) stops a run in a `Hold` when a tool call names a server that needs attention (`holdForUse`), or when the agent calls `request_mcp_server` (`holdForRequest`). A hold raises no session event and no dialog. So nothing notifies, nothing marks the thread, and the phone does not know.
- pi signs in with OAuth. It listens on a loopback address of the Mac, opens the Mac's browser, and waits up to 5 minutes for the redirect. There are two paths: `pi mcp login` for servers in `mcp.json` (`runCliSignIn`), and in-process for the bundled servers (`signInBundledMcpServer`).
- The redirect address is not fixed. The host is `127.0.0.1`, `localhost` or `[::1]`. The port and the path can come from the server's settings. It is always in the link's `redirect_uri`.

### Spikes

Both were run before this design. The code is in the task's scratch folder.

**1. The phone can catch the redirect.** An iOS app opened the sign-in page with `ASWebAuthenticationSession` and listened with `NWListener` on the loopback address of the redirect. Run on the iOS 27.0 simulator only, not on a real iPhone.

| Case | Result |
| --- | --- |
| `127.0.0.1` | 5 of 6 passed |
| `[::1]`, first listener | 2 of 3 passed |
| `[::1]`, listener that refuses TLS at once | 6 of 6 passed |
| `localhost`, own path, both address families | 3 of 3 passed |
| 45 seconds in the background before approving | 3 of 3 passed |
| Sign-in page served over plain HTTP by the test itself | 3 of 3 passed |

The `127.0.0.1` failure came before any redirect: the test did not find the "Approve" link on the page. The cause is not known; the Mac was very heavily loaded.

The `[::1]` failure has a known cause. For `[::1]`, the page tries HTTPS first. The first listener left that attempt open, so the real request came 26 seconds later, 7 seconds after the test had stopped waiting. In the two passed runs it came after about 6.5 seconds. A listener that closes a connection at once when its first byte is `0x16` (a TLS hello) got the real request about 2.5 seconds later in every run.

An earlier version restarted its listener on every return to the active state, and 4 of 8 runs failed with "Address already in use". The fix is to restart only after a real move to the background and to try again 300 ms after a listener failure. All results in the table are with that fix. In each background run the first restart hit that error and the retry recovered, so the retry is needed. `SFSafariViewController` failed in both runs and is not used.

**2. The Mac can finish the sign-in from a caught URL, without its browser.** A GET of the caught URL on pi's own waiting listener completed the sign-in on both paths, with a random port, a fixed port with an own path, and `[::1]`. A denied sign-in ended with "The user denied access" and no token. With a no-op `open` first on the CLI's `PATH`, the Mac's browser opened 0 times; without it, 4 times.

A finding: pi serves `localhost` on `127.0.0.1` only. When another process held the same port on IPv6, a GET of `localhost` reached that process and the sign-in hung.

## Goals / Non-Goals

Goals: the confirmed requirements in `proposal.md`, with the smallest change that meets them.

Non-Goals:
- A list of MCP servers, sign-out or settings on the phone.
- A change to the Mac's card, Settings or browser sign-in.
- Lifting an MCP card to another thread. On the Mac the card is in the transcript of the thread whose run waits. The phone follows that.
- Phone sign-in on Linux or Windows. Phone access runs on macOS only.

## Decisions

### 1. A wait is its own state, not a question card

`McpThreadCards` keeps one wait for each server name that at least one hold of a thread still waits for. A new contract type in `apps/desktop/contracts/desktop-state.ts`:

```ts
export interface McpWait {
  /** `mcp-wait:<uuid>`, made when the thread starts to wait for this server. */
  readonly id: string;
  readonly server: string;
  readonly state: "needs-sign-in" | "starting" | "sign-in-open" | "on-mac" | "failed" | "checking";
  readonly error?: string;
  /** Only in state `sign-in-open`. */
  readonly signIn?: { readonly url: string; readonly redirect: string };
}
```

`DesktopAppState` gets `mcpWaitsBySession: Readonly<Record<string, readonly McpWait[]>>`, also listed in `DESKTOP_STATE_RECORD_KEYS`. A thread with no wait has no key. It is not saved: a hold ends with its run.

The state comes from the row (`rowState`) and the running sign-in:

| Row state | Wait state |
| --- | --- |
| `needs-auth`, can sign in | `needs-sign-in` |
| `needs-auth`, cannot sign in | `failed` |
| `signing-in`, started on the phone, no link yet | `starting` |
| `signing-in`, started on the phone, link known | `sign-in-open` |
| `signing-in`, started on the Mac | `on-mac` |
| `failed` | `failed` |
| `checking`, or `connected` while the hold still waits for the thread's own reconnect | `checking` |
| `skipped` | no wait |

`McpThreadCards.changed` works out the waits after `settleHolds` and hands them to a new host function `waitsChanged(sessionRef, waits)`. The app store keeps the old state when nothing differs. `sessionClosed` removes the key.

Why not a question `Card`: a question card is answered once, has fixed options, is recorded in the transcript, and is lifted to an entry point. A wait changes state many times, and its sign-in needs a link and a returned URL. An old phone would also draw it as a question it cannot answer.

### 2. Notifications

- `applyHostUiRequest` returns `true` when the MCP card took the notice (`captureNotify`, or a warning that `parseMcpAttentionWarning` reads). The app store then does not call `emitSessionEvent` for it. Only `ThreadNotifier` reads `hostUiRequest` among the subscribers, so nothing else changes. Any other warning or error is emitted as today.
- A new event in `packages/session-driver/src/types.ts`: `McpWaitStartedEvent { type: "mcpWaitStarted"; servers: readonly string[] }`. It is made like `mergeQueueEjected`. `McpThreadCards` calls the host's `waitStarted(sessionRef, servers)` once per new hold, with the names that had no wait in that thread before, after the state has the wait. No new names, no event. So two parallel calls to one server notify once, and a failed sign-in does not notify again.
- `ThreadNotifier` picks the event when the thread is not muted, not actively viewed and the "Needs input or approval" preference is on. The title is the thread's title. The body is `Waiting for MCP server "github"`, or `Waiting for MCP servers "github" and "linear"`.
- The target is the thread whose run waits, for a workflow subtask lead too. Its card is there, on the Mac and on the phone.

### 3. "Needs you"

In `apps/desktop/contracts/thread-groups.ts`, `awaitingAnswer` is also true when the thread has a wait. The sidebar mark, the phone's `needs_you`, the roll-up to the parent and the phone badge all read it, so they follow. The quick answer rule does not change.

A subtask lead's own row gets the mark while it waits for an MCP server. `epic-workflow` says today that a lead thread never has it, so that requirement changes.

### 4. A sign-in started on the phone

`McpStatusOwner.signIn` gets an option `onPhone`. `RunningSignIn` and `McpSignInProgress` carry it.

- **No browser on the Mac.** For the CLI, `runMcp` gets an `env` whose `PATH` starts with a private folder that holds one link, `open` to `/usr/bin/true`. The folder is under the app's temporary folder and is made at the first use. For a bundled server, `BundledMcpSignInOptions` gets `openBrowser` (default true).
- **One sign-in at a time.** If a sign-in of the same server is open on the Mac, a phone sign-in cancels it, waits until it has ended, and then starts. If a phone sign-in already runs, a second start does nothing. The Mac's card shows a phone sign-in as it shows its own: the link and Cancel. Opening that link on the Mac also completes it.
- **The link is checked.** New file `apps/desktop/electron/mcp/phone-sign-in.ts`, `phoneSignInLink(url)`: the link must be `https:`, or `http:` with a loopback host, and its one `redirect_uri` must be `http:` with a loopback host and a port. Otherwise the sign-in is cancelled and the wait shows "This server's sign-in works only on the Mac."

`McpStatusOwner.finishSignIn(workspaceId, scope, name, redirected)`:

1. It needs a running phone sign-in of that server with a known link. Otherwise: "This sign-in is no longer running. Try again."
2. `redirected` must have exactly the protocol, host, port and path of the link's `redirect_uri`, exactly one `state`, equal to the link's `state`, and no user info. Otherwise: "The sign-in page returned an unexpected address. Try again." The sign-in keeps running.
3. The Mac builds the address itself: the link's `redirect_uri`, with only the query taken from the phone. `localhost` becomes `127.0.0.1`. It sends one GET with `redirect: "manual"` and a 10 second limit, and does not read the body.
4. If the GET fails: "The Mac could not finish the sign-in. Try again." The error object is not logged, because it can hold the URL.

The result of the sign-in comes from pi as today: the wait closes when the server has connected in the thread, or shows pi's error. A denied sign-in goes the same way.

A phone sign-in that nobody finishes ends after pi's 5 minutes. No extra cleanup.

### 5. Protocol version 17

In `crates/pi-remote-protocol`: `SUPPORTED_VERSIONS` 1 to 17, `MCP_WAITS_SINCE_VERSION = 17`.

- `StateSnapshot.mcp_waits: Vec<McpWait>`, left out when empty. `StateChange.mcp_waits: Option<Vec<McpWait>>`, sent whole when it changed, empty once none is left. Same rules as `cards`.
- `McpWait { id, server, state, error?, sign_in?: McpSignInLink { url, redirect } }`. `McpWaitState` in snake case: `needs_sign_in`, `starting`, `sign_in_open`, `on_mac`, `failed`, `checking`.
- `ThreadAction::Mcp { wait, action }` with `McpWaitAction`: `sign_in`, `cancel_sign_in`, `finish_sign_in { redirect }`, `check_again`, `skip`. Its `thread` is the thread whose run waits.
- `redirect` in `finish_sign_in` is the new type `RedirectUrl`, a plain string in JSON. Its `Debug` prints `RedirectUrl(..)`, so a debug print of a message or an event cannot show the code.

`phone-projection.ts` gives the subscribed thread's waits, only for a session at version 17 or later. `phone-commands.ts` finds the wait by id in the thread; when it is gone it answers "This card is closed." It then calls one host function, `mcpWait(sessionRef, server, action)`.

| Phone | Desktop | Result |
| --- | --- | --- |
| Old | New | Notification and mark, no card |
| New | Old | No waits arrive, so no card. As today |
| New | New | The card |

### 6. The phone core

The core owns the card's text and rules. The app only draws it.

`ThreadView` gets `mcp_card: Option<McpCardView>`: the first wait of the open thread, shown when no question card shows. It has `wait`, `heading`, `status`, `message`, `sign_in_label`, `can_check_again`, `skip_label`, `pending`. The message box stays usable, because a message can be sent while a run waits.

| State | Status line | Buttons |
| --- | --- | --- |
| `needs_sign_in` | | "Sign in", "Continue without it" |
| `starting` | "Starting sign-in..." | "Continue without it" |
| `sign_in_open` | "Finish signing in on the page." | "Sign in", "Continue without it" |
| `sign_in_open`, URL sent | "Finishing sign-in on the Mac..." | "Continue without it" |
| `on_mac` | "Sign-in is open on the Mac." | "Sign in here", "Continue without it" |
| `failed` | | "Check again", "Continue without it" |
| `checking` | "Connecting..." | "Continue without it" |

The heading is `Waiting for MCP server "github"`. `message` is the last thing that went wrong: the wait's `error`, a refused command's text, or the core's own text below. A tap on a sign-in button or "Check again" clears it.

The sign-in page is a new effect, `SignInPage`: `Open { url, redirect }`, answered with `Caught(RedirectUrl)`, `Closed` or `Failed`; and `Close`.

- The page opens when the wait has its link and the user tapped a sign-in button for that wait on this phone. A tap in `sign_in_open` opens it at once, without a command. That covers an app that was restarted during the sign-in.
- `Caught`: the core sends `finish_sign_in`. When there is no session, it keeps the URL in memory and sends it after the next snapshot in which that wait still has the same link. A user can go to another app for a code, and the page can redirect the moment they return, before the phone is connected again. The URL is dropped after it is sent, or when the wait or its link is gone.
- `Closed`: message "You closed the sign-in page.", and the core sends `cancel_sign_in`.
- `Failed`: message "The sign-in page could not open.", and the core sends `cancel_sign_in`.
- The core sends `Close` when the wait is gone, its link changed or ended, or another thread opened.

### 7. The iOS app

- `Shell/RedirectListener.swift`: `NWListener` on the loopback address and port of `redirect`; both families for `localhost`. It takes only a GET with exactly the redirect's path that has a `state` and a `code` or `error`; any other request gets 404 and the page stays. It closes a connection at once when the first byte is `0x16`, because the page can try HTTPS first (spike 1). It answers with a short plain page, "Return to pi." It starts again after a real move to the background, and 300 ms after a listener failure while the page is open.
- `Shell/SignInPage.swift`: opens `ASWebAuthenticationSession` with the link, runs the listener, and reports exactly one result. It uses Safari's cookies, so you may already be signed in. iOS then asks "pi wants to use ... to sign in" first. The listener runs only while the page is open.
- `Views/McpCardBar.swift`: draws `mcp_card`. `ThreadScreen` shows it above `ReadOnlyBox` and above `ComposerBar`.
- Neither file logs a URL.

### 8. How it is tested

- A simulator shares the Mac's loopback. With a real desktop, pi's listener already holds the port that the app must use. So no test can run the whole path on one Mac. It is proven in two parts that meet at the caught URL:
  - a desktop test with the Rust test phone: the test plays the page, catches the URL and sends it;
  - a simulator test in which the test itself serves a sign-in page over plain HTTP and the app catches the redirect.
- The simulator test starts the page through the existing `PI_TEST_SEAMS` view: with `PI_TEST_SIGN_IN_URL` and `PI_TEST_SIGN_IN_REDIRECT` set, it draws a button that opens `SignInPage` and a label with the result. Debug builds only.
- One test with the real desktop and the simulator proves that the card is drawn in a read-only thread and that its button works. It uses "Continue without it".
- The remaining checks are unit and cargo tests.

## Review bar

What the scenario checks prove:

- The waits as state: when a wait starts, each state it goes through, and when it ends (a unit test of `McpThreadCards`).
- The notification: who gets it, its text and its target (unit). That a notice nobody waits for is silent, and that another warning still notifies (the real Electron app).
- The "Needs you" mark, its roll-up and the badge count (unit).
- The Mac's half of the sign-in, on the real Electron app with a real local OAuth server and a test phone: deny, try again, approve, the same run continues, no browser opens on the Mac, and no redirect URL in the output, the session file or the notification log.
- The check of the redirect URL, the takeover from a sign-in on the Mac, and the bundled servers (unit, with local servers).
- The version 17 JSON, the version gate for older phones, and the hidden debug text.
- The phone core: the card in each state, the page, a closed page, and a redirect caught while offline.
- The phone's half of the sign-in, on a simulator: the page opens, the redirect is caught, also after 45 seconds in the background, and Cancel is reported.
- The card in a read-only thread on a simulator against a real desktop, with "Continue without it".

What they leave out (accepted risks):

- A real iPhone. One sign-in there must be done by hand before release.
- The whole path in one run. A simulator shares the Mac's loopback, so the two halves are tested apart and meet at the caught URL.
- Real providers. All checks use a local OAuth server.
- A tap on a real push for this wait. The push uses the thread id and the route that the existing push checks cover.
- An older phone build on a device. The version 16 desktop check stands in.
- The look of the card, and iPad.
- What the Mac's card shows during a phone sign-in. It uses the card's existing "signing in" row.

## Size

The change has 28 scenarios, more than 12:

- 19 are new: 6 in `mcp-sign-in`, 4 in `remote-client-core`, 3 in `ios-app`, and 2 each in `desktop-notifications`, `desktop-remote-api` and `remote-protocol`.
- 8 are existing scenarios copied unchanged, because the text of their requirement changes.
- 1 is an existing protocol scenario that no longer says the highest version is 16.

Recommendation: keep one change. The user asked for sign-in on the phone. The waits, the card and the sign-in share one contract, so one change needs one protocol version, one phone build and one review.

The other choice is two subtasks:

1. Quiet notices, one notification per wait, the "Needs you" mark, and a card with "Continue without it" and "Check again". It stops the noise sooner.
2. Sign-in on the card.

It costs a second protocol version, a second phone build and a second review. Until the second one is merged, the user must go to the Mac to sign in. The user decides.

## Risks / Trade-offs

- **Not tried on a real iPhone.** The spike ran on a simulator. iOS does not document that a loopback listener works behind the sign-in page. Before release, one sign-in on a real iPhone must be done by hand. If it fails there, the rest of the card still works.
- **A provider can refuse the phone's page.** Some providers check the device or the network. Then the card shows the error or the user closes the page, and "Continue without it" still works.
- **The Mac's sign-in is taken over.** "Sign in here" cancels a sign-in that is open on the Mac. The button's text says so by its place: it shows only when the Mac has one open.
- **A phone sign-in left open** shows on the Mac's card for up to 5 minutes, with a link and Cancel.
- **The link's `state` is in the app state and on the phone.** It is not a secret of the user, and the window already gets the link today. The code goes only from the phone to the Mac inside the encrypted session.
- **A paired phone can sign the Mac in to an account of its choice.** A paired phone can already run code on the Mac. `docs/remote-threat-model.md` gets this as a residual risk.

## Migration Plan

No saved data changes. The desktop and the phone can be updated in any order. The card shows when both have version 17.

## Open Questions

None.
