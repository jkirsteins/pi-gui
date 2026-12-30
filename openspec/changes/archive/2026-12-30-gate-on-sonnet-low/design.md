# Design

## Context

`gateAgent` in `plugins/lifecycle/extensions/lifecycle.ts` makes every gate call. It takes the model and the effort from the `gate` entry of `roles.json`. It passes the effort as `reasoningEffort`. The Claude bridge (`pi-claude-bridge` 0.13.4, `src/index.ts`) reads only `options.reasoning`.

## Decisions

### 1. Change the `gate` entry of the role table

The entry becomes `claude-bridge/claude-sonnet-5-6` at `low`. The design, scope and contract-change checks all use this entry.

The spec change starts from the requirement text on `origin/jk`, not from the older text in this worktree. On `jk` the implementer already runs at low (TASK-423.5), and this change keeps that.

### 2. Replace `reasoningEffort` with `reasoning`

The call sends `reasoning: target.effort` and no longer sends `reasoningEffort`. The gate has one model, on `claude-bridge`, and no fallback. The table ships with the plugin and has no override. So no other provider can get this call, and the old option has no reader.

Alternative: send both options. We rejected it, because one of them would be dead code.

## Spikes

- **Does the effort reach Claude Code?** With today's options, the call to Claude Code had no effort. With `reasoning` added, it had the requested effort. The replay sent low to Sonnet in this way.
- **Does the new check catch the fault?** We ran the new test on a scratch copy of the plugin from `origin/jk`. It fails on today's code. It fails when only the role table is changed, because `reasoning` is undefined. It passes with both edits.
- **Does the test runner work in the worktree?** Yes. The two check commands need no install.

## Review bar

The scenario checks prove two things: the role table's gate entry, and the model and effort that the plugin hands to the model registry. The model registry is a fake.

The checks leave out the following. These are accepted risks:

- The bridge passing the effort on to Claude Code. The spike showed it once.
- The quality of Sonnet's verdicts. The replay measured it once.

## Risks / Trade-offs

- [Sonnet sends back some good designs. It failed 5 of 54 good checks.] -> Going back to Opus is a one-line edit in `roles.json`.
- [Sonnet misses some bad checks. It passed 2 of 27.] -> Accepted. This is inside the 90% bar.
- [The replay did not cover contract-change checks or the newest checklist wording.] -> Accepted limit.
