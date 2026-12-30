# Tasks

Run `pnpm install --frozen-lockfile` once first. Commit and push after each group. The first commit also holds this change folder.

## 1. Backlog settings (design decisions 1 and 2)

- [x] 1.1 Write `scripts/project-backlog.test.mjs` with one test, "backlog reads and writes use only the checked-out branch and run no pre-commit hook". Give it a timeout of 120 seconds. Use only Node's own modules. In a temporary folder, build the repository of the scenario: `git init -b jk`, a copy of this repository's `backlog/config.yml`, TASK-1 on `jk`, TASK-2 on the branch `other`, `jk` checked out, and `core.hooksPath` set to a folder inside `.git` with an executable `pre-commit` that creates a marker file. Turn off `commit.gpgsign` in it. Start `npx -y backlog.md@<version> mcp start` there with `BACKLOG_CWD` set to the folder. Read the version from `apps/desktop/bundled-tools/package.json`. Send JSON lines: `initialize`, `notifications/initialized`, then `task_view` of TASK-2, `task_edit` of TASK-1 with `notesAppend`, and `task_create`. Wait for each answer before the next call. Assert what the scenario says; the two commit subjects are `Update task TASK-1` and `Create task TASK-2`. Close the server's stdin when the test ends, also when it fails. Run the test and see it fail because TASK-2 is found.
- [x] 1.2 In `backlog/config.yml`, set `check_active_branches: false` and `bypass_git_hooks: true`. Change nothing else in the file. The test passes.

## 2. CI filter (design decision 3)

- [x] 2.1 In `scripts/fork-ci.test.mjs`, in the first test, change the expected `push` trigger to `{ branches: ["jk"], "paths-ignore": ["backlog/**"] }`. The expected `pull_request` trigger stays `{ branches: ["jk"] }`. Run the test and see it fail.
- [x] 2.2 In `.github/workflows/fork-ci.yml`, add `paths-ignore` with the one entry `"backlog/**"` under `push`. Do not change `pull_request`. The test passes, and so does `node --test scripts/workflow-action-policy.test.mjs`.

## Scenario checks

### project-backlog

#### The project's backlog uses only the checked-out branch and runs no checks

- Reads and writes ignore other branches and skip the hook: `node plugins/lifecycle/bin/check.mjs scripts/project-backlog.test.mjs "backlog reads and writes use only the checked-out branch and run no pre-commit hook"`

### fork-ci

#### The fork runs its basic checks on every change to jk

- The workflow has the triggers, the jobs and the pinned OpenSpec version: `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "the fork CI workflow runs its checks on pull requests into jk and pushes to jk"`
- Broken Rust fails the command of the Rust job: `node plugins/lifecycle/bin/check.mjs scripts/check-rust.test.mjs "check:rust passes on the repository workspace and fails on a format, clippy or test failure"`

## Workflow follow-up

- After the merge, the lead pulls `jk` into the primary checkout. No restart is needed (design, "Rollout").
- The lead then times a real view, edit and create, and checks that the next push to `jk` with only backlog changes started no Fork CI run.
