## Why

The lifecycle plugin keeps each task's local files (state, worker record, check ledger, review log, plan, approved copies) in a folder inside pi's project `.pi/` folder. pi owns that folder for its own config. So the lifecycle's files look like pi's, and nothing says that pi-gui's bundled lifecycle plugin wrote them.

The plugin keeps its folder out of git through the repository's `info/exclude`. The review log still got committed, and it stays committed:

1. The first commit used `git add -f`, for PR #24 and PR #31. Nothing stopped an agent from forcing git.
2. After that, no `-f` was needed. Ignore rules apply only to untracked files, so once the file was tracked, ordinary commits picked it up. In the review-log commits 4a576290, 6e8ab46b, 067da8bf, 26d69d6c and 656618de on `jk`, the parent commit already tracked the file.
3. Every branch that merges `jk` starts with the file tracked. The reviewer edits it, and the pr and monitor gates refuse a dirty worktree, so implementers commit it. An earlier fix (4f6945aa) untracked the file, but an older branch brought it back.

Untracking the file breaks the cycle. After that, an ignored file can only be added with `git add -f`. The user wants no forced git from agents without their say, in every pi-gui thread, not only in lifecycle tasks. So pi-gui asks the user before an agent's forced `git add` or forced push runs, and refuses when no one can be asked.

`jk` also tracks files added by accident: `f1` (the numbers 1 to 60, from #162), two unused debug captures in `video/public/captures/`, two unreferenced screenshots in `docs/pr-63/`, and three old plans under `plans/`, which `.gitignore` has listed since fc8383d5.

Backlog: TASK-161 (source). TASK-304 and TASK-272 are covered here, and the lead closes them as duplicates at merge.

## What Changes

- The lifecycle keeps its per-task files in one folder it owns, outside pi's `.pi/` folder. It keeps that folder out of git without touching the project's `.gitignore`.
- A task started under the old location keeps its state: its files move on first read.
- pi-gui asks the user before an agent's forced `git add` or forced `git push` runs, in every thread. "Allow once" runs that one command, "Refuse" blocks it, and with no user to ask it is refused.
- This repository stops tracking the review log and the old plans, and deletes the accidental files.

## Capabilities

### New Capabilities

- `git-force-guard`: agents need the user's approval to force git, in every pi-gui thread.

### Modified Capabilities

- `task-state`: the task folder is the lifecycle's own folder, outside pi's `.pi/` folder. A task in the old location is moved.
- `repo-checks`: the repository tracks no task files or accidental files.
- `backlog-task-close`, `backlog-task-link`, `build-gate`, `design-gate`, `edit-guard`, `epic-workflow`, `plan-gates`, `review-gate`, `role-instructions`, `task-kind`, `task-pull-requests`, `task-workers`: their prose no longer names a lifecycle path or task file. It uses neutral terms such as "the task state" and "the lifecycle's task folder". Their behaviour, scenarios and checks are unchanged.

## Impact

- The lifecycle plugin code, its prompts, and the desktop app's detection of task worktrees. The folder path lives in one code helper.
- A new pi-gui built-in extension for the git guard. It shares the push guard's shell parser.
- About 25 test files that write task files, and the test that lists pi-gui's built-ins.
- Each `git push --force-with-lease` that the user's global `ship-it` skill runs now waits for the user's answer on a card.
- A branch that still tracks the old review log loses it when it merges `jk`. If the branch changed the file, keep the deletion.
