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
3. **`gh pr view` fails fast where there is no remote.** In a fresh `git init` folder, `gh pr view --json number,title,url` printed `no git remotes found` and exited 1 in 0.08 s. So the archive card's `gh` call does not delay the card in tests and repositories without a remote.
4. **Backlog statuses and how to close work.** `backlog/config.yml` in the primary checkout lists `["To Do", "In Progress", "Done"]`; the backlog tools also accept Draft. There is no "Won't Do" status. I started the backlog MCP server (`backlog mcp start`, Backlog.md 1.57.4) and read `tools/list` and the resources `backlog://workflow/overview`, `task-execution` and `task-finalization`. They say:
   - `task_archive` moves a task in any status off the board and is the tool for "canceled, duplicate, or invalid work at any time". It keeps the ID and record. `task_restore` brings it back.
   - Archived tasks are read-only, so notes, comments and the final summary go on before archiving.
   - `task_edit` has `status`, `finalSummary`, `notesAppend` and `commentsAppend`. Comments are for discussion and review notes; notes are the execution log.
   - Follow-up tasks need the user's approval before they are created.
   `task_archive` is not one of the five backlog tools the plugin exposes directly (`BACKLOG_TOOLS`), but it is deferred, so the lead finds it with tool search, as the backlog prompt already says ("others are found on demand").
5. **Test commands run.** `node --test test/prompts.test.ts test/lifecycle-merge-card.test.ts test/archive-offer.test.ts test/lifecycle-close.test.ts` in `plugins/lifecycle` passed 66 tests on Node 26.4.0. `node plugins/lifecycle/bin/check.mjs <file> "<name>"` exits 1 when no test of that name ran, so every "Verified by" line fails until its test exists and passes.

## Decisions

### 1. The `summary` field of `set_stage`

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
- **Pull request:** [#21](https://github.com/o/r/pull/21) Recap on merge and archive cards
- **Backlog task:** TASK-77
- **Contract:** OpenSpec change `recap-merge-archive-cards`

Both end-of-task cards now show what the task did and its backlog changes.
- TASK-77 -> In Progress; Done after merge
- TASK-80 archived after merge as a duplicate of TASK-77
```

Titles and names are put in as plain text. No escaping: they come from the lead and from the repository's own pull request.

### 4. Merge card

- `refreshMergeReady` asks `gh pr view --json number,title,url,state,isDraft,mergeable,statusCheckRollup`. `MergeReadiness.number` is replaced by `pr?: PullRequest`, set from `readPullRequest(result.stdout)` when `gh` exits 0. The private `prNumber` in `merge-ready.ts` is removed.
- In the monitor `agent_settled` handler, `ready && pr && ...` replaces `ready && number !== undefined && ...`, and the call becomes `offerMerge(ctx, pr, recapBody(readState(place.checkout.root) ?? state, pr))`. The state is read again because `refreshMergeReady` may have written `mergeReady`.
- `offerMerge(ctx, pr: PullRequest, body: string)` calls `ctx.ui.select(questionTitle(`PR #${pr.number} is ready. Merge it?`, body), ["Merge", "Not yet"], { signal })`. The `merge-approved` message is unchanged and still names `PR #<n>`.
- `questionTitle` with an empty body gives the heading plus a blank line; `splitQuestionTitle` trims it, so the card shows no body. This case happens only for state without a task name.

### 5. Archive card

In the archive `agent_settled` handler, after `archiveCardOpen = true` and before `ctx.ui.select`:

```ts
const pr = state.outcome === undefined ? await viewPullRequest(root) : undefined;
const latest = readState(root) ?? state;
void ctx.ui.select(questionTitle(ARCHIVE_QUESTION, recapBody(latest, pr)), [ARCHIVE_OPTION, KEEP_OPTION])
```

`viewPullRequest(root)` is a small function in `extensions/lifecycle.ts`: it runs `nodeExec("gh", ["pr", "view", "--json", "number,title,url"], { cwd: root, timeoutMs: 30_000 })` and returns `readPullRequest(stdout)` when the exit code is 0, otherwise undefined. A completed or closed task makes no `gh` call: such a task often has no pull request, and a closed one is not what is being archived. `archiveCardOpen` is set before the `await`, so a second settle during the `gh` call shows no second card. The "Keep open" branch keeps writing `archiveOffer: "kept"` as today.

### 6. Lead instructions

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
- The archive card for a merged task waits for one `gh` call (up to 30 s on a hung network). The merge card already waits for the same kind of call.
- The lead may write a poor recap. The facts part is always correct because the plugin builds it.
- If the lead refreshes the summary at done while the archive card is open, the open card keeps the old text. The next card shows the new text. This is accepted.
