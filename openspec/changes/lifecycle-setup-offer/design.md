# Design

## Context

`locate()` in `plugins/lifecycle/extensions/lifecycle.ts` makes the lifecycle active only for a linked worktree whose checkout has `openspec/config.yaml`. Otherwise it adds only the backlog prompt, plus the passive prompt in a primary checkout of an OpenSpec project. pi-gui creates every new thread's worktree from the primary checkout's `HEAD` (`apps/desktop/electron/workspace/app-store-worktree.ts`, `startPoint: "HEAD"`), so a commit in the primary checkout reaches every later thread. The backlog setup (`src/backlog.ts`, `backlog_init`) is the precedent: confirm, run the tool's own init, and commit only its folder with `git commit -- <paths>`.

Spike (2026-12-06, `openspec` 2.3.0): `openspec init --tools none .` in an empty git repository creates exactly `openspec/config.yaml`, `openspec/specs/.gitkeep` and `openspec/changes/archive/.gitkeep`, and nothing else.

## Goals / Non-Goals

**Goals:**

- The setup is a plugin decision made before the agent runs, not something the agent may forget.
- The plugin stays repository-agnostic and still works as a standalone pi package.

**Non-Goals:**

- Why the lifecycle does not engage in some threads of projects that do have OpenSpec (TASK-146).
- Where OpenSpec lives for repositories the user does not own (TASK-30).
- A sidebar badge for threads without the lifecycle. The status line is the marker here. A badge would need a new title tag that competes with auto-titling, so it is left for a follow-up if the status line is not enough.
- Pushing the setup commit. Like the backlog setup, it stays local to the primary checkout.

## Decisions

**The offer is awaited in `before_agent_start`.** Pi counts as busy while `before_agent_start` runs, and messages sent meanwhile go into the starting run, so awaiting the card holds the agent back until the user decides. Alternatives: a prompt asking the agent to call a tool (the agent can skip it, which is the failure we are fixing), or a non-awaited card as with the archive offer (the agent would already be changing code without the lifecycle while the card is open). The SDK gives `before_agent_start` no abort signal (the run's controller is created only after the handlers finish) and fires no event on Stop, so the plugin cannot see Stop itself. Instead, pi-gui closes the card: `cancelCurrentRun` in `pi-sdk-driver` resolves the session's pending dialog requests as cancelled and tells the renderer to dismiss them before it awaits `session.abort()`, as its `onAbort` path already does for signalled dialogs. The card then returns no answer, which counts as neither setup nor decline, and the SDK aborts the run at `agent_start` because the abort was requested. A side effect is that Stop closes any card still open in that session. Rejected: a pi-gui event the plugin listens for (ties the plugin to pi-gui), and a pi-mono change that exposes the signal earlier (the repository keeps the driver thin over pi and does not patch it).

**On acceptance the role assignment runs again in the same run.** The `input` handler assigns the lead role only when the place is active, and it has already run by then. Its role logic moves into one function that both `input` and the post-setup path call with the prompt text. After a successful setup and fast-forward, `place` is located again, so the same `before_agent_start` call builds the lifecycle prompt.

**The accepting worktree is fast-forwarded only when untouched.** "Untouched" means `git status --porcelain` is empty and the worktree `HEAD` is an ancestor of the new primary `HEAD`. Then `git merge --ff-only <sha>` runs. Anything else is left alone, and the thread is told the next thread gets the lifecycle. No merge commits and no rebases.

**The decline is stored in the repository's local git config** as `lifecycle.setup = declined` in the primary checkout. Linked worktrees share that config, so it is per project. It survives restarts, adds no file to the working tree, and needs no pi-gui state, so the standalone package keeps working. A successful setup removes the key. Alternatives: a file under `.git/` (same effect, more code) or pi-gui app storage (ties the plugin to the app).

**The setup lives in `src/setup.ts` and takes an `Exec`,** like `setUpBacklog`. It runs in this order, and every step is skipped when it is already done:

1. Preflight: `git status --porcelain --untracked-files=all -- openspec ':(glob)**/AGENTS.md' ':(glob)**/CLAUDE.md'` must be empty, or the setup stops and names the files. When `openspec/config.yaml` is missing, `openspec --version` must succeed, or the setup stops with install instructions (`npm install -g @fission-ai/openspec`).
2. `openspec init --tools none --no-animation .`. Skill files are not installed, because the plugin ships the OpenSpec skills itself. If `openspec/` did not exist before and init fails, it is removed again.
3. Instruction files: the root `AGENTS.md` section, then the `CLAUDE.md` symlinks (see below).
4. `git add -- <changed paths>`, then `git commit -m "chore: set up OpenSpec and agent instructions" -- <changed paths>`. A pathspec commit commits only those paths and leaves other staged entries staged. The result lists the committed paths, and reports any failure with the command's output. As with the backlog, a failed commit leaves the files in place for the user to commit.

**The section is delimited by `<!-- lifecycle:start -->` and `<!-- lifecycle:end -->`**, so a later version of the text can replace it in place and a second run sees it is current. Text:

```markdown
<!-- lifecycle:start -->

## OpenSpec

- Behaviour changes start as an OpenSpec change in `openspec/changes/` and are built only after the change is approved. This holds for every agent and tool, inside or outside the task lifecycle.
- The living specs are in `openspec/specs/`. Read the spec for an area before changing it, and keep its scenarios and their checks in step with the code.

<!-- lifecycle:end -->
```

A new root `AGENTS.md` starts with `# Agent instructions` followed by the section.

**`CLAUDE.md` folders come from `git ls-files`** (paths whose basename is `AGENTS.md` or `CLAUDE.md`) plus the root. Untracked instruction files are already caught by the preflight. A paragraph is a block between blank lines, compared after trimming. Appending the blocks `AGENTS.md` lacks is lossless and needs no judgement. The cost is that boilerplate such as a `# CLAUDE.md` heading can end up in `AGENTS.md`, which the user can tidy by hand. The symlink is created under a temporary name and renamed over `CLAUDE.md`, so the file is never missing. If the symlink cannot be created (for example on Windows without symlink rights), the step is reported and `CLAUDE.md` stays as it was. Its content is already in `AGENTS.md`, so nothing is lost.

**The marker is the plugin's status line.** On `session_start` and in `before_agent_start`, a task-worktree thread of a git project without OpenSpec sets the shared dock status (`DOCK_STATUS_KEY`) to "Lifecycle off: no OpenSpec in this project". That line already carries the stage, so this needs no renderer change.

**Tests use real git and a stand-in for `openspec`.** CI does not install the OpenSpec CLI. The setup and offer tests run real `git` in temporary repositories through an `Exec` that passes `git` through and answers `openspec` by writing the three files the spike found, or by failing on demand. The desktop test covers the marker and the card, which need no `openspec` command.

## Risks / Trade-offs

- [A repository with `core.symlinks=false` (common on Windows) checks the symlink out as a text file] -> Out of scope here. The symlink is what the user asked for, and the setup reports it when the link cannot be created.
- [Two threads accept at the same time] -> The second run's preflight or skip logic finds the work done and reports that there was nothing to do.
- [The primary checkout is in the middle of a merge, so the pathspec commit fails] -> The failure is reported with git's output and the files are left for the user, as with the backlog setup.
- [The card blocks a run until answered] -> Only the first run of an untouched thread in a project that has never answered, and in pi-gui Stop closes it. In the pi TUI, Escape closes it.
