# Tasks

Run `pnpm install` in the worktree first. Without it, `prompts.test.ts` and two other files fail on a missing `marked` package. All paths below are under `plugins/lifecycle/`. `design.md` gives the exact reply texts, the card and the section heading.

## 1. Plugin: confirm the understanding when leaving discuss

- [ ] 1.1 Write `test/understanding.test.ts` first with the three `task-stages` tests and the designer test named in the specs. Use `harness()` from `test/support/harness.ts`: `selected` records each `select` card with its title, options and options object; the `select` option picks the answer; `hasUI: false` gives a thread with no UI; `role: "designer"` with `beforeAgentStart()` gives the designer's system prompt; `state()` reads the task state. For "unchanged" compare the bytes of `.pi-gui/bundled-plugins/lifecycle/state.json` before and after. Confirm the tests fail on the current code.
- [ ] 1.2 In `src/state.ts`, add `understanding?: string` to `TaskState`, and keep it in `readState` when the raw value is a string, like `summary`.
- [ ] 1.3 In `setStage` in `extensions/lifecycle.ts`, add `understanding?: unknown` to the parameter type. After the `transitionError` and reopen-reason checks and before `if (forward)`, compute `leavingDiscuss = forward && current.stage === "discuss" && target === "design"` and the trimmed `understanding`. Refuse a missing one, then a thread with `ctx.hasUI` false, with the replies from `design.md`.
- [ ] 1.4 In the `forward` branch, right after the backlog task card block, show the understanding card when `leavingDiscuss`: `ctx.ui.select(questionTitle("Does this capture what you want?", understanding), ["Yes, that's right", "No, needs changes"], { signal })`. On "Yes, that's right" set `next.understanding` and push `The user confirmed the understanding.` to `report`. On anything else: if this call set `next.backlogOffer = "declined"` and `current.backlogOffer` was not `"declined"`, and the run was not stopped, and a fresh `stateOf(place)` still matches `current` in `stage`, `kind`, `change`, `backlogTask` and `approvedSpec`, write `{ ...current, backlogOffer: "declined" }`. Then return the not-confirmed reply from `design.md` after the report lines.
- [ ] 1.5 Add `understanding` to the `set_stage` tool's parameters: a string, described as `Required when moving from discuss to design: your understanding summary, in markdown. The user confirms it on a card; only a yes moves the task to design, and the plugin gives the confirmed text to the designer.`
- [ ] 1.6 In `before_agent_start`, right after `add(assignment.role)`, push the section from `design.md` when the role is designer and `state.understanding` is set. Put the stored text in unchanged.
- [ ] 1.7 Run the four `understanding.test.ts` scenario commands. All must pass.

## 2. Backlog card order

- [ ] 2.1 In `test/backlog-offer.test.ts`, pass an `understanding` (any short markdown) in every `set_stage` call with `stage: "design"`. Give `load()` a fourth argument `understandingAnswers: (string | undefined)[] = []`. In its `select` stub, record every card in `cards` as today; for a card whose title starts with `Does this capture what you want?`, return `understandingAnswers.shift()` when that list is not empty and `"Yes, that's right"` otherwise; for any other card, return `answers.shift()` as today. Add a helper `backlogCards(app)` that returns the cards whose title starts with `File a backlog task`, and use it wherever an existing test asserts the card count or reads `cards[0]`. Keep every test name.
- [ ] 2.2 Add the test "the backlog task card comes before the understanding card and its decline is kept" as the scenario describes.
- [ ] 2.3 Run the six `backlog-offer.test.ts` scenario commands. All must pass.

## 3. Prompts

- [ ] 3.1 Add the test "the lead writes an understanding summary and the user confirms it on a card" to `test/prompts.test.ts`, with the phrases from the scenario. Use the existing `section()` helper.
- [ ] 3.2 In `prompts/lead.md`, Discuss section: replace the "When the requirements are clear" bullet. The lead writes the understanding summary in Spec and Plan tasks, using the template in `design.md` (keep it in a code block of four backticks so the inner `mermaid` fence and no `## ` line break the section), and passes it as `understanding` with the other `set_stage` parameters. Say: concise, high level, user-facing, no file paths or commands; the Validation bullets have no commands, file paths or scenario syntax; a Mermaid diagram, or one line saying none would help. Say the card ("Does this capture what you want?", "Yes, that's right", "No, needs changes") shows the summary, so the lead need not post it too; the "File a backlog task" card, when shown, comes first; after a no, a typed reply or a closed card, act on the user's reply, revise the summary and call `set_stage` again. Write nothing about how scenarios relate to the Validation bullets.
- [ ] 3.3 In `prompts/lead.md`, Design section: after the bullet on what the brief carries, add that the plugin gives the designer the confirmed understanding word for word, so the brief need not repeat it.
- [ ] 3.4 In `prompts/workflow-lead.md`, extend the bullet on the design and plan approval cards: the understanding card ("Does this capture what you want?") also goes to the user in the workflow thread, and only the user's answer there confirms it.
- [ ] 3.5 Run the prompts scenario command, and the existing prompts tests on `lead.md` (backlog offer, backlog task id, designer start). All must pass.

