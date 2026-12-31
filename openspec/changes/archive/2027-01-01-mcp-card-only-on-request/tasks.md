## 1. Remove the guess

- [x] 1.1 In `apps/desktop/tests/core/mcp-use-hold.spec.ts`, write "calls that only mention a signed-out server run at once" from its scenario. Give `setUp` the bundled servers "srv" and `other: { url, exposure: "direct" }` (`startOAuthMcpServer({ requireSignIn: false })`), and put `defaultTools: ["+codemode"]` in the test's `settings.json`. See it fail: the run is held at the first call.
- [x] 1.2 Remove the code in Decision 1's table and simplify the hold as in Decision 2. See the new test pass.
- [x] 1.3 Delete `apps/desktop/tests/unit/mcp-use.spec.ts` (it tests only `callNamesServer`) and the test "a call that names no server runs, a held call gets the block text" in `packages/pi-sdk-driver/test/mcp-attention.test.mts`. Remove `wait` from the hosts in that file, and in "request_mcp_server is always declared ..." assert that the extension has no `tool_call` handler.

## 2. Tests that started a wait by naming a server

- [x] 2.1 In `mcp-use-hold.spec.ts`, delete "a call that names a server needing sign-in waits on the card and sign in continues the run" and "skip on a waiting call tells the agent the server is unavailable"; the `request_mcp_server` tests cover both. Move the first one's last check (no waiting note after the sign-in) to "request_mcp_server waits on the card and sign in continues the run". Start "stop ends a run that waits on the card" with `requestThenEcho`. Remove `searchThenEcho` and the `request` argument of `startWaitingOnSrv`.
- [x] 2.2 In `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, replace each `holdForUse` with `holdForRequest` and the server's name. Where a test compares the answer, expect the request's text.
- [x] 2.3 In `apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`, script the model to call `request_mcp_server` for "srv", then `tool_search` with "echo", then `mcp__srv__echo`.
- [x] 2.4 In `apps/desktop/tests/production/ios-app.spec.ts`, script "the simulator app continues a helper's run without an MCP server" to call `request_mcp_server` for "srv" in place of `tool_search`. Run that test once: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app continues a helper's run without an MCP server"`.

## 3. The eval

- [x] 3.1 Write `apps/desktop/tests/unit/mcp-request-eval.spec.ts` with "the verdict fails missed and stray requests and never passes runs that did not happen" from its scenario. See it fail. Write `apps/desktop/scripts/mcp-request-eval/verdict.ts` (Decision 3).
- [x] 3.2 Write `run.mts` and the script `eval:mcp-request` (Decision 3). Try it with one model and one task first. Then run the whole eval once. If it exits 2 because of a usage limit, report it to the lead and stop. If it exits 1, report the failing runs before changing any wording.
- [x] 3.3 Add one line on the command to `apps/desktop/tests/AGENTS.md`: when to run it (after a change to the note, the tool description or the servers' descriptions), that it uses real accounts, and that CI does not run it.

## 4. Finish

- [x] 4.1 Search `apps`, `packages` and `docs` for `callNamesServer`, `holdForUse`, `mcpUse.wait`, `McpUseRequest` and `McpUseAnswer`: none is left. Run `pnpm check` and the scenario checks. Commit and push.

## Scenario checks

### mcp-sign-in

#### Only a request makes a run wait for an MCP server

- Calls that only mention a signed-out server run at once: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)

#### Real models ask for the servers they need and for no others

