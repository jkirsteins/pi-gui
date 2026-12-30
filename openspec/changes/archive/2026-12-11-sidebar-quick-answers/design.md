## Context

The lifecycle plugin asks two yes/no questions that the thread row already explains: the merge card in `offerMerge` (`plugins/lifecycle/extensions/lifecycle.ts`) and the archive card (same file, the `agent_settled` handler that uses `ARCHIVE_QUESTION`). Both are `ctx.ui.select` calls with two options. The driver turns a select into a `HostUiRequest` of kind `select` (`packages/pi-sdk-driver/src/session-supervisor.ts`, `createExtensionUiContext`). Main stores the request object as it is in `pendingDialogs` (`apps/desktop/electron/application/app-store.ts`, `applyHostUiRequest`). `SessionExtensionDialogRecord` is a type alias of `HostUiRequest`, so a new field on the request reaches the renderer with no IPC or main change. (Archiving needed one main change; see Decision 8.)

Questions survive leaving the thread: `splitDialogsOnLeave` keeps confirm and select dialogs. So a card stays pending while its thread is not open, which is the case this change serves.

The renderer already answers cards from outside their thread: `workflow-board.tsx` calls `respondToHostUiRequest(lead.workspaceId, lead.sessionId, ...)` for design approvals. Main's `respondToHostUiRequest` removes the pending dialog at once and forwards the answer to the driver.

## Goals / Non-Goals

Goals: answer the merge card and the archive card from the sidebar row in one click; the sender decides which cards qualify; one answer path; off by default.

Non-goals: see the proposal's out-of-scope list.

## Spike: does an extra select option reach the driver?

The design rests on pi passing unknown fields of the `ctx.ui.select` options through to the host UI context.

- Reading pi 1.8.0 (`node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/runner.js`): `ctx.ui` is `runner.uiContext`, built by `wrapUIPromptContext`. Its `select` is `(title, options, opts) => this.withUIPrompt("select", title, () => ui.select(title, options, opts))`. The `opts` object is passed by reference.
- Runtime spike in `/tmp/spike-sidebar-flag/spike.mjs`: it builds a `PiSdkDriver` from the primary checkout's built `dist` with a builtin extension whose `/ask` command calls `ctx.ui.select("PR #1 is ready. Merge it?", ["Merge", "Not yet"], { signal, sidebar: true })`. It wraps `SessionSupervisor.prototype.createExtensionUiContext` to record the `opts` that the supervisor's `select` receives. Run with `env -u PI_GUI_PROCESS_ROLE node spike.mjs`.
- Result: `supervisor saw opts keys: [ 'signal', 'sidebar' ] sidebar = true same signal: true`, then `select resolved: Merge`. The extra field arrives unchanged.
- Precedent: confirm cards already use this path for `tabs` (`confirm-tabs.ts`, "which pi passes through untouched"), with the lifecycle plugin typing the options as `ExtensionUIDialogOptions & { tabs: unknown }`.

Conclusion: the opt-in mark works without forking pi. No allowlist of card titles is needed.

## Decisions

### Decision 1: the mark is `quickAnswer: true` on the select options and on the request

- `packages/session-driver/src/types.ts`: add `readonly quickAnswer?: boolean;` to the `select` member of `HostUiRequest`, with a one-line comment: the sender marked the card safe to answer from the thread's sidebar row.
- `packages/pi-sdk-driver/src/session-supervisor.ts`, in `createExtensionUiContext`, the `select` request builder: add `...((opts as { readonly quickAnswer?: unknown } | undefined)?.quickAnswer === true ? { quickAnswer: true } : {})`. Only the literal `true` counts. The field is never set to `false`.
- `plugins/lifecycle/extensions/lifecycle.ts`: in `offerMerge`, pass `{ signal: card.signal, quickAnswer: true }`. In the archive card call, pass `{ quickAnswer: true }` as the third argument. Type each options object as `ExtensionUIDialogOptions & { quickAnswer: true }`, as the design approval card does for `tabs`.

Alternative rejected: recognizing cards by title in the renderer. The user ruled it out, and the spike shows the mark works.

### Decision 2: one pure function picks the quick answer

In `apps/desktop/contracts/question-dialogs.ts` add:

```ts
export type QuickAnswerDialog = Extract<SessionExtensionDialogRecord, { kind: "select" }>;
export function quickAnswerDialog(dialogs: Dialogs): QuickAnswerDialog | undefined;
```

