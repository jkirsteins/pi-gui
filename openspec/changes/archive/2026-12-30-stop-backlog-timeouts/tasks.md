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

## Review fix round 1

Both findings have one cause. The test starts `git` and the Backlog.md server with the `GIT_*` variables of the shell that runs it. One edit fixes both. No scenario, check command or setting changes.

- [x] R1.1 Fixes both BLOCKING findings on `scripts/project-backlog.test.mjs`: rule 1 (with `GIT_DIR` set, the test writes to another repository) and rule 3 (inherited Git settings hide a reverted setting). In that file, add this block between the imports and the line `const root = ...`, with one empty line before and after it:

  ```js
  // Inherited Git variables could point the test at a real repository or change what it proves.
  for (const name of Object.keys(process.env)) {
    if (name.startsWith("GIT_")) delete process.env[name];
  }
  ```

  Change nothing else in the file. All child processes of the test get their environment from `process.env`, so this covers `git`, the server and the hook. Add no new test: the existing test, "backlog reads and writes use only the checked-out branch and run no pre-commit hook", proves the fix when it runs with the reviewer's variables.
- [x] R1.2 Prove the fix in scratch copies, never in this worktree. Run `bash "/Users/janis.kirsteins/Library/Application Support/pi/scratch/pi-gui/the-backlog-tool-k-21f6aa/review-fix-1/run.sh"` after you copy the fixed `scripts/project-backlog.test.mjs` over `after/scripts/project-backlog.test.mjs` in that folder. The script runs the scenario check in the copies `before` (the test at 31e8308f6) and `after`. For `after`, expect these results:

  | Run | Before the fix | After the fix |
  |---|---|---|
  | `GIT_DIR` and `GIT_WORK_TREE` point at another repository | exit 1, that repository is changed | exit 0, that repository is unchanged (user `Victim`, one commit, `sentinel` untracked) |
  | `bypass_git_hooks: false`, and `core.hooksPath` set through `GIT_CONFIG_*` | exit 0 | exit 1 |
  | `check_active_branches: true`, and Git dates in 2000 | exit 0 | exit 1 |
  | The real settings, with and without these variables | exit 0 | exit 0 |

- [x] R1.3 Run the scenario check of `project-backlog` in this worktree with no extra variables. It passes. Commit the fix together with this section, and push.

No finding was refuted.
