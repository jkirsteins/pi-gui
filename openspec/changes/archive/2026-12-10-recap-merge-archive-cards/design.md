## Context

The lifecycle plugin (`plugins/lifecycle`) shows two cards at the end of a task:

- The merge card, from `offerMerge` in `extensions/lifecycle.ts`, when a lead in monitor settles and `refreshMergeReady` (`src/merge-ready.ts`) finds the pull request ready.
- The archive card, from the archive `agent_settled` handler in `extensions/lifecycle.ts`, when `shouldOfferArchive` (`src/archive-offer.ts`) says yes.

`questionTitle(question, context)` in `src/ask.ts` puts a markdown body under a card heading: the first line is the heading and the rest is the body. `ask_user` already uses it. Both cards reuse it.

The app already tracks each task worktree's pull requests (`apps/desktop/electron/pull-requests/pull-request-owner.ts`, `PullRequestRecord` in `apps/desktop/contracts/pull-requests.ts`). The plugin and the app already talk over pi's extension event bus (`pi.events`): the plugin emits `pi-gui:archive-task`, `pi-gui:task-done` and `pi-gui:notifications-muted`, and the app's orchestration extension (`apps/desktop/electron/orchestration/orchestration-runtime.ts`) handles them. This change adds one event the other way, `pi-gui:pull-requests`, so the cards show the pull request the app knows, with no `gh` call.

PR #73 first built a larger version: a facts layer built by the plugin, pull request facts fetched from `gh` for the cards, strict summary rules and a gate-free refresh. Two review rounds found 12 blocking findings, almost all in those extra pieces. The user chose to cut them. The "Simplification" section below says what the implementer removes, changes and keeps in the code already on the branch.

## Checked assumptions

1. **The app draws a multi-line select title as a heading plus a body. No app change is needed.**
   - `packages/pi-sdk-driver/src/session-supervisor.ts` passes the select title to the app unchanged.
   - `apps/desktop/contracts/question-dialogs.ts` `splitQuestionTitle` splits it at the first line, and `question-card.tsx` draws the rest with `MessageMarkdown` in a scrollable body.
   - The card's region name and the notification use the first line only, so the locators in `merge-card.spec.ts` and `archive-finished-task.spec.ts` keep matching.
2. **Same-stage `set_stage` calls before this PR.** I ran the base commit `68c02269` in a scratch copy outside the worktree, with a fake `gh` that logs its calls and exits 1:
   - At monitor, `{ stage: "monitor" }` succeeded with no `gh` call.
   - At done with no outcome, `{ stage: "done" }` succeeded with no `gh` call.
   - At done with outcome completed, repeating `outcome: "completed"` needed a `reason`, ran the close gate and was refused.
   - Dropping the outcome ran the merged gate and was refused.
     So a plain same-stage call is already gate-free at monitor and at a merged done. A refresh at done with an outcome runs the close gate; that is existing behaviour and stays.
3. **The app-to-plugin push over the real bus.** Spike `/tmp/recap-spike/bus/spike.mjs`, outside the worktree.
   - **Setup:** a real pi `AgentSession` from `createAgentSession`, with a `DefaultResourceLoader` given one `createEventBus()`, as `packages/pi-sdk-driver/src/desktop-extension-bridge.ts` does for each session. Three inline extensions: a scripted provider; a stand-in for the app's extension, which waits 30 ms for a fake `callMain` and then emits `pi-gui:pull-requests` with its session id; and a stand-in for the plugin, which keeps the latest list for its own session and reads it in `agent_settled`.
   - **The bus works:** a push reaches the other extension. `EventBus.emit` is a plain `EventEmitter.emit`, so the listener has stored the list before `emit` returns. A push for another session id was ignored.
   - **Push at `agent_start` is too late:** the push started there landed after `agent_settled` in a short run. The card would read the previous list.
   - **Push at `agent_end` works:** pi awaits `agent_end` handlers before it emits `agent_settled`. A push awaited in the app extension's `agent_end` handler landed before the settle in both runs, 1 ms before the plugin read it.
   - **Waiting is bounded:** this push delays the settle by one `callMain` round trip. `callMain` takes an abort signal (`packages/pi-sdk-driver/src/process/runtime-host.ts`), so the app extension caps the wait with `AbortSignal.timeout(2_000)`.
   - **Why not a push when records change:** that needs a new path from main into a given session's bus. Main's `PullRequestOwner.onChanged` names no folder, and the bus lives inside the session's resource loader in the runtime process. The pull from main at session start and at each run's end, then a push on the bus, reuses `callMain` and the bus as they are.
