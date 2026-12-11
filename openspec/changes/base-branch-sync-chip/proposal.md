## Why

The user wants to see at a glance whether the selected project's base branch matches origin. Today `jk` is ahead of `origin/jk`, while `main` matches `origin/main`. A check of `main` would wrongly say "up to date". The base branch is the branch pull requests target, so it must be the one compared. Source: backlog task TASK-333.

## What Changes

- A new experimental switch in Settings > Experimental features: "Show base branch sync status". It is off by default.
- While the switch is on, the topbar shows a chip next to `project / branch` for the selected project. The chip compares the project's base branch with its upstream. It shows a check mark when they match, and up and down arrows with counts when not.
- The base branch is the lifecycle plugin's base: `base` in `openspec/lifecycle.json`, or else the branch checked out in the primary checkout.
- Clicking the chip opens a popover. Opening it fetches the base branch from origin. The popover has a Refresh button that fetches again.
- The popover explains the state in one plain sentence: up to date, behind, ahead, or diverged. It always shows the last fetch time.
- A failed fetch shows git's message in the popover. Nothing else changes.
- The chip is hidden when the project is not a git repository, has no base branch, or the base branch has no upstream.
- The existing fetch of the base branch in epic workflows moves to a shared module and gets a timeout and the isolated git environment. A hung remote now fails the subtask with a message instead of blocking the lead start forever.

- Included bug fix, requested by the user: the sidebar quick answer kept the old card after a card replaced it, so a press could target a card that is gone. `sameEntry` in `apps/desktop/src/features/threads/thread-groups.ts` now also compares `quickAnswer`. This makes the failing core test "a press on a quick answer does not answer the card that replaces it" pass.

Out of scope: pull, push, merge, rebase, conflict handling, status for other projects in the sidebar, and automatic or periodic fetch.

## Capabilities

### New Capabilities

- `base-branch-sync`: the topbar chip and popover that show how the selected project's base branch compares to its upstream, behind an experimental switch, and the bounded base fetch that the chip and epic workflows share.

### Modified Capabilities

- `sidebar-quick-answers`: a new requirement that a replaced card replaces the sidebar quick answer (bug fix).

Otherwise none. Epic workflows still fetch the base branch with the same refspec before they start a lead. The new timeout is covered by a scenario in `base-branch-sync`.

## Impact

- New `apps/desktop/electron/platform/files/base-branch-sync.ts`: base lookup, fetch, and counts in the main process.
- `apps/desktop/electron/workflows/app-store-workflows.ts`: uses the shared `fetchBase` and `readProjectBase`; `createWorkflowOwner` takes an optional fetch timeout.
- `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/preload.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`, `apps/desktop/electron/main.ts`: one new IPC call, `getBaseSync`.
- New renderer files under `apps/desktop/src/app/`: the chip, its preference and its wording. `apps/desktop/src/app/topbar.tsx` renders the chip.
- Settings: `settings-experimental-section.tsx`, `settings-sections.tsx` (search words), `i18n/messages/en.ts` and `zh-CN.ts`.
- `apps/desktop/src/ui/icons.tsx`: an `ArrowDownIcon`.
- `apps/desktop/src/features/threads/thread-groups.ts`: one line in `sameEntry`.
