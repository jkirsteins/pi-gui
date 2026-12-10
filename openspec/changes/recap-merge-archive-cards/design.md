## Context

The lifecycle plugin (`plugins/lifecycle`) shows two cards at the end of a task:

- The merge card, in `offerMerge` in `extensions/lifecycle.ts`. A lead in the monitor stage settles, `refreshMergeReady` (`src/merge-ready.ts`) finds the pull request ready, and the plugin calls `ctx.ui.select("PR #<n> is ready. Merge it?", ["Merge", "Not yet"])`.
- The archive card, in the second `agent_settled` handler in `extensions/lifecycle.ts`. A lead at done settles, `shouldOfferArchive` (`src/archive-offer.ts`) says yes, and the plugin calls `ctx.ui.select(ARCHIVE_QUESTION, [ARCHIVE_OPTION, KEEP_OPTION])`.

`ask_user` already puts a markdown body under a card heading with `questionTitle(question, context)` in `src/ask.ts`: the first line is the heading and the rest is the body. This change reuses it.

## Spikes and checked assumptions

1. **The app draws a multi-line select title as heading plus body.** Checked in code, no app change needed:
   - `packages/pi-sdk-driver/src/session-supervisor.ts:2723` passes the select `title` to the app unchanged.
   - `apps/desktop/contracts/question-dialogs.ts` `splitQuestionTitle` splits it into `heading` (first line) and `context` (the rest).
   - `apps/desktop/src/features/extensions/question-card.tsx` draws `heading` in `.question-card__title`, which is the card's `aria-labelledby` target, and draws `context` with `MessageMarkdown` in a scrollable `question-card-body`.
   - `apps/desktop/electron/platform/notification-manager.ts:459` uses only the heading for the notification.
   - `apps/desktop/tests/core/question-cards.spec.ts` already proves a select title with a markdown body renders as heading plus scrollable body.
   - So the e2e locators `getByRole("region", { name: "PR #21 is ready. Merge it?" })` in `merge-card.spec.ts` and the archive card locator in `archive-finished-task.spec.ts` keep matching: the region name is the heading only.
   - `MessageMarkdown` draws links as `<a target="_blank" rel="noreferrer">`, the same as in assistant messages.
2. **`gh pr view` returns `title` and `url` in the same call as the readiness fields.** Ran `gh pr view 72 --json number,title,url,state,isDraft,mergeable,statusCheckRollup` in this repository. It printed `{"number":72,"state":"OPEN","title":"Run button always visible","url":"https://github.com/jkirsteins/pi-gui/pull/72"}` plus the other fields.
3. **`gh pr view` fails fast where there is no remote.** In a fresh `git init` folder, `gh pr view --json number,title,url` printed `no git remotes found` and exited 1 in 0.08 s. So the archive card's `gh` call does not delay the card in tests and repositories without a remote. (Review fix round 1, Fix 2, removed the archive card's `gh` call.)
4. **Backlog statuses and how to close work.** `backlog/config.yml` in the primary checkout lists `["To Do", "In Progress", "Done"]`; the backlog tools also accept Draft. There is no "Won't Do" status. I started the backlog MCP server (`backlog mcp start`, Backlog.md 1.57.4) and read `tools/list` and the resources `backlog://workflow/overview`, `task-execution` and `task-finalization`. They say:
   - `task_archive` moves a task in any status off the board and is the tool for "canceled, duplicate, or invalid work at any time". It keeps the ID and record. `task_restore` brings it back.
   - Archived tasks are read-only, so notes, comments and the final summary go on before archiving.
   - `task_edit` has `status`, `finalSummary`, `notesAppend` and `commentsAppend`. Comments are for discussion and review notes; notes are the execution log.
   - Follow-up tasks need the user's approval before they are created.
   `task_archive` is not one of the five backlog tools the plugin exposes directly (`BACKLOG_TOOLS`), but it is deferred, so the lead finds it with tool search, as the backlog prompt already says ("others are found on demand").
5. **Test commands run.** `node --test test/prompts.test.ts test/lifecycle-merge-card.test.ts test/archive-offer.test.ts test/lifecycle-close.test.ts` in `plugins/lifecycle` passed 66 tests on Node 26.4.0. `node plugins/lifecycle/bin/check.mjs <file> "<name>"` exits 1 when no test of that name ran, so every "Verified by" line fails until its test exists and passes.

## Decisions

### 1. The `summary` field of `set_stage`

> Review fix round 1, Fix 3, replaces the `summary` description below and adds the gate-free refresh at done with the same outcome. Follow Fix 3 where they differ.

Schema property, added after `reason`:

```ts
summary: {
  type: "string",
  description:
    'Short recap for the user, shown under the merge card (stage "monitor") and the archive card (stage "done"): what the task achieved, and every backlog change made or still to come. Markdown, at most 800 characters. Required with stage "monitor" and "done". A call at the current stage replaces it without running a gate.',
},
```

The description must not contain the word "confirm": the test "the lead picks one of three endings and moves to done without asking" checks that.

Validation in `setStage`, right after the `if (!next.taskName)` check and before the `closing` block, so no gate and no `gh` call runs for a refused summary:

```ts
const RECAP_LIMIT = 800; // exported from src/recap.ts
const summary = typeof input.summary === "string" ? input.summary.trim() : "";
const recapStage = target === "monitor" || target === "done";
if (input.summary !== undefined && !recapStage)
  return text('A "summary" goes only with stage "monitor" or "done". The task state is unchanged.');
if (recapStage && !summary)
  return text(
    `Stage "${target}" needs a "summary": a short recap for the ${target === "monitor" ? "merge" : "archive"} card of what the task achieved and every backlog change made. The task state is unchanged.`,
  );
if (summary.length > RECAP_LIMIT)
  return text(
    `The summary is ${summary.length} characters long; the limit is ${RECAP_LIMIT}. Keep what the task achieved and the backlog changes, and cut the rest. The task state is unchanged.`,
  );
if (recapStage) next.summary = summary;
```

Why 800 characters: two sentences on what changed (about 250 characters) plus four or five backlog lines of about 70 characters fit. A longer text stops being a short recap. The limit counts the trimmed text.

Every call with stage monitor or done needs a summary, including a call at the current stage and a switch between endings at done. So every entry into monitor or done writes a fresh summary, and a card never shows a recap from an earlier stage. No code removes the summary when the task goes back to an earlier stage: no card is shown there, and the next entry into monitor or done replaces it.

A call at the current stage already runs no gate (`forward` is false when the target equals the current stage, except the existing "reopens as merged" case at done). So the refresh needs no new code beyond storing the field.

### 2. State

`TaskState` gets `summary?: string` with the doc comment "The lead's recap for the merge and archive cards." `readState` reads it when it is a string, like `taskName`.

### 3. `src/recap.ts`

> Review fix round 1, Fix 4, replaces the pull request line, the escaping rule and the link rule below, and Fix 2 adds `toPullRequest`. Follow those fixes where they differ.

New file:

```ts
import type { TaskState } from "./state.ts";

export const RECAP_LIMIT = 800;

export interface PullRequest {
  number: number;
  title?: string;
  url?: string;
}

/** Reads `gh pr view --json number,title,url,...` output; undefined without a positive integer number. */
export function readPullRequest(json: string): PullRequest | undefined;

/** The facts the plugin knows about the task, then the lead's summary. Markdown. */
export function recapBody(state: TaskState, pr: PullRequest | undefined): string;
```

`readPullRequest` parses the JSON and returns undefined on a parse error or when `number` is not a positive integer. It keeps `title` when it is a non-empty string after trimming, and `url` only when it is a string that starts with `https://`. The `https://` rule keeps a `javascript:` or other odd link out of the card.

`recapBody` builds these lines, in this order, and leaves out each line whose fact is unknown:

| Line | When |
| --- | --- |
| `- **Task:** <taskName>` | `taskName` is set |
| `- **Pull request:** [#<n>](<url>) <title>` | `pr` is given. Without `url`: `#<n>`. Without `title`: nothing after the number. |
| `- **Backlog task:** <backlogTask>` | `backlogTask` is set |
| `- **Contract:** Plan` | `kind` is `"plan"` |
| ``- **Contract:** OpenSpec change `<change>` `` | not a Plan and `change` is set |
| `- **Ended as:** Merged` / `Completed` / `Closed` | `stage` is `"done"`; no `outcome` means Merged |

The fact lines are joined with `\n`. When `summary` is set, a blank line and the summary follow. With no fact and no summary the result is `""`.

Example, merge card of a Spec task:

```
- **Task:** Recap on merge and archive cards
- **Pull request:** [#21 Recap on merge and archive cards](https://github.com/o/r/pull/21)
- **Backlog task:** TASK-77
- **Contract:** OpenSpec change `recap-merge-archive-cards`

Both end-of-task cards now show what the task did and its backlog changes.
- TASK-77 -> In Progress; Done after merge
- TASK-80 archived after merge as a duplicate of TASK-77
```

Fact values are escaped so their markdown shows as literal text, and the title is part of the link text (Review fix round 1, Fix 4).

### 4. Merge card