It returns `dialogs[0]` when `dialogs` has length 1, `dialogs[0].kind === "select"`, `dialogs[0].quickAnswer === true` and `dialogs[0].options.length === 2`. Otherwise it returns `undefined`. Counting all pending dialogs, not only questions, keeps the rule "exactly one pending dialog".

### Decision 3: the sidebar model carries the dialog

In `apps/desktop/src/features/threads/thread-groups.ts`:

- Add `readonly quickAnswer?: QuickAnswerDialog;` to `ThreadListEntry`, with a one-line comment.
- In `buildThreadSidebarModel`, next to `awaiting`, compute `const quickAnswer = quickAnswerDialog(state.sessionExtensionUiBySession[key]?.pendingDialogs)` and spread `...(quickAnswer ? { quickAnswer } : {})`.

The model is computed whatever the switch says. The row decides whether to draw it.

### Decision 4: the row draws the area as a sibling under the row

In `apps/desktop/src/features/threads/sidebar.tsx`:

- New component `QuickAnswer({ thread, dialog })` in the same file. It renders:

  ```tsx
  <div className="session-row__quick-answer" role="group" aria-label={heading}>
    <span className="session-row__quick-answer-question" title={dialog.title}>{heading}</span>
    <span className="session-row__quick-answer-options">
      {dialog.options.map((option) => (
        <button type="button" className="button button--secondary session-row__quick-answer-option" ...>{option}</button>
      ))}
    </span>
  </div>
  ```

  `heading` is `splitQuestionTitle(dialog.title).heading`. Each button's `onClick` calls `event.stopPropagation()`, then `void tree.props.updateSnapshot(tree.props.setSnapshot, () => tree.props.api.respondToHostUiRequest(thread.workspaceId, thread.session.id, { requestId: dialog.requestId, value: option })).catch((error: unknown) => console.error("[renderer] quick answer failed", error))`. This is the IPC call and main method the in-thread card uses, keyed by the row's thread instead of the selected one. It does not focus the composer and does not select the thread.

- `ThreadSessionRow` gets a new optional prop `hideQuickAnswer?: boolean`. It renders `<QuickAnswer>` right after the row's `</div>` (before the rename form) when all hold: `useQuickAnswers()` is true, `thread.quickAnswer` is set, `!overlay`, `!archived`, `!hideQuickAnswer`, and not (`tree?.props.activeView === "threads" && active`).
- The area is a sibling of the row `div`, not a child. So the row's `onClick` (open the thread) never sees a button click, and the row's grid layout does not change.
- `HistoryThreadRow` gets `hideQuickAnswer?: boolean` and passes it to `ThreadSessionRow`. `WorkspaceFolderContent` passes `hideQuickAnswer={collapsed}` where it renders `HistoryThreadRow` for its history list. `ThreadSessionRow` passes its own `hideQuickAnswer` to the nested `HistoryThreadRow` of its children. In a collapsed folder the only rows still listed are rows with action feedback; this keeps the area off them too.
- The "open thread" test uses `activeView === "threads"`, because the sidebar's `active` flag alone ignores the current screen. On the New thread screen the last selected row may still be `active`, and its quick answer must show.

### Decision 5: layout

The default sidebar is 236 px wide. The question and two buttons do not fit on one line. So the area has two lines: the question on the first line, one line, cut with an ellipsis, full title in the `title` tooltip; the buttons on the second line, left aligned, side by side. Add to `apps/desktop/src/styles/sidebar.css`:

- `.session-row__quick-answer`: `display: flex; flex-direction: column; gap: 4px; padding: 0 8px 6px calc(var(--thread-row-inset) + var(--thread-disclosure-width));` so it lines up with the row's title.
- `.session-row__quick-answer-question`: `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); font-size: 12px;`.
- `.session-row__quick-answer-options`: `display: flex; flex-wrap: wrap; gap: 6px;`.
- `.session-row__quick-answer-option`: compact size: `padding: 2px 8px; font-size: 12px; min-height: 24px;` (`.button` sets `min-height: 36px`).

### Decision 6: the switch

- New file `apps/desktop/src/features/threads/quick-answers-preference.ts`, a copy of `folder-activity-preference.ts` with: storage key `pi-gui:sidebar-quick-answers`, change event `pi-gui:sidebar-quick-answers-change`, exports `QUICK_ANSWERS_STORAGE_KEY`, `readQuickAnswers`, `writeQuickAnswers`, `useQuickAnswers`. Off unless the stored value is `"on"`.
- `apps/desktop/src/features/settings/settings-experimental-section.tsx`: a third `SettingsRow` with a `SettingsSwitch`, after the folder activity row.
- i18n keys in `apps/desktop/src/i18n/messages/en.ts`:
  - `settings.experimental.quickAnswers.title`: "Quick answers in the sidebar"
  - `settings.experimental.quickAnswers.description`: "Simple two-choice questions, like Merge it? and Archive this thread?, show under their thread in the sidebar. Answer them there without opening the thread."
  - `settings.experimental.quickAnswers.label`: "Answer simple questions from the sidebar"
