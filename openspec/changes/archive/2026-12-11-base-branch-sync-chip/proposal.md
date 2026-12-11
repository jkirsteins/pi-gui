## Why

The user wants to see at a glance whether the selected project's base branch matches origin. Today `jk` is ahead of `origin/jk`, while `main` matches `origin/main`. A check of `main` would wrongly say "up to date". The base branch is the branch pull requests target, so it must be the one compared. Source: backlog task TASK-333.

TASK-333 asked to reuse the epic workflow's existing base-branch fetch, not to write a second one. The chip needs that fetch to be bounded and never prompt. The fetch is shared, so the timeout and the no-prompt setting apply to the epic workflow too, and a scenario proves that a hung remote fails the subtask there instead of hanging it.

A second reason: this task's close-out check runs the core sidebar quick-answers tests. One of them fails on plain `jk` because of a real bug. When a question card replaces another, the sidebar keeps the old quick-answer buttons, so a press could answer a card that is gone. The user asked to fix that bug here, not in a separate task.

## What Changes

- A new experimental switch in Settings > Experimental features: "Show base branch sync status". It is off by default.
- While the switch is on, the topbar shows a chip next to `project / branch` for the selected project. The chip compares the project's base branch with its upstream. It shows a check mark when they match, and up and down arrows with counts when not.
- The base branch is the lifecycle plugin's base: `base` in `openspec/lifecycle.json`, or else the branch checked out in the primary checkout. The counts use the local branch `refs/heads/<base>`, so a tag with the same name changes nothing. A read without a fetch only reads local refs.
- Clicking the chip opens a popover. Opening it fetches the base branch from origin. The popover has a Refresh button that fetches again. No second fetch starts while one runs. The popover stays inside the window, also at the minimum window width.
- The popover explains the state in one plain sentence: up to date, behind, ahead, or diverged. It always shows the last fetch time.
- The fetch updates only `refs/remotes/origin/<base>`: no tags and no other configured refs. It never prompts: no terminal prompt and no askpass program. It stops after a timeout.
- A failed fetch shows git's message in the popover. Nothing else changes.
- The chip is hidden when the project is not a git repository, has no base branch, or the base branch has no upstream.
- The existing fetch of the base branch in epic workflows moves to a shared module and gets a timeout and the isolated git environment. A hung remote now fails the subtask with a message instead of blocking the lead start forever.

- Included bug fix, requested by the user in this task (see the second reason under Why): the sidebar quick answer kept the old card after a card replaced it, so a press could answer a card that is gone. `sameEntry` in `apps/desktop/src/features/threads/thread-groups.ts` now also compares `quickAnswer`. This makes the failing core test "a press on a quick answer does not answer the card that replaces it" pass.

Out of scope: pull, push, merge, rebase, conflict handling, status for other projects in the sidebar, and automatic or periodic fetch.

## Capabilities

### New Capabilities

- `base-branch-sync`: the topbar chip and popover that show how the selected project's base branch compares to its upstream, behind an experimental switch, and the bounded base fetch that the chip and epic workflows share.

### Modified Capabilities

- `sidebar-quick-answers`: a new requirement that a replaced card replaces the sidebar quick answer (bug fix).

Otherwise none. Epic workflows still fetch the base branch with the same refspec before they start a lead, now also with no tags and no configured refmap. The new timeout is covered by a scenario in `base-branch-sync`.

## Impact

- New `apps/desktop/electron/platform/files/base-branch-sync.ts`: base lookup, fetch, and counts in the main process.
- `apps/desktop/electron/workflows/app-store-workflows.ts`: uses the shared `fetchBase` and `readProjectBase`; `createWorkflowOwner` takes an optional fetch timeout.
- `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/preload.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`, `apps/desktop/electron/main.ts`: one new IPC call, `getBaseSync`.
- New renderer files under `apps/desktop/src/app/`: the chip, its preference and its wording. `apps/desktop/src/app/topbar.tsx` renders the chip.
- Settings: `settings-experimental-section.tsx`, `settings-sections.tsx` (search words), `i18n/messages/en.ts` and `zh-CN.ts`.
- `apps/desktop/src/ui/icons.tsx`: an `ArrowDownIcon`.
- `apps/desktop/src/features/threads/thread-groups.ts`: one line in `sameEntry`.
