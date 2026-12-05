## Context

`plugins/lifecycle/src/spec.ts` exports `parseChange(dir)`, which reads every `spec.md` under `<dir>/specs/` and returns requirements with their scenarios, each with `name`, `file`, `line` and an optional `verifiedBy`. `src/gates.ts` (`buildToPr`) already runs these commands for one change with `bash -lc`, caching results per command. `bin/check.mjs` is a plain Node script with no build step.

Verified before design (spike outside the worktree, Node v26.4.0):

- A `.mjs` file can `import { parseChange } from "../src/spec.ts"` directly; Node strips the types. No build step is needed.
- `parseChange("<repo>/openspec")` reads the main specs: it found all 40 scenarios under `openspec/specs`, all with a check, 40 distinct commands. Main specs use a `## Requirements` section, which the parser treats like an ADDED section (only REMOVED and RENAMED are skipped).
- One `check.mjs` command takes about 0.4 s, so running all 40 sequentially takes well under a minute.

## Goals / Non-Goals

**Goals:**

- One command, no arguments, run from the repository root.
- Reuse `parseChange` unchanged.

**Non-Goals:**

- Wiring the command into `.github/workflows/ci.yml` (tracked as a backlog follow-up).
- Running checks in parallel, filtering by capability, or checking changes under `openspec/changes`.
- Changing the build gate to use this command.

## Decisions

- **Root is the working directory.** The script uses `process.cwd()` as the repository root, reads `parseChange(join(root, "openspec"))`, and runs every command with `cwd: root`. Every existing check uses paths relative to the repository root, and the tests can point the script at a fixture repository by spawning it with that `cwd`. Alternative: derive the root from the script's own path; rejected because tests could then not use fixture repositories.
- **Shell and caching match the build gate.** Each distinct command runs once through `bash -lc` with `spawnSync`, sequentially, in file order (the parser sorts files). Results are kept in a `Map` keyed by the command string, so shared commands run once and every sharing scenario reuses the result. Sequential keeps output deterministic and avoids checks competing for resources.
- **Output.** Standard output gets exactly one line per scenario:
  - `pass: <scenario name> (<file>:<line>)`
  - `fail: <scenario name> (<file>:<line>) - \`<command>\` exited <code>`
  - `fail: <scenario name> (<file>:<line>) - no "Verified by" check`
    `<file>` is relative to `openspec/`, for example `specs/build-gate/spec.md`. The output of a failing command (its stdout and stderr) is written to standard error, once per failing command, headed by the command, so standard output stays one line per scenario.
- **Exit code.** 1 if any scenario failed or lacks a check, 0 otherwise.
- **NODE_TEST_CONTEXT is removed from the child environment**, as `check.mjs` does, so a check that runs `node --test` behaves the same when `check-specs.mjs` is itself started from inside a test.
- **Tests build fixture repositories** in a temp folder with `openspec/specs/<capability>/spec.md` written by the test, using shell commands such as `true`, `false`, `echo x >> runs.txt` and `test -f marker` as checks. They never run the script on the real repository, because once this change is archived its own scenarios live in `openspec/specs`, and a test that ran the real specs would run itself.

## Risks / Trade-offs

- [Run from the wrong folder, the script finds no scenarios and exits 0] -> The command is documented as run from the repository root, matching every existing check. Whether zero scenarios should fail is recorded as a backlog follow-up rather than added beyond the agreed behaviour.
- [A slow check slows the whole run] -> Accepted; all current checks are fast unit-test runs.
