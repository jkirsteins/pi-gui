## 1. Done after an early merge

- [x] 1.1 Write `plugins/lifecycle/test/lifecycle-early-merge.test.ts` with the two tests named in the spec (setup in design.md, "Tests"). Run them. The merged test fails today with "Cannot go from review to done" (and from pr with "Cannot go from pr to done"). The not-merged test passes today.
- [x] 1.2 Change `setStage` in `plugins/lifecycle/extensions/lifecycle.ts` as design decision 1 says. Run the two tests and the whole lifecycle suite (`npm test` in `plugins/lifecycle`). Commit with the OpenSpec change and push.

## Review fix round 1

- [x] R1.1 (accepted, rule 3) Make the merged test prove that Done waits for the user's answer on the Done card. Test-only change, in `plugins/lifecycle/test/lifecycle-early-merge.test.ts`. No product code changes. The scenario text and its `Verified by` command stay the same.
  1. Import the type: change the state import to `import { readState, writeState, type TaskState } from "../src/state.ts";`.
  2. Give `setUp` a third parameter: `async function setUp(stage: Stage, prState: string, answer: string | null = "Done, keep open")`. In `ui.select`, replace `return "Done, keep open";` with `return answer ?? undefined;`. Use `null`, not `undefined`, for a closed card: passing `undefined` would pick up the default.
  3. In the test "a task in review or pr whose pull request is merged ends as merged", at the start of the loop body for each `stage` (before the existing `const t = await setUp(stage, "MERGED");`), add a closed-card case with its own setup and its own `try`/`finally { declined.done(); }`:
     ```ts
     const declined = await setUp(stage, "MERGED", null);
     try {
       const before = readState(declined.wt);
       const reply = await declined.call();
       assert.equal(declined.titles.length, 1, stage);
       assert.match(reply, /The user did not approve moving the task to done\./, stage);
       const { gateTries: _tries, ...after } = readState(declined.wt) ?? ({} as TaskState);
       assert.deepEqual(after, before, stage);
       assert.equal(declined.executed.length, 0, stage);
       assert.equal(
         declined.emitted.filter((e) => e.channel === "pi-gui:task-done").length,
         0,
         stage,
       );
     } finally {
       declined.done();
     }
     ```
     `gateTries` is left out because `setStage` records a gate try even when the card is declined. The existing approved-card assertions stay as they are.
  4. Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-early-merge.test.ts "a task in review or pr whose pull request is merged ends as merged"` and `node --test plugins/lifecycle/test/lifecycle-early-merge.test.ts`. Both exit 0.
  5. Why it fails without a working approval: the designer's spike (in `/tmp/early-merge-spike`) made `setStage` ignore a closed Done card when the stage is review or pr. The same assertions then failed with `error: 'review'` on the reply match, because the task went to done. On the real code they pass.
  6. Tick R1.1, commit and push.