4. **Main already has the list in memory.** `PullRequestOwner.pullRequestsFor(workspace.path)` returns the records, `[]` when the app is sure there is none, and `undefined` when it does not know. `store.findSessionRefByCwdAndSessionId` resolves the calling thread, as the other orchestration calls do.
5. **Playwright fails on an unknown test name.** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-bridges.spec.ts -g "no such test name zzz"` exited 1, so the desktop unit check below fails until its test exists.
6. **Backlog.md** (1.57.4, read through its MCP server):
   - The statuses are To Do, In Progress and Done; there is no "Won't Do" status.
   - `task_archive` is the tool for cancelled or duplicate work, and `task_restore` undoes it.
   - Archived tasks are read-only, so comments and notes go on first.

## Decisions

1. **`summary` in `set_stage`.** It is added to the schema after `reason`. Its description: 'Recap for the user, shown under the pull request link on the merge card (stage "monitor") and the archive card (stage "done"): what was achieved, the backlog task, and every backlog change. Markdown, at most 800 characters. Required when entering monitor and when entering done. Any call with a summary replaces the stored one.' It must not contain the word "confirm".
   - The checks go in `setStage` right after the `if (!next.taskName)` check:

     ```ts
     const SUMMARY_LIMIT = 800; // module constant in extensions/lifecycle.ts
     const summary = typeof input.summary === "string" ? input.summary.trim() : "";
     const entering = (target === "monitor" || target === "done") && target !== current.stage;
     if (entering && !summary)
       return text(
         `Stage "${target}" needs a "summary": what was achieved, the backlog task and the backlog changes. The task state is unchanged.`,
       );
     if (summary.length > SUMMARY_LIMIT)
       return text(
         `The summary is ${summary.length} characters long; the limit is ${SUMMARY_LIMIT}. The task state is unchanged.`,
       );
     if (summary) next.summary = summary;
     ```

   - Nothing else in `setStage` changes for the summary.
2. **State.** `TaskState` has `summary?: string`, and `readState` keeps it when it is a string.
3. **Cards.** A new file `plugins/lifecycle/src/card-body.ts`:

   ```ts
   export const PULL_REQUESTS_EVENT = "pi-gui:pull-requests";

   export interface PullRequestLink {
     readonly number: number;
     readonly url: string;
   }

   const GITHUB_URL = /^https:\/\/github\.com\/[^\s()<>\\]+$/;

   /** The pull requests in an app push for `sessionId`; undefined for another thread or no list. */
   export function pushedPullRequests(
     data: unknown,
     sessionId: string,
   ): PullRequestLink[] | undefined;

   /** A card's body: the task's pull request as a link, then the summary. Empty when both are missing. */
   export function cardBody(
     pullRequests: readonly PullRequestLink[],
     summary: string | undefined,
     number?: number,
   ): string;
   ```

   - `pushedPullRequests` returns undefined unless `data.sessionId === sessionId` and `data.pullRequests` is an array. It keeps the items whose `number` is a positive integer and whose `url` matches `GITHUB_URL`, as `{ number, url }`.
   - `cardBody` picks the item whose number equals `number` when `number` is given. Without `number`, it picks the item with the highest number. It returns the line `[#<number>](<url>)` for that item and the trimmed summary, leaves out whichever is missing, and joins them with a blank line.
   - In `extensions/lifecycle.ts`:
     - `let pushedPrs: PullRequestLink[] = []`, and `let ownSessionId: string | undefined`, set in `session_start` from `ctx.sessionManager.getSessionId()`.
     - When the plugin loads, `pi.events.on(PULL_REQUESTS_EVENT, (data) => { const list = ownSessionId ? pushedPullRequests(data, ownSessionId) : undefined; if (list) pushedPrs = list; })`.
     - Both cards build their title as `body ? questionTitle(heading, body) : heading`.
     - The merge card: `heading` is `PR #${number} is ready. Merge it?`, and `body` is `cardBody(pushedPrs, latest.summary, number)`. `latest` is the state the monitor `agent_settled` handler reads again after `refreshMergeReady`.
     - The archive card: `heading` is `ARCHIVE_QUESTION`, and `body` is `cardBody(pushedPrs, state.summary)`, from the `state` that `shouldOfferArchive` was given.
     - Nothing is awaited between reading and `select`, and no `gh` is called.
   - Without the app (plain pi), nothing is pushed, so the cards show the summary alone.
   - The summary is trusted markdown and is not escaped. The pull request link carries no title, so nothing in it needs escaping.

4. **Readiness check** (`refreshMergeReady`):
   - It asks `gh pr view --json number,state,isDraft,mergeable,statusCheckRollup`, as before this PR, and returns `number` as before this PR.
   - After `gh` returns, it reads the state again as `latest`.
   - If `latest.stage !== "monitor"`, it returns `{ name: sessionName("lead", latest.taskName ?? task, latest.stage, latest.backlogTask, latest.mergeReady, latest.outcome), ready: false }` and writes nothing.
   - Otherwise it writes `mergeReady` on top of `latest` and builds the name from `latest.taskName ?? task`.
5. **Lead prompt.** In `prompts/lead.md`, `## Monitor`, the summary bullet becomes exactly:

   ```
   - The `summary` you pass to `set_stage` when entering monitor and done is the recap the user reads under the merge and archive cards, at most 800 characters. The card already shows the pull request, so do not repeat it. The summary holds what was achieved, in one or two sentences; the backlog task, if any; and one line per backlog change, for example `TASK-77 -> Done`, `TASK-80 archived as a duplicate of TASK-77`, `TASK-91 filed: <title>`, or "No backlog changes." if there are none. At monitor, also list the backlog changes that follow the merge. If something changes, update it with another `set_stage` call at the current stage with the new `summary`; at done with an outcome, pass that outcome and a `reason` again.
   ```

   The Review, Monitor (done call) and Ending without merging sentences that say "and a `summary`" stay as they are. `prompts/lead-backlog.md` stays as it is.

6. **App side.** The app pushes; the plugin never asks.
   - `apps/desktop/electron/orchestration/orchestration-runtime.ts`:
     - Export `pullRequestsEvent = "pi-gui:pull-requests"`.
     - Add to `OrchestrationRuntimeBridge`: `readonly pullRequests: (ctx: ExtensionContext, signal: AbortSignal) => Promise<readonly PullRequestRecord[] | undefined>;`
     - In `createOrchestrationRuntimeExtension`:

       ```ts
       const pushPullRequests = async (ctx: ExtensionContext): Promise<void> => {
         try {
           const pullRequests = await bridge.pullRequests(ctx, AbortSignal.timeout(2_000));
           if (pullRequests)
             pi.events.emit(pullRequestsEvent, {
               sessionId: ctx.sessionManager.getSessionId(),
               pullRequests,
             });
         } catch {
           // No list: the cards show no pull request line.
         }
       };
       ```

     - Call `void pushPullRequests(ctx)` in the existing `session_start` handler.
     - Add `pi.on("agent_end", (_event, ctx) => pushPullRequests(ctx))`. pi awaits it before `agent_settled`.
   - `apps/desktop/electron/runtime/runtime-bridges.ts`:
     - `CallMain` becomes `(method: string, params: unknown[], options?: { signal?: AbortSignal }) => Promise<unknown>`. `services.callMain` already takes these options.
     - `createRuntimeOrchestrationBridge` adds `pullRequests: (ctx, signal) => callMain("orchestration.pullRequests", [callerThreadOf(ctx)], { signal }) as never`.
     - `createOrchestrationHostHandlers` adds `"orchestration.pullRequests": ([caller]) => bridge.pullRequests(contextOf(caller as CallerThread), new AbortController().signal)`.
   - `apps/desktop/electron/main.ts`, `createStoreBackedOrchestrationRuntimeBridge`: `pullRequests: async (ctx) => { await store.initialize(); return store.pullRequestsForSession(sessionRefFromExtensionContext(ctx)); }`.
   - `apps/desktop/electron/application/app-store.ts`: `pullRequestsForSession(ref: SessionRef): readonly PullRequestRecord[] | undefined`. It finds the workspace with `ref.workspaceId` in `this.state.workspaces` and returns `this.pullRequests.pullRequestsFor(workspace.path)`, or undefined when there is no such workspace.
   - Any other object typed `OrchestrationRuntimeBridge`, in source or tests, gets a `pullRequests` member that resolves `undefined`.
   - `merge-ready.ts` does not use the link; that is out of scope.

## Simplification

What the implementer does to the code on the branch (head `9749c180`).

**Remove**

- `plugins/lifecycle/src/recap.ts` and `plugins/lifecycle/test/recap.test.ts`.
- In `src/gates.ts`: `MergedGate`, the `recap.ts` import, and the extra `--json` fields. `merged()` goes back to its base form: `Promise<GateResult>`, `gh pr view --json state`.
- In `src/state.ts`: `pullRequest`, `toPullRequest` and the `recap.ts` import.
- In `src/merge-ready.ts`: `title,url` in the `--json` fields, `readPullRequest`, and the `pr` field of `MergeReadiness`. Bring back the base `prNumber` helper and the `number?: number` field.
- In `extensions/lifecycle.ts`:
  - the `recap.ts` import, `MergedGate`, `recapBody` and the `PullRequest` type;
  - every `next.pullRequest` line;
  - the "Repeating the stored outcome at done only refreshes the summary" block. The `closing` branch goes back to its base form: the reason is required, then `closable`, then the abort check, then `next.outcome = input.outcome; endingReason = reason;`;
  - the "goes only with stage monitor or done" refusal.
  - `scriptGate` returns `Promise<GateResult | undefined>` again. The `reason` description goes back to "Why the task ended without merging. Required with an outcome."
- Tests:
  - `lifecycle-close.test.ts`: "entering done as merged stores the pull request". Drop the `number`, `title` and `url` fields from `GhReply` if nothing else uses them.
  - `lifecycle-merge-card.test.ts`: the `gh` argument assertions of the old recap test.
  - `archive-offer.test.ts`: the `pullRequest` option of `startThread`.

**Change**

- `setStage` summary checks and the `summary` description: Decision 1. `SUMMARY_LIMIT` replaces `RECAP_LIMIT`.
- The cards: Decision 3. `offerMerge(ctx, number: number, body: string)`. New `src/card-body.ts`, and the plugin's listener for `pi-gui:pull-requests`.
- `refreshMergeReady`: Decision 4. The one new behaviour is the name from `latest.taskName ?? task`, which closes the open finding at review log line 22.
- `prompts/lead.md` summary bullet: Decision 5.
- Plugin test fakes: every fake `pi` that loads the plugin needs `events.on`, because the plugin registers its listener when it loads. Add `on: () => () => {}` where it is missing. The merge card and archive tests use a small map-based bus whose `emit` calls the listeners.
- Tests, each named as its scenario's "Verified by" line:
  - `lifecycle-close.test.ts`:
    - Rename "a summary is stored at done and replaced at the current stage" to "a summary is stored when entering done and replaced by a later call", and rewrite it to that scenario.
    - Rename "a missing, blank, too long or misplaced summary is refused" to "a missing, blank or too long summary is refused when entering monitor or done", and rewrite it to that scenario.
  - `lifecycle-merge-card.test.ts`: replace "the merge card shows the pull request, the task facts and the summary" with "the merge card shows the pull request link and the summary".
  - `archive-offer.test.ts`: replace "the archive card shows how the task ended, its facts and the summary" with "the archive card shows the pull request link and the summary". Compare with the string literal, not `ARCHIVE_QUESTION`.
  - `merge-ready.test.ts`:
    - In "the readiness check drops its result when the task left monitor", the done case saves task name "renamed task" and expects "[Merged] renamed task". This is the reviewer's rename case. It fails on the branch code, which names "[Merged] ship it".
    - "merge readiness is refreshed only in monitor" reads `.number` again.
  - `prompts.test.ts`: "the lead passes a short summary at monitor and done" checks the scenario's words. It drops "at the current stage" and "the same `outcome`".

**Add on the app side**

- Decision 6: `pullRequestsEvent`, `OrchestrationRuntimeBridge.pullRequests`, and the session start and `agent_end` pushes in `orchestration-runtime.ts`. Also `CallMain` options, the runtime bridge and the host handler in `runtime-bridges.ts`, the main bridge member in `main.ts`, and `AppStore.pullRequestsForSession`.
- New `apps/desktop/tests/unit/pull-request-push.spec.ts`, with the test "the orchestration extension pushes the thread's pull requests". Its fake `pi` uses pi's `createEventBus` for `events`, collects `on` handlers by event name, and calls them directly.
- In `apps/desktop/tests/core/merge-card.spec.ts`, add the test "the merge card shows the pull request the app tracks":
  - Seed the task state with `summary: "Ships it."`.
  - Make the fake `gh` answer `case "$*" in "pr list"*) <list> ;; *) <ready pull request> ;; esac`, with the list from the scenario. The existing tests keep passing with this `gh`.
  - Poll the lead's `pullRequests` the way `task-pull-requests.spec.ts` does, send one message, wait for the reply, then check the card body's link (`getByRole("link", { name: "#21" })` with that `href`) and the text "Ships it.".

**Keep as is**

- `prompts/lead-backlog.md`, the `add("lead-backlog")` line, and the test "the lead keeps the backlog in step with the task".
- The re-read in `refreshMergeReady`, the dropped result when the task left monitor, and the test "the readiness check keeps a summary written while it runs".
- `summary` in task state, the `summary` passed by `test/task-done.test.ts` and by `apps/desktop/tests/core/task-done-stand-down.spec.ts`, and the wrong-stage case without a summary in "ending without merging is refused when it does not apply".
- The four existing merge card scenarios in `task-stages`.

**Removed from the contract** (these were ADDED in this change and never reached `openspec/specs`, so they are deleted from the delta, not marked REMOVED):

- task-recap: "The recap body lists the known facts, then the summary" with both its scenarios, and "Entering done as merged stores the pull request".
- task-stages: the MODIFIED copy of "Ending without merging is refused where it does not apply". The main spec stays as it is.
- The archive scenario's checks for endings, the stored pull request, and the PR title.
- The merge card scenario's check of the readiness call's `--json` fields.
- The summary scenarios' refusal of a summary at other stages and the gate-free refresh at done with an outcome.

## Risks

- The lead can write a poor recap. The pull request line comes from the app, not from the lead.
- **The pull request line can be missing or late.** It is missing in plain pi, when the orchestration built-in is turned off, or when the app has not yet learned the pull request. The list is fetched at session start and at the end of each run, so a card shows what main knew at the end of the run that raised it. A pull request's number and URL never change, so an older list is still correct.
- The end-of-run push delays the settle by one `callMain` round trip, at most 2 seconds.
- If the lead updates the summary while a card is open, the open card keeps the old text, and the next card shows the new text.