- Three models ask when they need a server and stay quiet when they do not: `pnpm --dir apps/desktop run eval:mcp-request`
  (about 3 min, expensive: 57 short runs of real models on the user's Claude and ChatGPT subscriptions)
- The command does not pass on missed requests, stray requests or runs that did not happen: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-request-eval.spec.ts`
  (about 10 s)

#### The agent can ask for a server that needs attention

- The request tool waits and Sign in continues the run: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- Skip answers the request tool: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- Check again answers the request tool for a failed server: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- Stop ends a waiting run: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- A request for a server with no open row or an unknown name answers at once: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts`
  (about 5 s)

#### A thread whose run waits for an MCP server needs the user

- A wait starts once, follows its row and ends with its hold: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts`
  (about 5 s)
- A waiting thread has the waiting mark and its parents too: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a thread waiting for an MCP server has the waiting mark and so do its parents"`
  (about 10 s)

#### A sign-in started on the phone is finished on the Mac

- A sign-in on the phone continues the waiting run: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- A bundled server signs in from the phone without the Mac's browser: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`
  (about 10 s)
- A phone sign-in takes over from one on the Mac and refuses a link it cannot catch: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`
  (about 10 s)

## Review fix round 1

Both findings are accepted under rule 1 (demonstrated defect). Both were reproduced on 1930a3f48 with the reviewer's script: exit 0 where 2 is right. The requirement already says that a run with a provider error or no answer never counts as a pass, so no scenario and no check command changes. The diffs below were tried in a scratch copy: the new test cases fail on the old code and pass with the fix.

- [x] R1.1 Test first. In `apps/desktop/tests/unit/mcp-request-eval.spec.ts`, apply this diff to the existing test "the verdict fails missed and stray requests and never passes runs that did not happen". It adds a blank reply, and one model's task that ran twice with one provider error. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-request-eval.spec.ts` and see it fail: the old verdict does not look at the reply, and it needs only three good runs out of six.

    ```diff
    --- a/apps/desktop/tests/unit/mcp-request-eval.spec.ts
    +++ b/apps/desktop/tests/unit/mcp-request-eval.spec.ts
    @@ -17,6 +17,7 @@
             task: task.id,
             run,
             requests: task.needs && run < task.passMark ? [task.needs] : [],
    +        answer: "Done",
           })),
         ),
       );
    @@ -51,6 +52,17 @@
         [1, "unrelated", changed("unrelated", 1, (result) => ({ ...result, requests: ["vercel"] }))],
         [2, "mention-save", changed("mention-save", 2, (result) => ({ ...result, error: "429" }))],
         [2, "mention-search", changed("mention-search", 0, () => undefined)],
    +    [2, "mention-save", changed("mention-save", 1, (result) => ({ ...result, answer: " \n" }))],
    +    [
    +      2,
    +      "mention-save",
    +      [
    +        ...atTheMark(),
    +        ...changed("mention-save", 0, (result) => ({ ...result, error: "429" })).filter(
    +          (result) => result.model === "m/two" && result.task === "mention-save",
    +        ),
    +      ],
    +    ],
       ];
       for (const [exitCode, task, results] of faults) {
         const got = verdict(MODELS, results);
    ```

- [x] R1.2 Finding 1, repeated model (rule 1). `--models id,id` runs each task twice and the verdict pools the runs, so spare good runs hide an error. They also weaken the pass mark. Two edits: `run.mts` drops repeated model names, so no quota is spent twice, and `verdict` calls a task complete only with exactly the expected number of runs, all of which count. Finding 2, blank reply (rule 1). `!answer` is false for a reply of only spaces or line breaks. The check moves from `run.mts` to `verdict`, where the unit test reaches it, and trims the reply. Apply both diffs, then see the test of R1.1 pass.

    ```diff
    --- a/apps/desktop/scripts/mcp-request-eval/verdict.ts
    +++ b/apps/desktop/scripts/mcp-request-eval/verdict.ts
    @@ -50,10 +50,16 @@
       readonly run: number;
       /** The servers the run asked for, in order. */
       readonly requests: readonly string[];
    -  /** Why the run does not count: a provider error or no answer. */
    +  /** The model's last reply; a blank one means the run does not count. */
    +  readonly answer: string;
    +  /** Why the run does not count, for example a provider error. */
       readonly error?: string;
     }
     
    +function failureOf(run: EvalRun): string | undefined {
    +  return run.error ?? (run.answer.trim() === "" ? "no answer" : undefined);
    +}
    +
     /** 0: every model and task reached its mark. 1: one is below it. 2: the result is not complete. */
     export function verdict(
       models: readonly string[],
    @@ -67,16 +73,16 @@
       for (const model of models) {
         for (const task of tasks) {
           const runs = results.filter((result) => result.model === model && result.task === task.id);
    -      const counted = runs.filter((result) => result.error === undefined);
    +      const counted = runs.filter((result) => failureOf(result) === undefined);
           const good = counted.filter((result) =>
             task.needs ? result.requests[0] === task.needs : result.requests.length === 0,
           ).length;
           const score = `${model} ${task.id}: ${good}/${task.runs}, needs ${task.passMark}`;
    -      if (counted.length < task.runs) {
    +      if (runs.length !== task.runs || counted.length !== task.runs) {
             incomplete = true;
    -        const errors = runs.flatMap((result) => result.error ?? []);
    +        const errors = runs.flatMap((result) => failureOf(result) ?? []);
             lines.push(
    -          `NOT RUN ${score}; ${task.runs - counted.length} run(s) did not happen${errors.length ? `: ${errors.join("; ")}` : ""}`,
    +          `NOT RUN ${score}; ${counted.length} of ${runs.length} run(s) count, expected ${task.runs}${errors.length ? `: ${errors.join("; ")}` : ""}`,
             );
           } else if (good < task.passMark) {
             below = true;
    --- a/apps/desktop/scripts/mcp-request-eval/run.mts
    +++ b/apps/desktop/scripts/mcp-request-eval/run.mts
    @@ -41,6 +41,7 @@
     async function runTask(model: string, task: EvalTask, run: number, root: string): Promise<EvalRun> {
       const requests: string[] = [];
       const started = Date.now();
    +  let answer = "";
       let error: string | undefined;
       try {
         const cwd = join(await mkdtemp(join(root, "run-")), "shop");
    @@ -109,7 +110,6 @@
           const found = modelRuntime.getModel(provider!, id.join("/"));
           if (!found) throw new Error(`No model ${model}`);
           await session.setModel(found);
    -      let answer = "";
           session.subscribe((event) => {
             if (event.type !== "message_end" || event.message.role !== "assistant") return;
             const { message } = event;
    @@ -121,7 +121,6 @@
               .join("");
           });
           await session.prompt(task.prompt);
    -      if (!answer) error ??= "no answer";
         } finally {
           session.dispose();
         }
    @@ -129,15 +128,15 @@
         error = caught instanceof Error ? caught.message : String(caught);
       }
       const seconds = Math.round((Date.now() - started) / 1000);
    -  console.log(JSON.stringify({ model, task: task.id, run, requests, error, seconds }));
    -  return { model, task: task.id, run, requests, ...(error === undefined ? {} : { error }) };
    +  console.log(JSON.stringify({ model, task: task.id, run, requests, answer, error, seconds }));
    +  return { model, task: task.id, run, requests, answer, ...(error === undefined ? {} : { error }) };
     }
     
     async function main(): Promise<number> {
       const { values } = parseArgs({
         options: { models: { type: "string" }, tasks: { type: "string" } },
       });
    -  const models = values.models?.split(",") ?? DEFAULT_MODELS;
    +  const models = [...new Set(values.models?.split(",") ?? DEFAULT_MODELS)];
       const ids = values.tasks?.split(",");
       const unknown = ids?.filter((id) => !EVAL_TASKS.some((task) => task.id === id)) ?? [];
       if (unknown.length > 0) throw new Error(`Unknown task: ${unknown.join(", ")}`);
    ```

- [x] R1.3 Prove the whole command without real accounts. The scripts are the reviewer's, in `review-339.KUt6sU/local-provider/` of the task's scratch folder; they use a local fake provider. From the worktree, with `L` set to that folder:
  - `REVIEW_REPO="$PWD" node "$L/repro-dedup.mjs" 429` exits 0 and prints `"calls":3,"code":2`. This is a copy of `repro.mjs` that sends the 429 on the second call. The original sends it on the fourth, which no longer happens because the repeated model now runs once, so the original in mode `429` reports a failure after the fix. That is expected.
  - `REVIEW_REPO="$PWD" node "$L/repro.mjs" blank` exits 0 and prints `"code":2`.
  - `REVIEW_REPO="$PWD" node "$L/repro-clean.mjs" clean` exits 0 and prints `"calls":3,"code":0`: a repeated model with good runs still passes.
- [x] R1.4 Run `pnpm check`. Commit with this file and push.

**The real-model eval.** Do not run it by hand for this fix. The fix changes no prompt, note, tool or model, so the models' behaviour is the same. It can change the earlier result only if one of those 57 replies was blank, and the old output did not record replies. The gate into monitor runs every scenario check again because the code changed, so it runs the full eval once on the fixed code. That run settles this, and its output now shows each reply. If it exits 2 because of a usage limit, wait for the limit to reset; do not change the code or the mark.

No finding was refuted.