- The same three keys in `apps/desktop/src/i18n/messages/zh-CN.ts`, with the English strings translated into Simplified Chinese in the style of the neighbouring `settings.experimental.folderActivity.*` keys.
- `apps/desktop/src/features/settings/settings-sections.tsx`: add `"quick"` and `"answers"` to the Experimental section's `keywords`.

### Decision 7: tests

- Unit: add the test "only a lone marked two-option select is a quick answer" to `apps/desktop/tests/unit/question-dialogs.spec.ts`.
- End to end: new file `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with the four tests named in the spec. Copy `providerSource` from `apps/desktop/tests/core/merge-card.spec.ts`. Write one launcher `launchLead(stage: "monitor" | "done", options: { quickAnswers: boolean })` built from `launchMonitorTask` (merge-card.spec.ts) and `launchFinishedTask` (archive-finished-task.spec.ts): the same git repo, OpenSpec config, task worktree, `.pi/task/state.json`, fake `gh` reporting a ready PR #21 on `PATH`, scripted provider and agent settings. It waits for the in-thread card of the stage's question, then reads `lead` from `getDesktopState`. When `quickAnswers` is true, it turns the switch on the way `enableFolderActivity` does in `collapsed-folder-activity.spec.ts`: `localStorage.setItem("pi-gui:sidebar-quick-answers", "on")` then `dispatchEvent(new Event("pi-gui:sidebar-quick-answers-change"))`.
- Locators: the area is `window.locator(".sidebar").getByRole("group", { name: QUESTION })`; the row is `window.locator(`.session-row[data-session-id="${lead.sessionId}"]`)`. Leave the thread with `openNewThread(window)`. For the collapsed folder test, call `chooseThreadGrouping(window, "workspace")` first and click the folder's `.workspace-row__select`. The New thread screen check is `expect((await getDesktopState(window)).activeView).toBe("new-thread")`. Pending dialogs are counted as `pendingQuestionCount` does in merge-card.spec.ts.
- The Settings test opens Settings with `desktopShortcut(",")`, searches as `collapsed-folder-activity.spec.ts` does, and closes Settings with Escape.

### Decision 8: archiving from the New thread screen keeps that screen (added during build)

The Context section said no main process change was needed. That was wrong for the archive card. `archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts` picks the next screen in two ways. A lead with workers goes through `selectionAfterArchivingFamily`, which already shows the New thread screen. A lead with no workers goes through `selectionAfterArchiving`, which always returns `activeView: "threads"`. On the New thread screen the lead is often still the selected session, so a sidebar archive moved the window to another thread. Scenario 3 caught this.

Fix, as built:

- `WorkspaceStateView` in `app-store-workspace.ts` gets `readonly activeView?: DesktopAppState["activeView"]`.
- `workspaceState()` in `apps/desktop/electron/application/app-store.ts` fills it from `this.state.activeView`.
- `archiveSession` reads the state before archiving. If `activeView` was `"new-thread"`, it passes the chosen selection to `refreshState` with `activeView: "new-thread"`. Otherwise it passes the selection unchanged.

This applies to every archive started while the New thread screen is shown, including the sidebar's Archive button, not only quick answers. Archiving from the Threads screen behaves as before. The existing core tests `archive.spec.ts`, `thread-hierarchy-archive.spec.ts` and `thread-archive-stops-work.spec.ts` still pass.

### Decision 9: what the tests can assert after an answer (added during build)

- Merge: after the approved turn settles, the lifecycle plugin offers a new merge card, because the fake `gh` still reports a ready PR. So scenario 2 checks that the answered request id is no longer pending, not that the thread has no card or no pending dialog.
- Switch: closing Settings returns to the Threads screen with the lead open, where the quick answer is hidden by design. So scenario 5 opens the New thread screen before it expects the group.

## Risks / Trade-offs

- An answer from the sidebar has no undo, like the in-thread card. The lead re-checks the PR before merging, so a wrong Merge click is caught there.
- A row grows by two lines when a card arrives, which moves the rows below it. This is the agreed trade for answering in place. It never happens on hover.
- Main removes the pending dialog before the driver call finishes. If the driver call fails, the card is gone and the plugin's promise does not resolve. This is the same behaviour as the in-thread card today.
