## Context

The stage pill of a lead thread comes from `splitStageTitle(title).stage` in `apps/desktop/contracts/stage-title.ts`. The desktop sidebar draws it with `StageBadge` in `apps/desktop/src/features/threads/sidebar.tsx` (around line 2293). The phone projection sends it lowercased as `stage` in `apps/desktop/electron/remote/phone-projection.ts` (around line 285-295). The iOS app already draws `merged` as the purple pill (`apps/ios/Pi/Views/ThreadRowView.swift`, tone `.merged`).

Every `SessionRecord` already carries `pullRequests?: readonly PullRequestRecord[]` (`apps/desktop/contracts/desktop-state.ts`). It is the list of its folder's pull requests, filled in `buildWorkspaceRecords` in `apps/desktop/electron/application/app-store-utils.ts`. `undefined` means unknown. The list holds only pull requests whose head is the task branch, plus the ones the task created with `gh pr create` (spec `task-pull-requests`). Each one has a state: `open`, `draft`, `merged` or `closed`.

## Goals / Non-Goals

Goals:
- The sidebar badge and the phone `stage` show "Merged" when the task's pull request is merged, even if the title still says an earlier stage.
- One shared function, so the sidebar and the phone cannot drift.

Non-Goals:
- No change to titles, lifecycle stages, or pull request lookups.
- No change to other users of the title stage: the archive confirm in the sidebar, `threadIndicator` in `contracts/thread-groups.ts`, the task summary and the backlog view.
- No change to the stuck "Phone CI waiting mark" task.
- No iOS change.

## Decisions

### Decision 1: `shownStage` in `contracts/stage-title.ts`

Add this export to `apps/desktop/contracts/stage-title.ts`:

```ts
import type { PullRequestRecord } from "./pull-requests";

export function shownStage(
  stage: ThreadStage | undefined,
  pullRequests: readonly PullRequestRecord[] | undefined,
): ThreadStage | undefined {
  if (!stage || isFinishedStage(stage)) return stage;
  return pullRequests?.some((pullRequest) => pullRequest.state === "merged") ? "Merged" : stage;
}
```

It takes the already parsed stage, so callers parse the title once. It does not touch `splitStageTitle`.

### Decision 2: "the task's pull request" means any pull request in the list

The pill is "Merged" when at least one pull request in the session's list is `merged`. Reason: the list holds only pull requests of the task's own branch and the ones the task created. A merge of any of them means the task's work landed. The other rules are worse. "The latest pull request" has no clear order across repositories, since the list is sorted by repository and then number. It would also hide a merge when a follow-up pull request is opened after it. "All merged" would show the wrong pill when an early attempt was closed and a later one merged.

### Decision 3: only threads with a title stage get the pill

Workers in the same worktree share the folder's list but have no stage in their title. `shownStage(undefined, ...)` returns `undefined`, so they get no pill, as today.

### Decision 4: wiring

- Sidebar: in `sidebar.tsx`, compute `const stage = shownStage(stageTitle.stage, thread.session.pullRequests);` next to `stageTitle`, and render `{stage ? <StageBadge stage={stage} /> : null}` in place of the current badge line. Leave every other use of `stageTitle.stage` unchanged.
- Phone: in `phone-projection.ts`, compute `const stage = shownStage(split.stage, entry.session.pullRequests);` and send `...(stage ? { stage: stage.toLowerCase() } : {})`.

### Decision 5: the Electron test

Add the test `a merged pull request shows the merged badge` to `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`:
- Make two worktrees with `makeLifecycleTaskWorktree("landed")` and `makeLifecycleTaskWorktree("kept")` from `tests/helpers/stop-work-rig.ts`. Their branches are `pi/landed` and `pi/kept`.
- Seed one session in each with `seedNamedTextSessionFixture`: "[Merge] Land the fix" in the first, "[Merge] Keep the fix" in the second.
- Write a fake `gh` script to a temp `bin` folder, as in `tests/core/task-pull-requests.spec.ts`. For `"pr list --head pi/landed"*` it prints `[{"number":7,"url":"https://github.com/acme/widgets/pull/7","state":"MERGED","isDraft":false}]`. For `"pr list --head pi/kept"*` it prints the same shape with number 8 and state `OPEN`. Anything else exits 1.
- Launch with `launchDesktop` and `initialWorkspaces: [landed, kept]`, `envOverrides: { PATH: "<bin>:<PATH>", PI_APP_TEST_EXACT_PATH: "1" }`. Wait for both workspaces, call `showAllThreads`, then assert the scenario with `expect(...).toHaveText` (it polls until the lookup lands).

## Spikes and checked assumptions

- The pull request list reaches every session of a tracked folder in the renderer. Checked: `tests/core/task-pull-requests.spec.ts` reads `pullRequests` from the lead and the worker sessions in the window.
- Seeded catalog sessions make a folder looked up. Checked: `app-store.ts` (around line 4466) calls `setUnits` with `hasUnarchivedThread` from the session catalog, not from live runs.
- `gh pr list --head <branch> --state all --limit 100 --json number,url,state,isDraft` is the command run, and `MERGED` maps to `merged`, `OPEN` with `isDraft` false to `open`. Checked in `electron/pull-requests/pull-request-owner.ts` (lines 255-280 and `parsePullRequestItem`).
- The phone already draws `merged` purple. Checked: `ThreadRowView.swift` line 288 maps `.merged` to `Theme.Palette.merged`.
- `SessionRecord.pullRequests` is on `entry.session` in both the sidebar (`ThreadListEntry.session: SessionRecord`) and the projection. Checked in `contracts/thread-groups.ts` line 34.

## Risks / Trade-offs

- A lead that merged one pull request and still has an open follow-up pull request shows "Merged". This is accepted: the task's work has landed.
- The pill waits for the next pull request refresh (launch, run end, created URL, or every 10 minutes). This is the existing refresh rule.

## Review bar

The checks prove:
- the derivation rules of `shownStage` for every stage class and every pull request list case (unit);
- the real Electron sidebar draws the Merged badge for a merged pull request and keeps the Merge badge for an open one, with the data coming from `gh` through the real app;
- the phone projection sends `merged` for a merged pull request and `merge` for an open one.

They leave out, as accepted risk:
- the iOS rendering of the pill (the existing tone mapping is not re-tested);
- the badge colors and contrast (existing scenarios cover the `merged` badge styling);
- refresh timing.
