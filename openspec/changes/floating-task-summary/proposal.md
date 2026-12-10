# Proposal

## Why

While a task runs, its facts are spread over the transcript, GitHub, the backlog and the browser. The user wants one small, glanceable place that answers "where am I, what has this cost, what has changed, and which pull requests exist" for the thread on screen. This is backlog task TASK-244.1. It also covers the popover part of TASK-269 (its acceptance criterion #2), because pull request data now exists (`task-pull-requests`, shipped in PR #62).

## What Changes

- A new "Task summary" icon button in the topbar of a thread. It opens a small floating card under the button. The card closes on Escape, on a click outside it, on a second click of the button, and when another thread is selected.
- The card shows facts in sections:
  - ENVIRONMENT: Local or Worktree, the project (repository) name, the branch, and the worktree name for a worktree thread.
  - CHAT: the cost of this thread so far (or "Subscription"), and the number of turns (user messages).
  - WORK (lifecycle task threads only): the backlog task ID and the stage, both read from the task lead's title; the number of changed files with added and removed lines, compared with the task's base branch; an "Open Changes" button that opens the Changes tool in the side panel with the same comparison.
  - PULL REQUESTS (lifecycle task threads only): each pull request with its repository, number and state, as a link that opens it in the browser. "Unknown" and "No pull request" look different.
- A worker thread of a task shows the task's stage, backlog task and pull requests, read from its lead.
- A plain thread (not part of a lifecycle task) shows only ENVIRONMENT and CHAT.
- One new narrow request from the window to main returns the task's changed files and line totals against the task's base branch.
- Playwright tests drive the real Electron app and save PNG screenshots of the open card under `.artifacts/task-summary/`. The pull request description shows them.

Out of scope: the sidebar pull request indicator (TASK-269 criteria #1 and #3), the side-panel task tabs (TASK-244.2), an embedded browser or Preview tab, and editing anything from the card.

## Capabilities

### New Capabilities

- `task-summary`: the topbar task summary card: when it shows, which sections and rows it shows for plain threads, task leads and task workers, how it shows pull requests and their unknown state, and how its changed-files count relates to the Changes tool.

### Modified Capabilities

None.

## Impact

- Renderer: `apps/desktop/src/app/App.tsx` renders the button as a child of `<Topbar>`, so `topbar.tsx` does not change. New feature folder `apps/desktop/src/features/task-summary/`. New icon in `apps/desktop/src/ui/icons.tsx`. New stylesheet `apps/desktop/src/styles/task-summary.css`, imported from `apps/desktop/src/styles.css`.
- Renderer refactor, no behaviour change: `App.tsx` is at its lint limit of 1440 lines. The "Open folder" handler moves out of `App.tsx` into `useOpenInEditor` (`apps/desktop/src/features/threads/hooks/use-open-in-editor.ts`), which now returns `openFolder`. `OpenInEditorButton` (`apps/desktop/src/features/threads/open-in-editor-button.tsx`) calls `state.openFolder` and no longer takes an `onOpenFolder` prop.
- Window state: `buildWorkspaceRecords` in `apps/desktop/electron/application/app-store-utils.ts` now sets `branchName` on a primary workspace record too, from the primary entry of the worktree catalog. Before, only worktree records had it, so the card's Branch row was empty for a Local thread. The field is derived on every state build. It is not saved to disk. Existing views that already read `branchName` for a primary workspace now show it: the topbar title tooltip, the topbar label in the threads view with no thread, and the checkout label in the Review options menu.
- Contracts and IPC: a new `getTaskChanges` request in `apps/desktop/contracts/ipc.ts`, `apps/desktop/contracts/review.ts` and `apps/desktop/electron/preload.ts`.
- Main: `apps/desktop/electron/workbench/review-owner.ts` and `apps/desktop/electron/ipc/review-requests.ts`; a new module `apps/desktop/electron/workbench/task-base.ts` that reuses `readBase` from `plugins/lifecycle/src/state.ts`.
- Tests: `apps/desktop/tests/core/task-summary.spec.ts` with a new script `test:core:task-summary`, and `apps/desktop/tests/unit/task-base.spec.ts`.
- No change to what the app saves to disk, to the pull request tracking, or to the lifecycle plugin.