- `refreshMergeReady` asks `gh pr view --json number,title,url,state,isDraft,mergeable,statusCheckRollup`. `MergeReadiness.number` is replaced by `pr?: PullRequest`, set from `readPullRequest(result.stdout)` when `gh` exits 0. The private `prNumber` in `merge-ready.ts` is removed.
- In the monitor `agent_settled` handler, `ready && pr && ...` replaces `ready && number !== undefined && ...`, and the call becomes `offerMerge(ctx, pr, recapBody(readState(place.checkout.root) ?? state, pr))`. The state is read again because `refreshMergeReady` may have written `mergeReady`.
- `offerMerge(ctx, pr: PullRequest, body: string)` calls `ctx.ui.select(questionTitle(`PR #${pr.number} is ready. Merge it?`, body), ["Merge", "Not yet"], { signal })`. The `merge-approved` message is unchanged and still names `PR #<n>`.
- `questionTitle` with an empty body gives the heading plus a blank line; `splitQuestionTitle` trims it, so the card shows no body. This case happens only for state without a task name.

### 5. Archive card

> Replaced by Review fix round 1, Fix 2: the archive card makes no `gh` call and reads `state.pullRequest`. Do not build `viewPullRequest`.

In the archive `agent_settled` handler, after `archiveCardOpen = true` and before `ctx.ui.select`:

```ts
const pr = state.outcome === undefined ? await viewPullRequest(root) : undefined;
const latest = readState(root) ?? state;
void ctx.ui.select(questionTitle(ARCHIVE_QUESTION, recapBody(latest, pr)), [ARCHIVE_OPTION, KEEP_OPTION])
```

`viewPullRequest(root)` is a small function in `extensions/lifecycle.ts`: it runs `nodeExec("gh", ["pr", "view", "--json", "number,title,url"], { cwd: root, timeoutMs: 30_000 })` and returns `readPullRequest(stdout)` when the exit code is 0, otherwise undefined. A completed or closed task makes no `gh` call: such a task often has no pull request, and a closed one is not what is being archived. `archiveCardOpen` is set before the `await`, so a second settle during the `gh` call shows no second card. The "Keep open" branch keeps writing `archiveOffer: "kept"` as today.

### 6. Lead instructions

> Review fix round 1, Fix 8 and fix 9, moves the Backlog section below into `prompts/lead-backlog.md`, changes its closed-ending bullet so it asks no question, and changes the `lead.md` sentences that refer to it. Follow those fixes where they differ.

`plugins/lifecycle/prompts/lead.md` gets a new section `## Backlog` between `## Task kind` and `## Design`, with this text:

```
## Backlog

Keep the backlog true to the work with the backlog tools. Every change you make here goes into the `summary` you pass to `set_stage` at monitor and done.

- Before design, search the backlog with `task_search` for tasks that ask for this work. If one asks for exactly this work and no backlog task is linked yet, it is the source task: pass its ID as `backlog_task`. Note the other tasks that ask for the same outcome as duplicates to close later.
- When the task leaves discuss with a source task, or you learn its ID later, set that task to In Progress with `task_edit` and add a note with the change name, or "Plan task" in a Plan task.
- When you or a worker find an issue that is out of scope, ask the user before you file it. File it with `task_create` only when the user agrees, with enough context to start it later and the source task or pull request it came from. Review NOTE findings become backlog tasks without asking, as the Review section says.
- When the pull request is merged, or the task ends as `completed`, set the source task to Done with `task_edit` and a short `finalSummary` of what changed. Then close each duplicate: add the comment `Duplicate of <source task ID>` with `commentsAppend`, add the note `Closed as duplicates: <IDs>` to the source task, then call `task_archive` on the duplicate. Archived tasks are read-only, so comment first. Close a task as a duplicate only when it asks for the same outcome; when it overlaps only in part, leave it and tell the user.
- When the task ends as `closed`, ask the user whether the source task stays for later or is dropped. If it stays, set it back to To Do and add a note on why this attempt stopped. If it is dropped, add a note with the reason, then call `task_archive`. Close no duplicates.
```

The Review section's sentence "Everything else is a note: turn it into a backlog task and do not fix it here." stays as it is.

The Monitor and ending text gets the `summary`:

- In `## Review`, the sentence "When it reports, call `set_stage` with `stage: "monitor"`." becomes "When it reports, call `set_stage` with `stage: "monitor"` and a `summary`." It stays after `gh pr ready` and the word `stage: "monitor"` stays, as the test "the lead marks the pull request ready only after review" needs.
- `## Monitor` gets a new last bullet: "The `summary` you pass to `set_stage` at monitor and done is a short recap under the merge and archive cards, at most 800 characters: one or two sentences on what changed for the user, then one line per backlog change, for example `TASK-77 -> Done`, `TASK-80 archived as a duplicate of TASK-77`, `TASK-91 filed: <title>`. At monitor, also list the backlog changes that follow the merge. Write "No backlog changes." when there are none. The card already shows the task name, pull request, backlog task, change and ending, so do not repeat them. To update it, call `set_stage` at the current stage with the new `summary`."
- In `## Monitor`, the bullet "When the pull request is merged, by you or by the user, call `set_stage` with `stage: "done"` and no outcome." becomes "When the pull request is merged, by you or by the user, update the backlog as the Backlog section says, then call `set_stage` with `stage: "done"`, no outcome and a `summary` of what was done."
- In `## Ending without merging`, the first two bullets each add "and a `summary`" after the `reason` part, and a new bullet follows them: "Update the backlog as the Backlog section says before you call `set_stage`." The section and `## Done` must not contain the word "confirm".

`plugins/lifecycle/prompts/backlog.md` is not changed: it goes to every role, and only the lead changes backlog status.

## Risks and trade-offs

- A same-stage call at done now needs a summary too, so switching between endings needs one. This is wanted: the ending changes what the recap says.
- The archive card makes no `gh` call (Review fix round 1, Fix 2). Only the merge card waits for a `gh` call, as it did before this change.
- The lead may write a poor recap. The facts part is always correct because the plugin builds it.
- If the lead refreshes the summary at done while the archive card is open, the open card keeps the old text. The next card shows the new text. This is accepted.

## Review fix round 1

The reviewer reviewed draft PR #73 at `fc0aeb63` and logged 9 BLOCKING findings (`.pi/task/review-log.md`, lines 5 to 13). All 9 are accepted. Six of them change scenario text, so the specs change before any fix is built. The new spec text is listed under "Contract changes" at the end of this section.

### Spikes for this round

- **Markdown in fact values.** I rendered recap lines with the app's own renderer (`react-markdown` with `remark-gfm`, resolved from `apps/desktop`, the same plugins as `MessageMarkdown`) and counted links.
  - The raw title `**bold** [x](https://evil.example) https://evil.example ...` after `[#21](url)` gave 5 links, 1 image, emphasis and code.
  - Backslash escapes alone stop emphasis, code and `[x](y)` links, but `remark-gfm` still turns a bare `https://...`, `www....` or `a@b.co` into a link: 6 links.
  - The escaped title inside the trusted link's label, `[#21 <escaped title>](url)`, gave exactly 1 link, 0 images and no emphasis, code or strike. `remark-gfm` does not autolink text inside a link, and CommonMark does not allow a link inside a link.
  - The exact scenario lines `- **Task:** Fix \*x\*` and `- **Pull request:** [#21 \*\*x\*\* \[y\]\(https\:\/\/e\.example\)](https://github.com/o/r/pull/21)` render as the literal text "Fix *x*" and one link whose text is "#21 **x** [y](https://e.example)".
- **No backlog.** A scratch test with `test/support/harness.ts` built a lead's system prompt in a worktree whose primary checkout has no backlog. It contained both `task_search` (from the Backlog section of `lead.md`) and the no-backlog prompt. With `backlog/config.yml` written into `harness().main`, the prompt had the backlog prompt and not the no-backlog prompt. So a test can build both prompts.
- **Packaging.** `apps/desktop/electron-builder.yml` copies the whole `plugins/lifecycle` folder, so a new prompt file ships with no other change.
- **Proposed specs.** The new spec text below passed `openspec validate recap-merge-archive-cards --strict` in a scratch copy of the change.

### Findings

| # | Finding | Verdict | Why |
| --- | --- | --- | --- |
| 1 | Readiness check writes an old snapshot over a newer summary | Accepted | `refreshMergeReady` reads the state before `gh` and writes `{ ...state, mergeReady }` after it. A summary that `set_stage` stores while `gh` runs is lost. |
| 2 | Archive card awaits `gh` after the eligibility check | Accepted | The `await viewPullRequest` between `shouldOfferArchive` and `select` is new in this PR. The run looks busy while it waits, and the stage or the run can change before the card opens. |
| 3 | Refresh at done with outcome completed or closed runs a gate | Accepted | Repeating the outcome needs a reason and runs `closable`; leaving it out runs the merged gate. The tool description and the requirement say a call at the current stage runs no gate. |
| 4 | PR title is inserted as markdown | Accepted | Spike above: emphasis, code and extra links appear in the app. |
| 5 | Merge card check does not prove one `gh pr view` call | Accepted | The fake `gh` answers every call the same and nothing counts calls. |
| 6 | Archive check uses the shared constant and skips the completed case | Accepted | The test compares with `ARCHIVE_QUESTION`, and only the closed case asserts no `gh` call. |
| 7 | Summary checks do not prove that no gate runs | Accepted | The fake `gh` in `lifecycle-close.test.ts` logs nothing, and it lets the close gate pass. |
| 8 | Backlog upkeep is told to a lead in a project with no backlog | Accepted | Reproduced in the spike above. |
| 9 | The closed ending asks a question, but the archive card is the only question when a task ends | Accepted | `lead.md` says both. |

