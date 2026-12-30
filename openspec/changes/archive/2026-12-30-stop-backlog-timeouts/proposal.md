# Proposal

## Why

There are two problems with backlog updates.

- **Calls are slow and fail.** Calls to this project's backlog tool often take longer than the 60-second limit and fail. The failed call usually still saves the task, so a retry makes a duplicate. Most of the time goes into reading every other branch of the repository.
- **Checks run on updates that change no code.** A backlog write runs the commit hook. A push to `jk` that changes only backlog files starts a full CI run of five jobs. One example is the push of `a439dacc5` "Create task TASK-473.36" on 2026-12-30. These checks have nothing to find in a task file. The user wants none of them on backlog updates.

The CI filter solves only the second problem. It does not make backlog calls faster.

## What Changes

- The backlog tool reads and writes only the main checkout on `jk`. It no longer reads other branches.
- A backlog write runs no commit hook. It is still committed to `jk` automatically.
- A push to `jk` that changes only backlog files starts no CI run. CI still runs on every pull request into `jk`, and on every other push to `jk`.

What the user loses, and accepted:

- A task or a status that exists only on an unmerged branch no longer shows. Today that is one task, TASK-148.
- In rare cases, a new task can get the same number as a task that exists only on a branch with no worktree.

## Capabilities

### New Capabilities

- `project-backlog`: how the backlog of this repository reads and saves tasks.

### Modified Capabilities

- `fork-ci`: a push to `jk` that changes only backlog files starts no run.

## Impact

- `backlog/config.yml`: two settings
- `.github/workflows/fork-ci.yml`: one path filter on the push trigger
- `scripts/fork-ci.test.mjs`: the expected triggers
- `scripts/project-backlog.test.mjs`: new test
- No product code changes.
