## Context

PR #256 lets a task lead merge on its own when Merge is on "Lead decides". The monitor settle then saves `mergeApproval: { pr, archive: false, by: "lead" }` and sends a `merge-approved` message. An epic workflow subtask lead (flag `pi-gui-workflow-lead`) merges on the user's standing approval. Its settle saves `mergeApproval: { pr, archive: false }` with no `by`. A merge card answer saves `mergeApproval: { pr, archive }` with no `by`. A user who types "merge" saves nothing. The lead then runs `gh pr merge` and calls `set_stage` to done. Its merged gate (`merged()` in `plugins/lifecycle/src/gates.ts`) reads `gh pr view --json state,number` and sets `mergedNumber`. Then either a Done card shows, or the Done step is approved with no card (a user's merge card approval, a workflow lead's standing approval, or Done on "Lead decides").

The lifecycle plugin owns the notification policy. The desktop `ThreadNotifier` must not contain role or stage names. Every desktop pick also goes to the phone as `{thread, title, body}`, so the Mac and the phone show the same text. The Rust bridge seals title and body for the phone. The relay sends Apple only the generic text.

On the Mac, a new notification of a thread replaces the earlier one (`NotificationManager.showNotification` calls `dismissForSession`). So a merge notice followed by a Done card notice would leave the Mac with only the Done card, while the phone keeps both. The user decided (2026-12-26): "Keep same behavior on both. You can combine these on both platforms." So a merge followed by a Done card is announced by one combined notice.

## Goals / Non-Goals

Goals:
- One announcement per merge the user did not approve, sent when the merge is confirmed, with the same text on the Mac and the phone.
- When a Done card follows, that one announcement is the Done card's notification, carrying the merge line and the Done question.
- The text names the task (thread title), the pull request, the base branch and a short summary.
- Clicking or tapping opens the thread that announced it.

Non-Goals:
- An inbox of past notices (TASK-491).
- A setting to turn merge notices off.
- Detecting a merge outside `set_stage` to done.
- Any change to the relay, the bridge or the iOS app.
- Changing how the Mac replaces a thread's earlier notification.

## Decisions

### 1. Who approved the merge

The plugin decides in `set_stage` to done, from the state read at the start of the call (`current`). Let `approval = current.mergeApproval` and `n = mergedNumber`. The merge is announced when all of these hold:

- `n !== undefined` and `approval?.pr === n`
- `approval.by === "lead"`, or `workflowLead()` is true
- `current.mergeNoticeSent !== n`

Call this `announce`. `workflowLead()` is enough for the workflow case: a workflow subtask lead never shows a merge card, so its only saved approval is the standing one. No `by: "workflow"` value is added. A merge card answer has no `by` and the thread is not a workflow lead. A user who typed "merge" saved no approval. Neither is announced.

### 2. Which form the announcement takes

All of this is in the `if (target === "done")` block after the gates, where the Done card is decided today.

- Branch "Done was approved on the merge card" (`approval.by !== "lead"` and `approval.pr === mergedNumber`): no card follows. When `announce` holds (only a workflow lead gets here with `announce`), emit the merge notice event (Decision 4).
- The Done card branch: after `lead.decide("done", ...)`:
  - When `announce` holds and the decision is the lead's (`"decision" in decided`): no card follows. Emit the merge notice event.
  - When `announce` holds and a card shows: the card's heading is `<merge line> Mark <task> done?` instead of `PR #<n> merged. Mark <task> done?`, and its dialog options get `alwaysNotify: true` next to `decisionType: "done"`. The card body does not change.
  - Otherwise the card is as today.

Both forms come before the stage changes and before the user answers. An approval alone announces nothing, because the settle never announces.

### 3. Once, also after a restart

New optional state field `mergeNoticeSent?: number` in `TaskState` (`plugins/lifecycle/src/state.ts`), read like `autoMergeSent` (a positive integer). When `announce` holds, the plugin writes `{ ...stateOf(place), mergeNoticeSent: n }` at once, before it emits the event or shows the card. Review fix round 1: the check of `mergeNoticeSent` reads the latest state in the same step as the write, right before the event or the card, so two lead sessions of one task cannot both announce. It writes inside a `try`; a failed write does not fail the call. A later `set_stage` call, or a new plugin instance after a restart, sees the field and shows the card as today (`PR #<n> merged. Mark <task> done?`, no marker). The final state write of a successful done call drops the field, which is fine: it also deletes `mergeApproval`, so `announce` cannot hold again.