## 4. Existing tests and checks

- [ ] 4.1 Pass an `understanding` in the discuss-to-design calls of "a recorded backlog task stays when later set_stage calls omit it" (`test/backlog-task.test.ts`) and "set_stage ignores a kind parameter" (`test/lifecycle-switch-task-kind.test.ts`). Change nothing else in them.
- [ ] 4.2 Run `pnpm --filter pi-lifecycle test` and confirm it passes. If another test fails only because it leaves discuss without an `understanding`, pass one in that call. Do not change the rule.

## Review fix round 1

All five findings are accepted. No scenario text and no `Verified by` command changes, so the contract stays as approved. Every fix tightens a test that an existing scenario already runs, or fixes a line the requirement already rules out. All paths are under `plugins/lifecycle/`. For R1.1 and R1.2, write the test change first, run its scenario command on the current code, and confirm it fails as the step says. Then make the fix and run it again. R1.3 to R1.5 close check gaps: their tests pass on the current code and fail on the mutation each step names. The designer confirmed this on a scratch copy: with all five steps applied, the four scenario commands pass, the reviewer's mutations (writing `next`, refusals after the backlog card, the designer section on the first run only, the workflow routing rule removed) each fail their check, and the full plugin suite passes (421 pass, 0 fail).

- [x] R1.1 A stale write after a rejected understanding (finding 1, rule 1: the reviewer's harness run lost a rename made while the card was open). In `setStage` in `extensions/lifecycle.ts`, in the `if (answer !== "Yes, that's right")` branch of the understanding card, replace the `latest` comparison and `writeState(root, { ...current, backlogOffer: "declined" })` with this:
  ```ts
  if (next.backlogOffer === "declined" && current.backlogOffer !== "declined" && !signal?.aborted)
    writeState(root, { ...stateOf(place), backlogOffer: "declined" });
  ```
  Keep the `return text(...)` that follows unchanged. Why this is enough: the state is read fresh right before the write, with no `await` between them, and only `backlogOffer` is added. A change another session made while the card was open stays. Nothing from this call (`change`, `task_name`, `understanding`) reaches disk. The field comparison is no longer needed, because one added field cannot undo another session's write.
  Test: in `test/backlog-offer.test.ts`, test "the backlog task card comes before the understanding card and its decline is kept". Add `let renameOnCard = false;` before `load`. Pass this as the third argument of `load`, in place of `undefined`: `() => { if (renameOnCard) writeState(wt, { ...state(wt), taskName: "Renamed" }); }`. Set `renameOnCard = true` right before `const second = await call();`, and set it to `false` right after. After the existing asserts on the second call, add `assert.equal(state(wt).taskName, "Renamed");` and `assert.equal("change" in state(wt), false);`. Keep everything else. On the current code the first new assert fails, because the write of `current` puts back "Fix pnpm check". The second assert fails if the code writes `next`, because the call passes `change: "fix-x"`.
- [x] R1.2 A Plan lead is told to leave out `understanding` (finding 2, rule 2: the Discuss bullet says "A Plan task has no change name: pass only the `task_name`". A Plan lead that follows it is refused and shows the user no card. This breaks the requirement "The lead's prompts describe the understanding summary", which says to pass `understanding` in Spec and Plan tasks). In `prompts/lead.md`, Discuss section, replace the sentence `A Plan task has no change name: pass only the \`task_name\`.`with`A Plan task has no change name: leave out \`change\` and pass the rest.`Change nothing else in the bullet.
Test: in`test/prompts.test.ts`, test "the lead writes an understanding summary and the user confirms it on a card", add `assert.ok(!discuss.includes("pass only the \`task_name\`"), "Plan leads must still pass understanding");`. It fails on the current `lead.md`.
- [x] R1.3 The refusal test has no backlog (finding 3, rule 3: the reviewer moved the two refusals after the backlog card, and the check still passed). In `test/understanding.test.ts`, test "leaving discuss without an understanding or without a UI is refused without a card", give both harnesses a backlog in the primary checkout. Right after each `harness(...)` call (`a` and `b`), and before the `before` text is read, add `mkdirSync(join(x.main, "backlog"), { recursive: true }); writeFileSync(join(x.main, "backlog", "config.yml"), "project_name: t\n");`, with `x` being `a` or `b`. Import `mkdirSync` and `writeFileSync` from `node:fs`. Keep every assert. The existing `selected.length === 0` asserts now fail if a refusal comes after the backlog card. No product code changes: the refusals already run before the `forward` branch.
- [x] R1.4 The designer test runs once (finding 4, rule 3: the requirement says "on every run", and a guard on the first run only still passed). In `test/understanding.test.ts`, test "the designer's system prompt carries the confirmed understanding word for word", after the existing asserts add a second run with a changed summary:
  ```ts
  const SECOND =
    "**Here's my understanding of what you want:**\nFor the designer.\n- Second summary.";
  writeState(app.root, { ...app.state()!, understanding: SECOND });
  const again = (await app.beforeAgentStart()).systemPrompt ?? "";
  const heading2 = again.indexOf("# The user's confirmed understanding");
  assert.ok(heading2 >= 0);
  assert.ok(again.indexOf(SECOND, heading2) > heading2);
  assert.ok(!again.includes(UNDERSTANDING));
  ```
  Import `writeState` from `../src/state.ts`. No product code changes: `before_agent_start` already reads the state on every run.
- [x] R1.5 The workflow prompt check reads only the card title (finding 5, rule 3: the reviewer kept the title, replaced the routing rule with "answer it yourself", and the check still passed. The review bar covers the prompt rules). In `test/prompts.test.ts`, test "the lead writes an understanding summary and the user confirms it on a card", replace `assert.ok(read("workflow-lead.md").includes("Does this capture what you want?"));` with:
  ```ts
  const card = read("workflow-lead.md")
    .split("\n")
    .find((line) => line.includes("Does this capture what you want?"));
  assert.ok(card, "workflow-lead.md names the understanding card");
  for (const phrase of [
    "go to the user in the workflow thread",
    "Only the user's answer",
    "confirms an understanding",
  ])
    assert.ok(card.includes(phrase), phrase);
  ```
  No prompt change: the current bullet in `prompts/workflow-lead.md` already has these phrases. Confirm the test fails on a scratch copy of the bullet with "go to the user in the workflow thread" removed, then restore it.
  For R1.3, confirm the same way: on a scratch copy, move the two refusal `if`s from before `if (forward)` to just before the understanding card, and the test must fail. For R1.4, on a scratch copy, add `firstRun &&` to the designer section's `if` in `before_agent_start`, and the test must fail.
- [x] R1.6 Run the scenario commands of "the backlog task card comes before the understanding card and its decline is kept", "leaving discuss without an understanding or without a UI is refused without a card", "the designer's system prompt carries the confirmed understanding word for word" and "the lead writes an understanding summary and the user confirms it on a card", then `pnpm --filter pi-lifecycle test`. All must pass. Commit and push.

## Review fix round 2

The one finding is accepted. No scenario text and no `Verified by` command changes, so the contract stays as approved. All paths are under `plugins/lifecycle/`.

- [x] R2.1 Restore the guard on the decline write (finding: rule 1. R1.1 dropped the check that the state did not change while the cards were open, which `design.md` requires ("It writes only when the state on disk still matches `current` ..."). The reviewer's run switched the task to Plan while the understanding card was open. The stale "No" then added `backlogOffer: "declined"`, so the next Plan call skipped its backlog card).
      Test first: in `test/backlog-offer.test.ts`, at the end of the test "the backlog task card comes before the understanding card and its decline is kept", after `assert.deepEqual(titles(), [CONFIRM]);`, add:
  ```ts
  const switched = worktree();
  let cardsSeen = 0;
  const other = load(
    switched,
    [SKIP],
    () => {
      cardsSeen += 1;
      if (cardsSeen === 2) writeState(switched, { ...state(switched), kind: "plan" });
    },
    ["No, needs changes"],
  );
  await other.firstMessage("Let's fix the pnpm check.");
  await other.setStage({ stage: "discuss", task_name: "Fix pnpm check" });
  await other.setStage({ stage: "design", change: "fix-x", understanding: UNDERSTANDING });
  assert.equal(cardsSeen, 2);
  assert.equal(state(switched).kind, "plan");
  assert.equal("backlogOffer" in state(switched), false);
  ```
  The second card is the understanding card, so the switch to Plan happens while it is open. Run the scenario command and confirm the last assert fails (`actual: true`).
  Fix: in `setStage` in `extensions/lifecycle.ts`, in the `if (answer !== "Yes, that's right")` branch of the understanding card, replace the `if` and its `writeState` with:
  ```ts
  const latest = stateOf(place);
  if (
    next.backlogOffer === "declined" &&
    current.backlogOffer !== "declined" &&
    !signal?.aborted &&
    latest.stage === current.stage &&
    latest.kind === current.kind &&
    latest.change === current.change &&
    latest.backlogTask === current.backlogTask &&
    latest.approvedSpec === current.approvedSpec
  )
    writeState(root, { ...latest, backlogOffer: "declined" });
  ```
  This keeps the fresh read from R1.1, so a rename made while the card was open still survives (`taskName` is not compared), and it writes nothing when stage, kind, change, backlog task or approval changed. Keep the `return text(...)` after it unchanged.
- [x] R2.2 Commit the one-line edit to `design.md` (the decline write now reads the state again instead of writing `current`) with R2.1.
- [x] R2.3 Run the scenario commands of "the backlog task card comes before the understanding card and its decline is kept" and "an understanding that is not confirmed keeps the task in discuss", then `pnpm --filter pi-lifecycle test`. All must pass. Commit and push.
