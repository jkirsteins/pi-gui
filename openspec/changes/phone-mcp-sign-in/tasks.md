## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Read `max` of `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs`. It should be 16. If it is 17 or more, use the next free number for every "17" of this change (specs, design, tests) and tell the lead. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. Use its names, texts and file paths as written. Run `pnpm install` once in the worktree.

## 1. Waits in the app state (design decisions 1 and 3)

- [x] 1.1 In `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, write "a wait starts once, follows its row and ends with its hold". Run it and see it fail.
- [x] 1.2 Add `McpWait` and `mcpWaitsBySession` to `contracts/desktop-state.ts` and the key to `DESKTOP_STATE_RECORD_KEYS`. Add the waits, `waitsChanged` and `waitStarted` to `McpThreadCards`, and wire both in `app-store.ts`. Add `onPhone` to `McpSignInProgress`.
- [x] 1.3 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write "a thread waiting for an MCP server has the waiting mark and so do its parents", see it fail, and change `awaitingAnswer`.
- [x] 1.4 Run both scenario commands, the whole `mcp-thread-cards.spec.ts`, `thread-groups.spec.ts` and `phone-badge.spec.ts`, and `pnpm --dir apps/desktop run typecheck`.

## 2. Notifications (design decision 2)

- [x] 2.1 In `apps/desktop/tests/unit/thread-notifier.spec.ts`, write "a run that starts to wait for an MCP server notifies once and names it". See it fail. Add `McpWaitStartedEvent` to `packages/session-driver/src/types.ts` and handle it in `thread-notifier.ts`. Emit it from the host's `waitStarted`, like `notifyEject`.
- [x] 2.2 In `apps/desktop/tests/core/quiet-notifications.spec.ts`, write "a signed-out or failed MCP server that nobody waits for sends nothing". See it fail. Make `applyHostUiRequest` return whether the MCP card took the notice, and do not emit the event then.
- [x] 2.3 Run both scenario commands, every scenario of the two modified `desktop-notifications` requirements, and `epic-workflow.spec.ts -g "a lead thread shows no card and no waiting mark"`.

## 3. Phone sign-in on the Mac (design decision 4)

- [x] 3.1 Write `apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts` with its three scenarios. Use `fakeHost` as in `mcp-status-owner.spec.ts`, and `startOAuthMcpServer` and `createStubBrowser` for the bundled one. See them fail.
- [x] 3.2 Add `phone-sign-in.ts` (`phoneSignInLink`, the redirect check, the `PATH` folder), `onPhone` and `finishSignIn` in `mcp-status-owner.ts`, `env` for `runMcp` in `main.ts`, and `openBrowser` in `bundled-mcp.ts`.
- [x] 3.3 Run the three scenario commands, the whole `mcp-status-owner.spec.ts` and `pnpm --dir apps/desktop run test:core:mcp-sign-in`.

## 4. Protocol version 17 (design decision 5)

- [x] 4.1 Write `crates/pi-remote-protocol/tests/mcp_waits.rs` with its two tests. See them fail.
- [x] 4.2 Add the types, `RedirectUrl` with its own `Debug`, the version and the constant. Update the README. Update the version asserts in `tests/{versions,decisions,message_ids,subthread_cards}.rs` and the texts and ranges in `crates/pi-remote-core/tests/screen.rs`. Regenerate `generated/` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [x] 4.3 In `docs/remote-threat-model.md`, under "Stolen phone", add the mitigation "The redirect of an MCP sign-in is not in the debug text of a message" with its test, and the residual risk that a paired phone can sign the Mac in to an MCP account of its choice. Say there that the Mac delivers a redirect only to the running sign-in's own loopback address, and that desktop unit tests check it.
- [x] 4.4 Run the three scenario commands of `specs/remote-protocol/spec.md` and `cargo test -p pi-remote-protocol`.

## 5. Desktop side of the phone (design decision 5)

- [x] 5.1 Write "a phone from version 17 gets the MCP waits, and an older phone does not" in `phone-view.spec.ts` and "each MCP action reaches the waiting server, and a closed wait refuses" in `phone-commands.spec.ts`. See them fail.
- [x] 5.2 Add the projection with its version gate, the change, the case in `request-validation.ts`, the command and the host function `mcpWait` in `main.ts`. Never log the action's content.
- [x] 5.3 Write `apps/desktop/tests/core/phone-mcp-sign-in.spec.ts` with "a sign-in on the phone continues the waiting run". Take the MCP set-up from `mcp-use-hold.spec.ts` and the phone set-up from `phone-cards.spec.ts`. Run the three scenario commands and `mcp-use-hold.spec.ts`.

## 6. Phone core (design decision 6)

- [x] 6.1 Write `crates/pi-remote-core/tests/mcp_waits.rs` with its four tests. See them fail.
- [x] 6.2 Add `mcp_waits` to the mirror, the card view, the events, the `SignInPage` effect and the rules of decision 6 in a new `mcp_waits.rs`. Regenerate the Swift shell types.
- [x] 6.3 Run the four scenario commands, `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift` and `cargo test -p pi-remote-core`.

## 7. iOS app (design decisions 7 and 8)

- [x] 7.1 Write `apps/ios/PiUITests/SignInPageTests.swift` with its two tests. The test serves the page with an `NWListener`. The system asks before the page opens: tap "Continue" in `com.apple.springboard`. See them fail.
- [x] 7.2 Add `RedirectListener.swift`, `SignInPage.swift` and the debug seam in `RootView.swift`, and handle the effect in `CoreShell.perform`.
- [x] 7.3 In `apps/desktop/tests/production/ios-app.spec.ts`, write "the simulator app continues a helper's run without an MCP server". See it fail. Add `McpCardBar.swift` and show it in `ThreadScreen.swift`.
- [x] 7.4 Run the three scenario commands and `node apps/ios/scripts/ios.mjs lint`.

## 8. Close

- [x] 8.1 Run every `Verified by` command of this change, `pnpm --dir apps/desktop run typecheck` and the repository's lint. Review the diff for unused code and for any place that could log a redirect URL.
- [x] 8.2 Say in the pull request that the sign-in page was tested only in a simulator, and that one sign-in on a real iPhone must be done by hand before release.

## Review fix round 1

No scenario text and no `Verified by` command changes. Every fix below is code plus a regression test. Commit and push after each task.

- [x] R1.1 (finding 3, rule 2: a cancelled phone sign-in still takes a redirect) In `apps/desktop/electron/mcp/mcp-status-owner.ts`, `finishSignIn`: treat a cancelled sign-in as not running. Replace the `link` line with `const link = signIn?.onPhone && !signIn.cancelled && signIn.url ? phoneSignInLink(signIn.url) : undefined;`. Nothing else changes. Test: in `apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`, add `test("a cancelled phone sign-in takes no redirect", ...)`. Use `ownerWithServer()`, a recording HTTP server on `127.0.0.1:<port>` as in "only the running phone sign-in's own redirect is delivered", and the redirect address `http://localhost:<port>/cb/x`. Start a phone sign-in, give its run the link with `signInOutput(link(own))`, call `owner.cancelSignIn("w", "srv")`, and do not call `finish` on the run, so pi has not exited. Then `finishSignIn` with `${own}?code=c1&state=s1` must reject with `NOT_RUNNING`, and the server must have no request. It fails before the fix because the sign-in stays in `signIns` until `runLogin`'s `finally`, so the GET is sent.

