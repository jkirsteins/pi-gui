# Design

## Context

See proposal.md for the problem. `prePush` in `scripts/git-hooks.mjs` lists the files of every pushed commit that the remote branches do not have. A merge commit counts with its diff to the first parent. So a merge of `jk` lists every file that came from `jk`, and one Rust file there starts the full Rust check.

`.github/workflows/fork-ci.yml` has four jobs. None of them runs the Rust lints or tests. The action policy (`scripts/workflow-action-policy.mjs`) allows seven actions. `actions/cache` is not one of them. It also requires Node 22 in every `actions/setup-node` step.

## Goals / Non-Goals

**Goals:**

- A push takes seconds, also after a merge of `jk`.
- CI finds every Rust failure that the hook found before, and it does not take longer than today.

**Non-Goals:**

- The pre-commit hook, the merge queue, the existing CI jobs and a faster `pnpm check`.
- Which commits and files pre-push looks at. TASK-407 and TASK-516 cover known gaps there.

## Decisions

### 1. Remove both full checks from pre-push, with no rule for merges

`prePush` keeps its file list, Prettier and the ratchet as they are. The code that starts the Rust and iOS checks goes away. The constants `swiftConfigs` and `cargoFiles` go with it, because nothing else uses them. Pre-commit still uses `isSwift`, `isRust`, `clippyFlags` and `ensureSwiftTools`.

The user rejected the alternative: skip the slow checks only for files that git merged by itself (`--remerge-diff`). It needs a fragile special rule, and normal Rust pushes stay slow.

### 2. One new job, `rust check`

```yaml
rust-check:
  name: rust check
  runs-on: ubuntu-latest
  timeout-minutes: 30
  steps:
    - uses: actions/checkout@v7
    - uses: pnpm/action-setup@v6
    - uses: actions/setup-node@v7
      with:
        node-version: 22
        cache: pnpm
    # A Rust test loads the relay's test files, which import npm packages.
    - run: pnpm install --frozen-lockfile
    - run: pnpm check:rust
      env:
        # With debug info, target/ grows to 22 GB, more than a runner's disk is sure to hold.
        CARGO_PROFILE_DEV_DEBUG: 0
```

- **No Rust setup step.** The runner image has rustup. rustup installs the toolchain that `rust-toolchain.toml` pins at the first `cargo` call. The `pnpm check` job already works this way.
- **No system packages.** The build needs a C compiler, `pkg-config` and `libssl-dev`. The list of the Ubuntu 26.04 image, which `ubuntu-latest` uses today, has all three.
- **`pnpm install` is needed.** The test `the_threat_model_links_every_mitigation_to_an_existing_test` loads `apps/relay/test/*.test.mjs`. Without the install it fails with "Cannot find package '@peculiar/x509'".
- **No debug info.** GitHub promises 14 GB of disk for this runner. The setting only removes debug symbols. Line numbers of a panic message stay.
- **No cargo cache.** The policy does not allow `actions/cache`, and the cold job takes half the time of `pnpm check`.

### 3. The ruleset check compares with the workflow on `jk`

Today the ruleset test compares with a fixed list of names. The ruleset changes only after the merge, so a fixed list of five names fails before the merge, and a list of four fails after it. The new test reads the job names from the workflow on `jk` and expects the ruleset to require exactly those. It passes before the merge, with four. After the merge it fails until the lead adds `rust check`.

### 4. After the merge: the lead makes `rust check` required

This is a step for the lead, not a build task. The user approved it. It must not happen before the merge. Other open pull requests do not have the job until they take in `jk`, and a required check that never runs blocks them.

The exact check name is `rust check`. The ruleset is `jk required checks`, id 30231821:

```sh
gh api repos/jkirsteins/pi-gui/rulesets/30231821 \
  | jq '{name,target,enforcement,conditions,bypass_actors,rules} | (.rules[] | select(.type=="required_status_checks").parameters.required_status_checks) += [{context:"rust check",integration_id:15368}]' \
  | gh api -X PUT repos/jkirsteins/pi-gui/rulesets/30231821 --input -
node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "jk requires every job of its fork CI workflow on an up-to-date branch"
```

