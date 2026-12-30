# Design

## Context

Every backlog call goes through one shared Backlog.md 1.57.4 server. The server works in the primary checkout, which is on `jk`. With today's settings it reads every local branch of the last 30 days. The first call starts 2195 git processes.

## Decisions

1. **Turn off the branch check.** In `backlog/config.yml`, set `check_active_branches: false`. This is the main fix.
2. **Turn off commit hooks for backlog writes.** In the same file, set `bypass_git_hooks: true`. `auto_commit` stays `true` and `remote_operations` stays `false`. The pre-commit hook handles only Swift and Rust files, so a backlog write loses no check.
3. **Filter only the push trigger.** In `.github/workflows/fork-ci.yml`, add `paths-ignore: ["backlog/**"]` under `push`. The `pull_request` trigger gets no filter. Its five jobs are required checks, so a skipped run would leave a pull request waiting forever.

## Evidence

### Time per call

Measured on a full clone, 6 runs per setting, medians.

| | Branch check on | Branch check off |
|---|---|---|
| First call | 33.1 s | 1.2 s |
| `task_edit` | 24.3 s | 3.0 s |
| `task_create` | 5.5 s | 6.9 s (no gain) |
| Git processes on the first call | 2195 | 1 |
| Peak memory | 2116 MB | 292 MB |
| Runs in which the server crashed | 2 of 6 | 0 of 6 |

The pre-commit hook costs about 0.4 s per write.

### The settings do what we need

Spike: the bundled 1.57.4 server in a small repository, with TASK-2 only on another branch, a marker in each hook and a log of all git calls.

| | Today's settings | New settings |
|---|---|---|
| View TASK-2 | found | not found |
| New task ID | TASK-3 | TASK-2 |
| Git calls that list or read branches | yes | none |
| `pre-commit` and `commit-msg` hooks | run | do not run |
| Write is committed, nothing left over | yes | yes |

`prepare-commit-msg` and `post-commit` hooks still run with the new settings. This repository installs only `pre-commit` and `pre-push`, so no hook runs on a backlog write.

### A running server picks up the change

Spike: a server started with today's settings, then `git merge` of a branch with the new settings into its checkout. The very next view did not find TASK-2, and the next edit ran no hook. No restart is needed.

### GitHub's rule for `paths-ignore`

Source: GitHub docs, "Workflow syntax for GitHub Actions", `on.<push|pull_request|pull_request_target>.<paths|paths-ignore>`. We pushed no test commits to `jk`.

- The run is skipped only when all changed files match. A push that mixes backlog files and other files runs.
- When `branches` and `paths-ignore` are both set, both must allow the run.
- For a push to an existing branch, GitHub compares the old tip with the new tip. So a merge commit counts as all files it brings into `jk`. A merged pull request with code runs. A merge that brings in only backlog files does not.
- A push with more than 1,000 commits always runs. A push whose diff is too large can be skipped when the non-backlog files are not in the part of the diff that GitHub reads. A push of that size to `jk` is not expected.

### Nothing needs a run on every `jk` push

We searched the scripts, workflows, app and lifecycle plugin. Merge checks and the merge queue read the checks of pull requests (`plugins/lifecycle/src/merge-ready.ts`). No code reads the runs of a `jk` push, and no workflow starts after another one.

### The check works without a build

Spike: a draft of the test starts the server with `npx -y backlog.md@<version>`, with the version from `apps/desktop/bundled-tools/package.json`. The `openspec validate` job gets its tool the same way. The bundled tools folder is not installed in a fresh worktree or in CI, so the test does not use it. The run took 5 s.

| Settings in the test repository | Result |
|---|---|
| Both new settings | passes |
| Only the branch check off | fails: the hook ran |
| Only the hooks off | fails: TASK-2 is found |
| Today's settings | fails: TASK-2 is found |
| Both new settings, `auto_commit: false` | fails: no commits |

The test uses the MCP server and not the CLI. The CLI's `task view` does not read other branches even with today's settings, so it would prove nothing about reads.

## Rollout

After the merge, pull `jk` into the primary checkout (`git -C /Users/janis.kirsteins/Projects/pi-gui pull --no-rebase`). The settings work from the next backlog call. No restart of the app or the server is needed. The CI filter works from the first push that contains it.

## Risks

- A task or status only on an unmerged branch is not shown, and a new ID can equal one on a branch with no worktree. The user accepted both.
- `task_create` does not get faster, because it also reads the task folders of all worktrees. Heavy machine load can still slow calls down.

## Review bar

The scenario checks prove:

- The bundled Backlog.md version, with this repository's settings, ignores other branches, commits each write and skips the pre-commit hook.
- The workflow file has the exact triggers and path filter.

They leave out, as an accepted risk:

- Speed. No check measures time, because the result depends on machine load. The lead times real calls after the merge.
- GitHub's own handling of the filter. We rely on its documentation. The lead looks at the first backlog-only push after the merge.
- The other hook types, because this repository does not install them.
- The new test does not run in CI, like `scripts/fork-ci.test.mjs`. It downloads the tool, so it stays out of `pnpm check`.