- [x] R1.2 (finding 4, rule 2: closing the page while offline never cancels the sign-in on the desktop) In `crates/pi-remote-core/src/mcp_waits.rs`, hold the page's answer until the desktop can get it, for a close as for a redirect:
  - Rename `struct Caught` to `Held`, and replace its field `redirect: String` with `answer: PageAnswer`. Add `enum PageAnswer { Redirect(String), Cancel }`. Rename the field `McpCard::caught` to `held`, and update its doc comment to "A page answer the desktop has not got yet. Kept in memory only."
  - In `on_sign_in_page`: for `Caught { redirect }`, set `held` with `PageAnswer::Redirect(redirect)`, as today. For `Closed` and `Failed`, set `self.mcp.message` as today, then set `held` with `PageAnswer::Cancel` and the page's thread, wait and link. Both branches end with `return self.send_held();`.
  - Rename `send_caught_redirect` to `send_held`, and update its one call in `app.rs` (line 841). Keep its checks: not stale, the open thread is the held one, and the wait still has the same link. Otherwise the answer stays held, or is dropped as today. For `PageAnswer::Redirect`, set `sent` and send `FinishSignIn`, as today. For `PageAnswer::Cancel`, send `CancelSignIn` and do not set `sent`.
  - In `mcp_redirected`, count `held` only when its answer is `PageAnswer::Redirect`.
  - `forget` clears `held`, as it clears `caught` today.

  Test: in `crates/pi-remote-core/tests/mcp_waits.rs`, add `a_page_closed_while_offline_cancels_after_the_reconnect`, built like `a_redirect_caught_while_offline_is_sent_after_the_reconnect`. With the page of m1 open, close the socket, answer the page with `Closed`, connect again, and give a snapshot with m1 and the same link. The desktop gets exactly one `cancel_sign_in` for m1, after that snapshot, and the card shows "You closed the sign-in page.". In a second run, the snapshot has m1 with no link, and the desktop gets no `cancel_sign_in`. It fails before the fix because `send_mcp` drops the command while stale and nothing sends it again.