The "task changed while this call was running" comparison stays as it is. It does not read `mergeNoticeSent`, so this call's own write does not trip it.

### 4. The merge line

New pure function in a new file `plugins/lifecycle/src/merge-notice.ts`:

```ts
export function mergeLine(input: {
  pr: number;
  base: string;
  workflow: boolean;
  summary: string | undefined;
}): string;
```

- It starts `PR #<pr> merged into <base> by the lead's decision.`, or `PR #<pr> merged into <base> on the workflow's standing approval.` when `workflow` is true.
- When `summary` has a non-empty first line (trimmed), append one space and that line. Cut the line to 160 characters: when it is longer, keep 157 characters and add `...`.
- Review fix round 1: `mergeLine` also takes `question?: string` (the Done question) and cuts the summary so the whole body fits 240 characters, the phone's limit. See `tasks.md`, Review fix round 1.

The call passes `base = place.base ?? "the base branch"`, `workflow = workflowLead()` and `summary = next.summary`.

The event is `pi.events.emit(MERGE_NOTICE_EVENT, { sessionId: ctx.sessionManager.getSessionId(), body: mergeLine(...) })`, with `MERGE_NOTICE_EVENT = "pi-gui:merge-notice"` next to `ARCHIVE_PENDING_EVENT` in `lifecycle.ts`. The event carries no title. The desktop uses the thread title, as for every other notification, so the lone notice and the combined card look the same.

### 5. The `alwaysNotify` card marker

- `packages/session-driver/src/types.ts`: add `readonly alwaysNotify?: boolean;` to the `select` variant of `HostUiRequest`, with the comment "The card notifies whatever the user's notification settings are."
- `packages/pi-sdk-driver/src/session-supervisor.ts`, in `select`: copy it like `quickAnswer`: `...((opts as { readonly alwaysNotify?: unknown } | undefined)?.alwaysNotify === true ? { alwaysNotify: true } : {})`.
- `ThreadNotifier.shouldNotify`: skip the `attentionNeeded` check when `event.request.kind === "select" && event.request.alwaysNotify === true`. The viewed check and the mute stay.

The rest of the card notification is as today: title = target thread title, body = the title's first line (`hostUiBody`), and the same push to the phone.

### 6. Plugin to desktop: the bus event

The desktop side follows the `archiveTaskPending` path:

- `orchestration-runtime.ts`: export `mergeNoticeEvent = "pi-gui:merge-notice"`. Add `readonly mergeNotice: (ctx: ExtensionContext, body: string) => void;` to `OrchestrationRuntimeBridge`. Add a listener: take only `ownContext(data)`, and only when `data.body` is a non-empty string; call `bridge.mergeNotice(ctx, body)`.
- `runtime-bridges.ts`: `mergeNotice: (ctx, body) => notifyMain("orchestration.mergeNotice", [callerThreadOf(ctx), body])`, and the host handler `"orchestration.mergeNotice": ([caller, body]) => bridge.mergeNotice(contextOf(caller as CallerThread), body as string)`.
- `main.ts`, in `createStoreBackedOrchestrationRuntimeBridge`: `mergeNotice: (ctx, body) => { void deliverMergeNotice(sessionRefFromExtensionContext(ctx), body).catch(log) }`. `deliverMergeNotice` awaits `store.initialize()`, then `store.getState()`, then calls `threadNotifier?.notifyMerge(target, body, state)`. Keep the notifier in a module variable `threadNotifier` instead of calling `.start()` on a temporary.

### 7. The notifier's lone merge notice

New public method on `ThreadNotifier`:

```ts
notifyMerge(target: SessionRef, body: string, state: DesktopAppState): void
```

It returns at once when `isActivelyViewed(state, target)` or `isMuted(target.sessionId)` is true. Otherwise it sends `{ target, title: titleForSession(state, target), body }` through the same private `send(pick)` that `start()` uses. Move the desktop-and-phone send of `start()` into that method. `notifyMerge` does not read `notificationPreferences`. The text comes from the plugin, so the notifier still names no role or stage.

