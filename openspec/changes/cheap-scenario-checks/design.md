## Context

On the base branch, specs carry no check commands. Each change's `tasks.md` maps every scenario to one command in a `## Scenario checks` section (`scenarioChecks` in `plugins/lifecycle/src/spec.ts`). The design gate (`designToBuild` in `plugins/lifecycle/src/gates.ts`) checks that mapping. Nothing asks what a check costs. The approval card text comes from `designSummary` in `plugins/lifecycle/src/ask.ts`, and its tabs from `designTabs`. The project config `openspec/lifecycle.json` holds only `base` today, read by `baseFromLifecycle` in `plugins/lifecycle/src/state.ts`.

## Decisions

### Line format

The cost goes on a line right under the check line, indented two spaces, in brackets:

```
- A complete change passes: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "name"`
  (about 1 s)
- Full UI: `pnpm run-ui-suite`
  (about 8 min, expensive: runs every screen on four devices)
```

- Markdown shows the cost line as part of the same list item, so it reads as one line: "Full UI: `pnpm run-ui-suite` (about 8 min, ...)".
- The check line does not change. `CHECK_ITEM` stays as it is. The ledger, the fingerprint and every gate read the same command as before.
- Why not at the end of the check line: the gates that run today are the plugin in the installed app. Its `CHECK_ITEM` does not match a check line with text after the command, so such a line counts as "no check" until a new app ships. This change could not pass its own gates. The shipped parser ignores the cost line (spike below).
- In `scenarioChecks`, a non-code line that matches `/^[ \t]+\((.*)\)[ \t]*$/` and comes right after a check line is that check's cost line. Its text is read with `/^about[ \t]+(\d+(?:\.\d+)?)[ \t]*(s|min|h)(?:,[ \t]*expensive:[ \t]*(.+?))?[ \t]*$/`. It gives `takesSeconds` and `expensive` on `ScenarioCheck` and on `Scenario`. A cost line whose text does not match gives neither, so the gate reports a missing duration, not a missing check.
- A check line without a cost line still maps its command. So older tasks still parse, and the amend gate can skip the duration rule.
- The fingerprint keeps hashing only the command. A duration or a mark edited after approval does not reopen the approval. The command, which is what costs time, is still covered.

### Expensive marks

- The designer marks a check with `expensive: <why>` after the duration in its cost line.
- The project lists texts under `expensiveChecks` in `openspec/lifecycle.json`, for example `{"base": "jk", "expensiveChecks": ["xcodebuild"]}`. A check whose command contains one of the texts is expensive. A plain substring match is enough for a command line. Entries that are not non-empty strings are ignored.
- The plugin holds no list of its own. The independent checklist asks the designer to mark the generic kinds: matrix, pixel and full UI suite checks.

### Totals

`check-cost.ts` groups scenarios by command, the same way `runChecks` runs each distinct command once. A group's duration is its largest duration. The total is the sum. The plugin measures nothing; the user rejected measured run times because test times drift.

### Card layout

Message (first approval):

```
**Expensive checks**              (only when there are some)

- Full UI: about 8 minutes. The project lists checks that contain `run-ui-suite` as expensive.
  `pnpm run-ui-suite`

Confirming also approves these expensive checks. To reject only them, type what should change instead of confirming.

**Checks:** 3 checks, about 8 minutes for one pass, 2 of them expensive.

**What changes** ... (as before)
```

- The desktop card draws only the tabs when a card has tabs (`apps/desktop/src/features/conversation/question-content.tsx`). So the same cost text is also a "Checks" tab. Tabs: `Checks, Proposal, Specs, Design` on a first approval; `Changes, Checks, Proposal, Specs, Design` on a re-approval.
- The lead's tool builds the summary once and passes it to `designChanges`, so the first and the re-approval card cannot read the project list in two different ways.
- One card stays one card. Rejecting only the expensive checks uses the existing typed reply.
- The amend card is not changed. It shows only the changes.

### Amend

`amend_contract` runs `designToBuild` with `{ reviewBar: false, durations: false }`.

## Spikes

All in the task's scratch folder.

- `spike-syntax/`: the base branch's `CHECK_ITEM` does not match `- Hello: \`node a.mjs\` (about 2 s)`. A cost at the end of the line would make every gate that runs today report "no check".
- `spike-continuation/`: with the base branch's `spec.ts`, a check line followed by `  (about 8 min, expensive: runs a matrix)` gives exactly one mapping with the command `node x.mjs "a: b"`, and `parseChange` gives the scenario that command. So the shipped gates read this change's own tasks.md. `marked` renders the two lines as one list item.
- The cost pattern reads 480 s and the why "runs a matrix (4 devices)" from `about 8 min, expensive: runs a matrix (4 devices)`, 2 s from `about 2 s`, and nothing from `quickly`.
- `scenarioChecks` on the base branch skips every line inside a fenced code block (`if (code) continue`). So a fenced example cannot give a check its duration. The earlier review finding about fenced Takes lines needs no fix in this format.
- `openspec validate --strict` passes a spec with no check lines.
- Named plugin tests through `bin/check.mjs` took 0.5 to 1.8 s in this worktree. The durations in this change's tasks.md use these numbers.

## Review bar

The checks prove logic and text: the cost line parser, the duration rule of the design gate and that the amend gate skips it, the totals and the expensive list in the approval message, the Checks tab and its place on first and re-approval cards, reading `expensiveChecks` from `openspec/lifecycle.json`, the new checklist item, the rule 2 and designer prompt lines, and the absence of project names in the new cost code and the designer prompt. They do not prove that the installed app reads the cost lines before it is rebuilt, how the card renders in the app, that a designer's estimates are accurate, or that the independent check model really flags an unmarked expensive check. These are accepted risks.
