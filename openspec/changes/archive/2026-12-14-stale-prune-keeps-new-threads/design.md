## Context

`refreshStateNow` in `apps/desktop/electron/application/app-store.ts` reads the workspace and session lists from the catalog. With `refreshWorktrees` it then awaits `syncAndListWorktrees`, which is slow at startup (171 worktrees on the user's machine). After that it calls `pruneStaleSessionSubscriptions(sessionsSnapshot.sessions)`. The prune treats every session missing from that list as gone. `SessionStateMap.prune` then unsubscribes it and calls `deleteSession`, which clears every per-session map and calls `pendingAutoTitle.cancel()`. `pruneOrphanedUiState` and `pruneOrphanedAttachmentFiles` use the same key set.

`initialize()` does not wait for the background startup refresh (`startStartupSync`). So the user can start a thread while it runs. `startThread` creates the session, seeds it with `seedSession`, calls `setPendingAutoTitle`, and then awaits its own `refreshState`. That refresh is queued behind the startup refresh. When the startup refresh resumes, its old list lacks the new session, so the prune deletes the pending auto-title and aborts it. `generateAndApplyAutoTitle` then finds no pending entry, logs a warning and keeps "New thread".

## Goals / Non-Goals

**Goals:**

- A prune never drops per-session state of a session the app created after the prune's session list was read.
- A thread started during a slow refresh gets its generated title.

**Non-Goals:**

- Retrying a title lost for other reasons (model errors, empty results).
- Renaming threads that already kept "New thread".
- Making the startup worktree scan faster.
- Moving title generation out of main.

## Decisions

### Count catalog reads and record the read count when a session is created

`DesktopAppStore` gets two private fields: `catalogReadCount = 0` and `sessionCreatedAtRead = new Map<string, number>()`.

- `refreshStateNow` runs `const catalogRead = ++this.catalogReadCount;` right before it reads the workspace and session lists. It passes `catalogRead` to `pruneStaleSessionSubscriptions`.
- Each `seedSession` callback records `sessionCreatedAtRead.set(key, this.catalogReadCount)`. `seedSession` is the one place where every newly created session (new thread, worktree thread, fork, scheduled task, orchestration child) enters the store.
- `pruneStaleSessionSubscriptions(sessions, catalogRead)` builds the active key set from `sessions`. Then, for each entry in `sessionCreatedAtRead`: if its value is `>= catalogRead`, the session was created after this read started, so its key is added to the active set. Otherwise the read already saw the session, so the entry is deleted. This keeps the map small.

Because the change is to the active key set itself, every prune step is covered at once: `SessionStateMap.prune`, the schema info cache, `pruneOrphanedUiState` (drafts, pins, workbench templates) and `pruneOrphanedAttachmentFiles` (attachment files on disk).

Alternatives considered:

- Read the session list again right before the prune. This narrows the window but does not close it, because a session can still be created between that read and the prune.
- Change `SessionStateMap.prune` to skip new keys. This leaves the UI-state and attachment-file prunes with the same race.

### Test hooks

- New store option `holdStartupRefresh?: () => Promise<void>` on `DesktopAppStoreOptions`. `refreshStateNow` awaits it right after it reads the lists, only when `options.startupSelection` is set. Only the background startup refresh passes `startupSelection`.
- `main.ts` passes the option only when `appTestMode` is set and `process.env.PI_APP_TEST_HOLD_STARTUP_REFRESH === "1"`. The test cannot set a hook before launch, so an environment variable is used.
- New test hooks in `__PI_APP_TEST_HOOKS`: `startupRefreshHeld()`, `releaseStartupRefresh()` and `pendingAutoTitleCount()`. The last calls a new store method `pendingAutoTitleCountForTest()`, which returns `sessionState.pendingAutoTitleBySession.size`. The test uses it to wait until the new thread's pending auto-title exists, so no fixed sleep is needed.

## Spikes

Spike folder: `/tmp/stale-prune-spike`, an APFS clone of this worktree with `pnpm install --offline`.

1. Race proof. I added a temporary hold in `refreshStateNow` after the list read, active only when `options.startupSelection` is set and `SPIKE_HOLD_STARTUP_REFRESH` is set. The spike e2e launches the app, waits until the hold is reached, turns on deferred title mode, starts a local thread with a prompt without awaiting it, waits 3 s, releases the hold, resolves the deferred title with "Stale prune title", and expects the header to show it.
   - Result on the current code: FAIL. The header stays "New thread" for the full 10 s timeout. The title request was still made, because the deferred test override ignores the abort signal. The result was dropped because the pending auto-title had been deleted. This confirms the lead's hypothesis.
2. Fix proof. I applied the read-count design above in the clone and reran the same spike e2e. Result: PASS (14.4 s).
3. Regression check. With the fix in the clone, `apps/desktop/tests/core/new-thread-auto-title.spec.ts` passed 7 of 7.
4. Window IPC actions are serialized (`SerializedActionQueue`). So a refresh started through an IPC call such as `syncCurrentWorkspace` would block `startThread` and hide the race. The test must hold the startup refresh, which is not an IPC call.

## Review bar

The scenario check proves, in the real Electron app with a deterministic hold: a thread started while the startup refresh is held keeps its pending auto-title through that refresh's prune, and the generated title reaches the header and the sidebar.

It leaves out:

- Other refreshes that hold a stale list (for example a worktree-thread refresh). They use the same code path, so the startup case stands for them.
- Per-session state other than the pending auto-title (drafts, attachment files, subscriptions). The fix protects them through the same active key set, but no test checks each one.
- The real title model and its abort handling. The test uses the deferred title override.

## Risks / Trade-offs

- A session created and then removed again during one refresh is kept by that refresh's prune. The next refresh reads a newer list and prunes it. That is harmless.