- [x] R1.3 (finding 5, rule 2: a redirect written as `http://LOCALHOST:<port>/...` works on the Mac and not on the phone) Give the phone the redirect in its normal form, so the Mac and the phone read the same text. In `apps/desktop/electron/mcp/phone-sign-in.ts`, `phoneSignInLink` returns `redirect: target.href` instead of the raw `redirect` string. `new URL` makes the host lower case and writes IPv6 as `[::1]`: `http://LOCALHOST:8080/callback` becomes `http://localhost:8080/callback`, and `http://[0:0:0:0:0:0:0:1]:5/cb` becomes `http://[::1]:5/cb`. `redirectToDeliver` and pi's listener both read the address with `new URL`, so they accept it unchanged. Do not change `RedirectListener.swift`. Test: in `apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`, add `test("the phone gets the redirect in its normal form", ...)`. Call `phoneSignInLink(link("http://LOCALHOST:8080/callback"))` and `phoneSignInLink(link("http://[0:0:0:0:0:0:0:1]:5/cb"))`, and expect `redirect` to be `http://localhost:8080/callback` and `http://[::1]:5/cb`. It fails before the fix because the raw string comes back.

- [x] R1.4 (finding 6, rule 3: the log check of "only the running phone sign-in's own redirect is delivered" cannot see a logged object) In `apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`, at the end of that test, turn each captured argument into text with `inspect(arg, { depth: Infinity, showHidden: true, breakLength: Infinity })` from `node:util`, instead of `String`. Strings stay as they are. Prove it: run the scenario's `Verified by` command with `NODE_OPTIONS="--require <scratch>/review-292/structured-log-mutation.cjs"` (the reviewer's file in the task scratch folder). It must fail. Without the preload it must pass. Put both results in the report.

- [x] R1.5 Run the `Verified by` commands of "only the running phone sign-in's own redirect is delivered", "a phone sign-in takes over from one on the Mac and refuses a link it cannot catch", "a sign-in on the phone continues the waiting run", and the four `remote-client-core` scenarios. Also run `cargo test -p pi-remote-core` and `pnpm --dir apps/desktop run typecheck`.

Refuted:
- Finding 1 (rule 4, undici debug output shows the callback URL): only the person who starts the app can turn this on, by setting `NODE_DEBUG=undici` or `NODE_DEBUG=fetch`, and that person can already read the process's memory. The code cannot be used by anyone who reads it there. pi always sends a PKCE challenge (`pi-mcp/dist/oauth/flow.js:82-83`), and the token exchange needs the verifier, which stays in pi's memory (`flow.js:148`). The code is used once, by this same GET. There is no attacker and no harm, so it is not a security problem. The scenario's "log" means the app's own output and logs, which the real-app scenario checks.
- Finding 2 (rule 4, a provider's error text could echo the code): no provider that does this is named, so the trigger is not shown. The text reaches only two places. The paired phone sent that code itself, so it learns nothing new. The Mac card already showed the same error path on `jk`: `errorText` and `lastLine` with `redactUrlsInText` are unchanged by this PR (`git show origin/jk:apps/desktop/electron/mcp/mcp-status-owner.ts`, lines 484-510). The code is also useless without the PKCE verifier (see finding 1). It is closest to rule 4, but no reachable leak to someone who lacks the code is shown, and the lines involved did not change.