Clicking the Mac notification already opens its target. The phone already opens the push's thread id. The target is the lead thread, also for a workflow subtask lead, because no card is involved in that case.

## Spikes and assumptions

- Who approved: read `extensions/lifecycle.ts` lines 620-640 (merge card: no `by`), 749-760 (workflow: no `by`), 777-790 (lead: `by: "lead"`). Ran the existing checks; all pass on this branch after merging `origin/jk`:
  - `lead-decisions.test.ts` "on Lead decides for merge a safe pull request is merged without the merge card": state holds `{ pr: 21, archive: false, by: "lead" }`, and the Done card then shows with the title "PR #21 merged. Mark ship it done?".
  - `lifecycle-done-approval.test.ts` "a workflow lead's automatic merge approves Done and its other endings ask for Mark done": state holds `{ pr: 21, archive: false }`, and Done is approved with no card.
  - `lifecycle-done-approval.test.ts` "a merge choice on the merge card approves Done only for its pull request": passes.
- Where a merge is confirmed: `set_stage` sets `mergedNumber` from the done gate (about line 2377), and the Done card or the merge card approval is decided after it (about lines 2575-2620). No other code reads the merged state.
- The Done card's notification text: `hostUiBody` uses `splitQuestionTitle(title).heading`, the first line of the card title (`apps/desktop/contracts/question-dialogs.ts`). The card title is `questionTitle(heading, cardText)`, whose first line is the heading. So the merge line must be in the heading to reach the notification.
- The card marker path: dialog options such as `quickAnswer` and `decisionType` reach `HostUiRequest` only through explicit copies in `session-supervisor.ts` `select` (about line 3186). So `alwaysNotify` needs one copy line and one type field.
- The Mac replace: `NotificationManager.showNotification` calls `dismissForSession(sessionRef)` first. So two notices of one thread leave one on the Mac.
- State fields: `readState` keeps only known fields (`src/state.ts` lines 136-172). So `mergeNoticeSent` needs its own parse line.
- Bus to desktop: the plugin and the orchestration extension share the thread's `pi.events` bus. The existing `pi-gui:archive-task-pending` event takes this path (`archive-task-request.spec.ts`).
- Sealed text: `crates/pi-remote-node/src/bridge.rs` (`BridgeInput::Push`) seals `title` and `body` and sends the relay only `token`, `thread`, `sealed` and `badge`. `apps/relay/src/push.ts` sends Apple `PUSH_BODY = "A thread needs your attention."`. No change needed. The bridge cuts the body to 240 characters for the phone; the merge line plus " Mark <task> done?" fits for usual task names.
- Harnesses: `lifecycle-done-approval.test.ts` `setUp` records every bus event in `emitted`, uses the base `main`, answers the Done card with `answerDone` (default: closed with no answer), and `secondLead()` loads a new plugin instance on the same worktree. `lead-decisions.test.ts` `monitor` has a decision host but does not record bus events; its fake `events.emit` needs to push every event into a list.

## Risks / Trade-offs

- A lead that merges and never calls `set_stage` to done announces nothing. The lead's instructions say to call it after the merge. Accepted.
- The combined card heading is longer than today's, also in the app. Accepted: it is the text the user asked for.
- After the first Done card closes with no answer, later Done cards look as today and notify as today (they follow the "Needs input or approval" setting). The merge was already announced once.

## Review bar

The checks prove:
- the plugin's decision: which merges are announced, in which form (combined Done card or lone event), the exact text, the `alwaysNotify` marker, that the announcement comes at the merge and not at the approval, and that it comes once, also after a new plugin instance loads;
- that the lone event reaches main's bridge for the right thread, through the runtime channel;
- that the lone notice and a marked card each give exactly one desktop notification and one phone push with the same thread, title and body, whatever the settings, and nothing for a viewed thread; and that an unmarked card still follows the setting.

The checks leave out (accepted risks):
- the `main.ts` glue between the bridge and the notifier;
- the one copy line for `alwaysNotify` in `session-supervisor.ts` (the same kind of copy as `quickAnswer`, which has no unit check either);
- the real macOS notification, its click, and its replacement by a later notification;
- the bridge sealing, the relay and the phone, which this change does not touch and whose existing tests stay as they are.
