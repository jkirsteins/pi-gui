## Context

The design gate (`designToBuild` in `plugins/lifecycle/src/gates.ts`) checks that every scenario has a "Verified by" command. It does not ask what the command costs. The approval card text comes from `designSummary` in `plugins/lifecycle/src/ask.ts`. The project config `openspec/lifecycle.json` holds only `base` today, read by `baseFromLifecycle` in `plugins/lifecycle/src/state.ts`.

## Decisions

### Duration format

One line per scenario, under its "Verified by" line:

```
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/x.test.ts "name"`
- **Takes:** about 2 s
```

The parser in `spec.ts` reads it with the pattern `^\s*-\s*\*\*Takes:\*\*\s*about\s+(\d+(?:\.\d+)?)\s*(s|min|h)\s*$` and stores the duration in seconds on the scenario as `takesSeconds`. A Takes line that does not match counts as missing. The "Verified by" line keeps its exact form, so the build, pr and monitor gates read checks as before.

### Expensive marks

- The designer marks a check with `- **Expensive:** <why>`. The parser stores the text as `expensive` on the scenario.
- The project lists texts under `expensiveChecks` in `openspec/lifecycle.json`, for example `{"base": "jk", "expensiveChecks": ["xcodebuild"]}`. A check whose command contains one of the texts is expensive. A plain substring match is enough for a command line, and it needs no regex escaping. Entries that are not non-empty strings are ignored.
- The plugin holds no list of its own. The independent checklist asks the designer to mark the generic kinds: matrix, pixel and full UI suite checks.

### Totals

`check-cost.ts` groups scenarios by "Verified by" command, the same way `runChecks` runs each distinct command once. A group's duration is its largest Takes duration. The total is the sum. The plugin measures nothing. The user rejected measured run times because test times drift.

### Card layout

```
**Expensive checks**              (only when there are some)

- Full UI: about 8 minutes. The project lists checks that contain `run-ui-suite` as expensive.
  `pnpm run-ui-suite`

Confirming also approves these expensive checks. To reject only them, type what should change instead of confirming.

**Checks:** 3 checks, about 8 minutes for one pass, 2 of them expensive.

**What changes** ... (as before)
```

A re-approval card puts "Why it changes" and the changes first, as today, and then this summary. So there the expensive section comes right after the changes. One card stays one card. Rejecting only the expensive checks uses the existing typed reply.

### Amend

`amend_contract` runs `designToBuild` with `{ reviewBar: false }`. It also passes `{ durations: false }`, so tasks approved before this change can amend without adding Takes lines everywhere.

## Spikes

- `openspec validate --strict` accepts a scenario with extra `- **Takes:** about 3 s` and `- **Expensive:** ...` lines. Run in `/tmp/spike431`: "Change 'x' is valid", exit 0.
- Timing of named plugin tests through `bin/check.mjs` in this worktree: `ask.test.ts` 0.5 s, `gates.test.ts` 0.7 s, `gate-agent.test.ts` 0.7 s, `lifecycle-approval.test.ts` 1.8 s. The Takes lines of this change use these numbers.
- `prompts.test.ts` fails to start in this worktree with "Cannot find package 'marked'". Dependencies are not installed yet. `pnpm install` fixes it; it is not a defect.
- `grep -rniE "ios|xcode|simctl|simulator|playwright|pi-gui"` over `plugins/lifecycle/src` shows that existing code names pi-gui as the host app (for example `TASK_FOLDER`). So the "names no project" check covers only the new cost code and the designer prompt, not the whole plugin.

## Review bar

The checks prove logic and text: the Takes rule of the design gate, the totals and the expensive list in the approval summary and card message, reading `expensiveChecks` from `openspec/lifecycle.json`, the new checklist item, the designer prompt lines, and the absence of project names in the new cost code and the designer prompt. They do not prove how the card renders in the app, that a designer's estimates are accurate, or that the independent check model really flags an unmarked expensive check. These are accepted risks.
