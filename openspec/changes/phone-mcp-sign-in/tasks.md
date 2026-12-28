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
- [ ] 2.2 In `apps/desktop/tests/core/quiet-notifications.spec.ts`, write "a signed-out or failed MCP server that nobody waits for sends nothing". See it fail. Make `applyHostUiRequest` return whether the MCP card took the notice, and do not emit the event then.
- [ ] 2.3 Run both scenario commands, every scenario of the two modified `desktop-notifications` requirements, and `epic-workflow.spec.ts -g "a lead thread shows no card and no waiting mark"`.

## 3. Phone sign-in on the Mac (design decision 4)

- [ ] 3.1 Write `apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts` with its three scenarios. Use `fakeHost` as in `mcp-status-owner.spec.ts`, and `startOAuthMcpServer` and `createStubBrowser` for the bundled one. See them fail.
- [ ] 3.2 Add `phone-sign-in.ts` (`phoneSignInLink`, the redirect check, the `PATH` folder), `onPhone` and `finishSignIn` in `mcp-status-owner.ts`, `env` for `runMcp` in `main.ts`, and `openBrowser` in `bundled-mcp.ts`.
- [ ] 3.3 Run the three scenario commands, the whole `mcp-status-owner.spec.ts` and `pnpm --dir apps/desktop run test:core:mcp-sign-in`.

## 4. Protocol version 17 (design decision 5)

- [ ] 4.1 Write `crates/pi-remote-protocol/tests/mcp_waits.rs` with its two tests. See them fail.
- [ ] 4.2 Add the types, `RedirectUrl` with its own `Debug`, the version and the constant. Update the README. Update the version asserts in `tests/{versions,decisions,message_ids,subthread_cards}.rs` and the texts and ranges in `crates/pi-remote-core/tests/screen.rs`. Regenerate `generated/` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [ ] 4.3 In `docs/remote-threat-model.md`, under "Stolen phone", add the mitigation "The redirect of an MCP sign-in is not in the debug text of a message" with its test, and the residual risk that a paired phone can sign the Mac in to an MCP account of its choice. Say there that the Mac delivers a redirect only to the running sign-in's own loopback address, and that desktop unit tests check it.
- [ ] 4.4 Run the three scenario commands of `specs/remote-protocol/spec.md` and `cargo test -p pi-remote-protocol`.

## 5. Desktop side of the phone (design decision 5)

- [ ] 5.1 Write "a phone from version 17 gets the MCP waits, and an older phone does not" in `phone-view.spec.ts` and "each MCP action reaches the waiting server, and a closed wait refuses" in `phone-commands.spec.ts`. See them fail.
- [ ] 5.2 Add the projection with its version gate, the change, the case in `request-validation.ts`, the command and the host function `mcpWait` in `main.ts`. Never log the action's content.
- [ ] 5.3 Write `apps/desktop/tests/core/phone-mcp-sign-in.spec.ts` with "a sign-in on the phone continues the waiting run". Take the MCP set-up from `mcp-use-hold.spec.ts` and the phone set-up from `phone-cards.spec.ts`. Run the three scenario commands and `mcp-use-hold.spec.ts`.

## 6. Phone core (design decision 6)

- [ ] 6.1 Write `crates/pi-remote-core/tests/mcp_waits.rs` with its four tests. See them fail.
- [ ] 6.2 Add `mcp_waits` to the mirror, the card view, the events, the `SignInPage` effect and the rules of decision 6 in a new `mcp_waits.rs`. Regenerate the Swift shell types.
- [ ] 6.3 Run the four scenario commands, `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift` and `cargo test -p pi-remote-core`.

## 7. iOS app (design decisions 7 and 8)

- [ ] 7.1 Write `apps/ios/PiUITests/SignInPageTests.swift` with its two tests. The test serves the page with an `NWListener`. The system asks before the page opens: tap "Continue" in `com.apple.springboard`. See them fail.
- [ ] 7.2 Add `RedirectListener.swift`, `SignInPage.swift` and the debug seam in `RootView.swift`, and handle the effect in `CoreShell.perform`.
- [ ] 7.3 In `apps/desktop/tests/production/ios-app.spec.ts`, write "the simulator app continues a helper's run without an MCP server". See it fail. Add `McpCardBar.swift` and show it in `ThreadScreen.swift`.
- [ ] 7.4 Run the three scenario commands and `node apps/ios/scripts/ios.mjs lint`.

## 8. Close

- [ ] 8.1 Run every `Verified by` command of this change, `pnpm --dir apps/desktop run typecheck` and the repository's lint. Review the diff for unused code and for any place that could log a redirect URL.
- [ ] 8.2 Say in the pull request that the sign-in page was tested only in a simulator, and that one sign-in on a real iPhone must be done by hand before release.