### Fix 1: the readiness check keeps newer state

In `src/merge-ready.ts`, `refreshMergeReady` reads the state again after `exec` returns, and writes from that read:

```ts
const latest = readState(root) ?? state;
if (latest.mergeReady !== ready) writeState(root, { ...latest, mergeReady: ready });
```

The returned `name` uses `latest.backlogTask`. Nothing awaits between this read and the write, so no other write can fall between them. The monitor `agent_settled` handler in `extensions/lifecycle.ts` already reads the state again before it builds the card, so the card shows the newer summary.

### Fix 2 and the archive half of fix 6: the archive card makes no `gh` call

Remove the problem instead of re-checking after the await: `set_stage` stores the pull request when the task enters done as merged, and the archive card reads it from the task state with no await.

- `src/recap.ts`: split `readPullRequest` into `export function toPullRequest(value: unknown): PullRequest | undefined` (the field checks) and `readPullRequest(json: string)`, which parses the JSON and calls `toPullRequest`. A parse error gives undefined.
- `src/state.ts`: `TaskState` gets `pullRequest?: PullRequest` with the comment "The pull request read when the task entered done as merged." `readState` keeps it only when `toPullRequest(raw.pullRequest)` gives a value. Import `toPullRequest` and the `PullRequest` type from `./recap.ts`. `recap.ts` imports only a type from `state.ts`, so there is no runtime cycle.
- `src/gates.ts`: export `interface MergedGate extends GateResult { pr?: PullRequest }`. `merged()` returns `Promise<MergedGate>`, asks `gh pr view --json state,number,title,url`, and adds `pr: readPullRequest(pr.stdout)` when that gives a value.
- `extensions/lifecycle.ts`:
  - `scriptGate` returns `Promise<MergedGate | undefined>`. The other gates' results fit that type unchanged.
  - In `setStage`, inside `if (forward)`, right after the script gate passed: `if (target === "done" && !closing) { if (gate?.pr) next.pullRequest = gate.pr; else delete next.pullRequest; }`.
  - In the `closing` branch, add `delete next.pullRequest;` next to `next.outcome = input.outcome;`.
  - Delete `viewPullRequest`. In the archive `agent_settled` handler, build the body with `recapBody(state, state.pullRequest)` from the `state` that `shouldOfferArchive` was given, and call `select` with no await in between. `archiveCardOpen` handling stays as it is.
- The design risk "The archive card for a merged task waits for one `gh` call" no longer holds. The merged gate makes the only `gh` call, inside `set_stage`.

### Fix 3: a refresh that keeps the ending runs no gate

In `setStage`, in the `closing` branch, after the outcome and stage checks:

```ts
const reason = typeof input.reason === "string" ? input.reason.trim() : "";
const refresh = current.stage === "done" && current.outcome === input.outcome;
if (!refresh) {
  if (!reason) return text('An outcome needs a "reason". The task state is unchanged.');
  const gate = await closable(root, nodeExec);
  if (!gate.ok) return text(`${gateText("Close gate", gate)}\nStage stays ${current.stage}.`);
  if (signal?.aborted) return text(`The run was stopped. Stage stays ${current.stage}.`);
}
next.outcome = input.outcome;
delete next.pullRequest;
if (reason) endingReason = reason;
```

A merged task's refresh (`stage: "done"` with no outcome while no outcome is stored) already runs no gate: `reopensAsMerged` is false and the target equals the current stage. A different outcome still runs `closable`, and dropping a stored outcome still runs the merged gate.

Tool text in `extensions/lifecycle.ts`:

- `reason`: "Why the task ended without merging. Required with an outcome, except when the call repeats the task's current outcome at done to refresh the summary."
- `summary`: 'Short recap for the user, shown under the merge card (stage "monitor") and the archive card (stage "done"): what the task achieved, and every backlog change made or still to come. Markdown, at most 800 characters. Required with stage "monitor" and "done". To replace it, call set_stage at the current stage; at done, pass the same outcome as before (none for a merged task). Such a call runs no gate and needs no reason.'

Neither text may contain the word "confirm".

### Fix 4: fact values are literal text

In `src/recap.ts`:

```ts
/** Shows `value` as literal text in markdown: one line, every ASCII punctuation mark but "-" escaped. */
function markdownText(value: string): string {
  return oneLine(value).replace(/[!-,./:-@[-`{-~]/g, "\\$&");
}
```

`oneLine` and `codeSpan` come from `./ask.ts`. `recapBody` changes these lines:

- `- **Task:** ${markdownText(taskName)}`
- Pull request with a link: `- **Pull request:** [#${n}${title ? ` ${markdownText(title)}` : ""}](${url})`. Without a link: `- **Pull request:** #${n}`, and the title is left out, because only text inside the link label is safe from autolinks.
- `- **Backlog task:** ${markdownText(backlogTask)}`
- ``- **Contract:** OpenSpec change ${codeSpan(oneLine(change))}``
- The summary stays as the lead's markdown.

`toPullRequest` keeps a link only when it matches `/^https:\/\/[^\s()<>\\]+$/`, so it cannot end the link destination early.

A bare web address in the task name still becomes a link. The task name is the lead's own text, as the summary is, and the link text is the address itself, so it hides nothing.

### Fix 5: one `gh pr view` call for the merge card

Code is unchanged. In `test/lifecycle-merge-card.test.ts`, the fake `gh` appends `"$@"` to a log file before it prints the reply. The test "the merge card shows the pull request, the task facts and the summary" asserts that the log has exactly one line, `pr view --json number,title,url,state,isDraft,mergeable,statusCheckRollup`, and the new link form `[#21 Ship it](https://github.com/o/r/pull/21)`.

### Fix 6: the archive check uses the literal heading and covers completed

Rewrite the test "the archive card shows how the task ended, its facts and the summary" in `test/archive-offer.test.ts` to the new scenario:

- `startThread` takes a `pullRequest` option and writes it into the task state.
- The test asserts the first line equals the string literal `"Task done. Archive this thread?"`. It does not use `ARCHIVE_QUESTION`.
- It covers a merged task with a stored pull request, a completed task and a closed task.
- It asserts that `ghCalls()` is `""` in all three.
- The `gh` reply option of `startThread` is no longer needed. Keep the fake `gh` that logs calls.

### Fix 7: the summary checks prove that no gate runs

In `test/lifecycle-close.test.ts`:

- The fake `gh` script written by `setup` and by `setGh` starts with `echo "$@" >> "<bin>/calls.log"`. `setup` returns `ghCalls(): string[]`, the log's non-empty lines (empty when there is no log), and `clearGhCalls()`, which deletes the log.
- `GhReply`'s object form becomes `{ state: "OPEN" | "MERGED" | "CLOSED"; number?: number; title?: string; url?: string }`, and the script echoes `JSON.stringify(gh)`.
- Rewrite "a summary is stored at done and replaced at the current stage" to the new scenario. Count the log lines after each call.
- In "a missing, blank, too long or misplaced summary is refused", assert `ghCalls()` is empty after every refused call.
- Add "entering done as merged stores the pull request" from the new scenario.

### Fix 1 test

In `test/merge-ready.test.ts`, add "the readiness check keeps a summary written while it runs":

- Start from `taskRoot("monitor")`. Write the state with summary "old" and no `mergeReady`.
- The fake exec writes `{ ...readState(root), summary: "new" }` and then returns `{ code: 0, stdout: pr({ number: 21 }) }`.
- Call `refreshMergeReady(root, "ship it", "monitor", exec)`.
- Assert the saved summary is "new" and `mergeReady` is true.

Before the fix, the summary is "old", because the old snapshot is written back.

### Fix 8 and fix 9: backlog upkeep only where there is a backlog, and no question at the end

- Move the `## Backlog` section out of `prompts/lead.md` into a new file `prompts/lead-backlog.md` with exactly this text:

```
# Backlog upkeep

You lead a task in a project with a backlog. Keep the backlog true to the work with the backlog tools. Every change you make here goes into the `summary` you pass to `set_stage` at monitor and done.

- Before design, search the backlog with `task_search` for tasks that ask for this work. If one asks for exactly this work and no backlog task is linked yet, it is the source task: pass its ID as `backlog_task`. Note the other tasks that ask for the same outcome as duplicates to close later.
- When the task leaves discuss with a source task, or you learn its ID later, set that task to In Progress with `task_edit` and add a note with the change name, or "Plan task" in a Plan task.
- When you or a worker find an issue that is out of scope, ask the user when you find it whether to file it. File it with `task_create` only when the user agrees, with enough context to start it later and the source task or pull request it came from. Review NOTE findings become backlog tasks without that question, as the Review section says.
- When the pull request is merged, or the task ends as `completed`, set the source task to Done with `task_edit` and a short `finalSummary` of what changed. Then close each duplicate: add the comment `Duplicate of <source task ID>` with `commentsAppend`, add the note `Closed as duplicates: <IDs>` to the source task, then call `task_archive` on the duplicate. Archived tasks are read-only, so comment first. Close a task as a duplicate only when it asks for the same outcome; when it overlaps only in part, leave it and tell the user.
- When the task ends as `closed`, decide from what the user already said. If the user said the work itself is not wanted, add a note with the reason to the source task, then call `task_archive`. Otherwise set it back to To Do and add a note on why this attempt stopped. Close no duplicates. This needs no new question, because the archive card is the only question when a task ends.
```

- In `extensions/lifecycle.ts`, `before_agent_start`, in the `if (place.active)` branch, right after `add(backlogPrompt);`, add: `if (place.hasBacklog && assignment.kind === "role" && assignment.role === "lead") add("lead-backlog");`.
- In `prompts/lead.md`:
  - Delete the whole `## Backlog` section.
  - In `## Monitor`, change "update the backlog as the Backlog section says, then call" to "update the backlog as the backlog upkeep instructions say if this project has a backlog, then call".
  - In `## Monitor`, change the last sentence of the summary bullet, "To update it, call `set_stage` at the current stage with the new `summary`.", to "To update it, call `set_stage` at the current stage with the new `summary`; at done, pass the same `outcome` as before (none for a merged task). Such a call runs no gate and needs no `reason`."
  - In `## Ending without merging`, change "- Update the backlog as the Backlog section says before you call `set_stage`." to "- If this project has a backlog, update it as the backlog upkeep instructions say before you call `set_stage`."
- In `test/prompts.test.ts`, rewrite "the lead keeps the backlog in step with the task" to the new scenario. Build the three system prompts with `harness` from `test/support/harness.ts`:
  - For the first and third, write `backlog/config.yml` (content `project_name: x`) into `harness().main` before `beforeAgentStart()`.
  - Use `role: "implementer"` for the third.
  - Use `state: { stage: "discuss" }` for all three.
- Extend "the lead passes a short summary at monitor and done" with the check for "the same `outcome`" in the Monitor section.

### Contract changes

These change approved scenario text, so the user approves them in design before any fix is built. The full new text is ready and validates with `--strict`.

- `task-recap`, requirement "set_stage stores the lead's recap at monitor and done": the text now says a call that keeps the ending runs no gate and needs no reason, and that the readiness check keeps a summary stored while it runs. Its scenario adds a completed refresh with failing `gh`, a different outcome that still runs the gate, a merged refresh, and a count of `gh` calls. New scenario: "The readiness check keeps a summary written while it runs" (`merge-ready.test.ts`).
- `task-recap`, "set_stage refuses ...": the scenario adds "the fake `gh` was never called".
- `task-recap`, "The recap body ...": the text says markdown in fact values shows as literal text and the title is part of the link text, and a link with a space, parenthesis, angle bracket or backslash is dropped. The expected pull request line becomes `[#21 Ship it](https://github.com/o/r/pull/21)`. Without a link, the line is `#7` with no title. A new case shows the escaped task name and title. The `readPullRequest` scenario adds a link ending in `)y` that is dropped.
- `task-recap`, "The merge card shows the recap": the scenario adds exactly one `gh` call with the full `--json` field list, and uses the new link form.
- `task-recap`, "The archive card shows the recap": the text now says the card makes no `gh` call, `set_stage` stores the pull request on a merged entry into done, and completed or closed endings remove it. New scenario: "Entering done as merged stores the pull request" (`lifecycle-close.test.ts`). The archive scenario uses a stored pull request, covers completed, compares with the literal heading, and asserts no `gh` call in all three threads.
- `task-stages`: MODIFIED "Ending without merging is refused where it does not apply" adds one sentence: a call at done that repeats the stored outcome only refreshes the summary, so these refusals do not apply to it. Its scenario is unchanged.
- `role-instructions`, "The lead keeps the backlog in step with the task": the upkeep moves to `prompts/lead-backlog.md`, which only a lead in a project with a backlog gets. The closed ending acts on what the user already said, with no new question. The scenario checks the file, three built system prompts, and that the closed-ending line does not contain "ask".
- `role-instructions`, "The lead passes a short summary ...": the scenario adds "the same `outcome`" in the Monitor section.

## Review fix round 2

The reviewer's second pass at `f2d4e0c0` closed all 9 round 1 findings and logged 2 new BLOCKING findings (`.pi/task/review-log.md` lines 17 and 18). Both are accepted. Finding 1 adds one requirement and one scenario, so the user approves that before it is built. Finding 2 changes only a test fixture, and the scenario text already describes the fixed fixture.

### Spikes for this round

Both spikes ran in a scratch copy of `plugins/lifecycle` at `/tmp/recap-spike/round2/`, outside the worktree.

- **Finding 1.** The new test "the readiness check drops its result when the task left monitor" (exact code below) failed on the current `refreshMergeReady` and passed after the fix below. The reviewer's own repro, "the monitor settle does not offer a merge after set_stage has completed the task" from `/tmp/pi-pr73-review.5qUVm2/round1/plugins/lifecycle/test/review-stage.ts`, passed after the fix. `merge-ready.test.ts`, `lifecycle-merge-ready.test.ts`, `lifecycle-merge-card.test.ts` and `lifecycle-close.test.ts` passed: 21 tests, 0 failed.
- **Finding 2.** With the wrong-stage case changed as below, "ending without merging is refused when it does not apply" passed on the current code. With the `if (target !== "done")` guard deleted from `setStage`, it failed: the wrong-stage case saved `outcome: 'completed'`.

### Findings

| # | Finding | Verdict | Why |
| --- | --- | --- | --- |
| 1 | The readiness check stores readiness and returns ready after the task left monitor | Accepted | Round 1's Fix 1 reads the latest state but does not check its stage. When `set_stage` moves the task to done while `gh` runs, the check writes `mergeReady` into the done state and returns ready, and the settle handler offers Merge with the done recap. Reproduced by the reviewer in node and Electron, and by the spike above. |
| 2 | The ending-refusal check does not exercise the outcome stage guard | Accepted | The wrong-stage case passes `summary: "s"` with stage review, so the summary guard refuses it before the outcome guard runs. A broken outcome guard still passes. Shown by the reviewer's mutation and by the spike above. |

### Fix 1: the readiness check drops a result once the task left monitor

In `plugins/lifecycle/src/merge-ready.ts`, `refreshMergeReady`, right after `const latest = readState(root) ?? state;` and before the `writeState` line, add:

```ts
// The task left monitor while `gh` ran: this result no longer applies.
if (latest.stage !== "monitor") {
  const name = sessionName(
    "lead",
    task,
    latest.stage,
    latest.backlogTask,
    latest.mergeReady,
    latest.outcome,
  );
  return { name, ready: false };
}
```

Nothing else changes. The monitor `agent_settled` handler in `extensions/lifecycle.ts` offers the card only when `ready` is true, and it sets the returned name, which is now the name for the new stage, for example "[Merged] ship it". No code awaits between this read and the return, so no write can fall between them.

Test: add to `plugins/lifecycle/test/merge-ready.test.ts`, after "the readiness check keeps a summary written while it runs":

```ts
test("the readiness check drops its result when the task left monitor", async () => {
  const cases = [
    {
      saved: { stage: "done" as const, taskName: "ship it", summary: "Merged." },
      name: "[Merged] ship it",
    },
    { saved: { stage: "review" as const, taskName: "ship it" }, name: "[Review] ship it" },
  ];
  for (const c of cases) {
    const root = taskRoot("monitor");
    let calls = 0;
    const exec: Exec = async () => {
      calls += 1;
      writeState(root, c.saved);
      return { code: 0, stdout: pr({ number: 21 }), stderr: "" };
    };
    const result = await refreshMergeReady(root, "ship it", "monitor", exec);
    assert.equal(calls, 1);
    assert.deepEqual(result, { name: c.name, ready: false });
    assert.deepEqual(readState(root), c.saved);
  }
});
```

Before the fix it fails: the check returns `ready: true` with the pull request, and the saved state gains `mergeReady: true`.

### Fix 2: the wrong-stage case carries no summary

In `plugins/lifecycle/test/lifecycle-close.test.ts`, test "ending without merging is refused when it does not apply", replace the case

```ts
{ label: "wrong stage", gh: "none", params: { ...params, stage: "review" } },
```

with

```ts
{ label: "wrong stage", gh: "none", params: { stage: "review", outcome, reason: "why" } },
```

Leave every other case as it is. Each of them is at stage done with a valid `summary`, so the guard the case is about refuses it, not the summary guard. No product code changes. The scenario says "the stage is review instead of done" and names no summary, so the fixed fixture matches its text, and the scenario does not change.

### Contract changes

- `task-recap`: new requirement "The readiness check drops its result once the task left monitor" with the scenario "The readiness check drops its result when the task left monitor" (`merge-ready.test.ts`). No other scenario text changes.
- The new requirement and scenario are at the end of `specs/task-recap/spec.md`.
