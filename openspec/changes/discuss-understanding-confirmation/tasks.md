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