After this step, an open pull request without the job cannot merge until it takes in `jk`. The strict policy already requires that.

## Spike results

All spikes ran in the scratch folder, on commit 04a03a584.

**The hook, on macOS**

| Spike                                                                                     | Result                                                 |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| The new test of scenario 1, with today's hook                                             | Fails: the iOS stub ran                                |
| The same test, with the trimmed hook                                                      | Passes                                                 |
| The existing Prettier and ratchet test, with the trimmed hook                             | Passes                                                 |
| A real clone, real Prettier and ratchet: push a merge with 170 Rust and Swift files in it | Passes in 30 s on a heavily loaded Mac, no full check  |
| The same clone: push a new `apps/desktop/src` file that has no ratchet entry              | Blocked: "the client-core ratchet failed"              |
| The same clone: push a badly formatted file                                               | Blocked: "Prettier (pnpm format:check) failed"         |

**The Rust check, on Linux**

The spike used an `ubuntu:26.04` container on arm64 with 4 CPUs, 12 GB of memory, Node 22 and a clean clone.

| Run                                              | Result                                                                                       | `target/` |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- | --------- |
| Without `pnpm install`, with debug info          | Format and clippy pass. The threat model test fails, because npm packages are missing         | 22 GB     |
| With `pnpm install`, `CARGO_PROFILE_DEV_DEBUG=0` | Exit 0: format, clippy and all tests pass. No tracked file changed                           | 6.8 GB    |

**The workflow**

The updated workflow test and the action policy test pass on the final job. The workflow test fails when the job has another command. The ruleset test passes against GitHub today.

**The job on GitHub's runner**

The final job ran on a throwaway draft pull request into `jk` (#302), with one extra step that prints the disk use. All five jobs passed: https://github.com/jkirsteins/pi-gui/actions/runs/52463875315. The pull request is closed without a merge, and its branch is deleted.

| Measured on `ubuntu-latest` (Ubuntu 26.04, x64) | Result                                   |
| ----------------------------------------------- | ---------------------------------------- |
| `rust check`, the whole job, no cargo cache     | Passed in 5 min 27 s                     |
| Its step `pnpm check:rust`                      | 4 min 44 s                               |
| `pnpm check` in the same run                    | Passed in 11 min 21 s                    |
| Disk after the Rust check                       | `target/` 7.2 GB, 75 GB free of 145 GB   |

So the job does not make CI longer. This is one run. In five other recent runs, `pnpm check` took 8.3 to 11.9 min. The runner had more disk than the 14 GB that GitHub promises, so 22 GB would have fit in this run. The job still turns debug info off, so that it does not depend on that extra disk.

## Review bar

The scenario checks prove:

- Which checks the hook starts, for a normal push and for a merge of the base branch. They use stubs for the checks.
- That a failing Prettier or ratchet blocks the push.
- The triggers, runners and commands of the workflow file.
- That the command of the Rust job passes on the repository, and fails on bad format, a clippy finding and a failing test.
- That the five jobs passed on this pull request.
- That the ruleset requires every job of the workflow on `jk`.

They leave out, as accepted risks:

- How long a push or a CI job takes.
- File names that git quotes, and renames, in the pre-push file list. The replaced test covered them through the iOS stub. The code that lists the files does not change.
- That GitHub refuses a merge when `rust check` fails. The check reads only the ruleset settings.
- That `rust check` is required. The lead does this after the merge, and the ruleset check proves it only then.
- Findings that only macOS code shows. The Rust job runs on Linux, so code for Apple targets is not checked there.

## Risks / Trade-offs

- **Apple-only Rust code.** The hook ran on macOS. The job runs on Linux, where `pi-remote-core` uses another regex engine for code highlighting (`regex-fancy`, not `regex-onig`). A failure only with the Apple engine shows up only in a local `pnpm check:rust`. A macOS runner would cover it, but the fork's macOS runners often did not start (see the archived change `add-fork-basic-ci`).
- **Later feedback.** A Rust failure shows up minutes after the push. Pre-commit still runs clippy on the crates of the changed files.
- **A slow or flaky Rust test now blocks a merge.** One test took 71 s in the loaded container. A rerun of the job is the way out.
