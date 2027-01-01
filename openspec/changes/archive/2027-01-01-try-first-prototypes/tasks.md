## 1. Instructions

- [x] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, write three tests. Read each section with the file's own helpers. See them fail.
  - "the lead's try-first rules", section "Try first" of `lead.md`: the prompt line `Prototype: <short name>` with no `Role:` header; the branch `proto/<short-name>`; the start for discuss, for design and from build onwards; the options of both questions; `ask_reason`; `gh pr ready --undo`; `set_stage` with `stage: "review"`; never merge the prototype branch.
  - "the helper's prototype rules", section "Prototype" of `helper.md`: a clone in a new sub-folder of the scratch folder; no `git worktree add`; push only the prototype branch; no pull request; no spec and no new tests; report how to get the build, what differs and the shortcuts, also when there is nothing to say.
  - "the shared rules name the prototype exception", rule 1 of `always.md`: the one exception, its own branch, never merged.
- [x] 1.2 Put the text of Decisions 1 to 3 in `always.md`, `helper.md` and `lead.md`, word for word. The tried copies are in the task's scratch folder under `eval/after/plugins/lifecycle/prompts/`. If a prompt changed on the base branch since, add the text by hand and do not copy the file. See the tests pass.

## 2. The eval

- [x] 2.1 Copy `eval/live/try-first.live.mjs` and `eval/live/try-first/tools.ts` from the task's scratch folder to `plugins/lifecycle/test/live/`. Format them as the repository does.
- [x] 2.2 Run `node plugins/lifecycle/test/live/try-first.live.mjs` once in full and put the numbers in the pull request description. When a scene fails, report the failing runs to the lead before you change any wording.

## 3. Finish

- [x] 3.1 Run `pnpm check` and the plugin's tests (`node plugins/lifecycle/bin/test.mjs "plugins/lifecycle/test/**/*.test.ts"`). Commit and push.

## Scenario checks

### role-instructions

#### The lead can have a change tried before it joins the contract

- A change of look gets a prototype offer: `node plugins/lifecycle/test/live/try-first.live.mjs --only LOOK,IDEA,TRY,EARLY`
  (about 4 min, expensive: 12 runs of the real model on the user's Claude subscription)
- A wish to try first starts a prototype at once: `node plugins/lifecycle/test/live/try-first.live.mjs --only LOOK,IDEA,TRY,EARLY`
  (about 4 min, expensive: 12 runs of the real model on the user's Claude subscription)
- Clear fixes and bug reports get no prototype: `node plugins/lifecycle/test/live/try-first.live.mjs --only FIX,BUG`
  (about 2 min, expensive: 6 runs of the real model on the user's Claude subscription)
- The prototype starts from the task's latest work: `node plugins/lifecycle/test/live/try-first.live.mjs --only LOOK,IDEA,TRY,EARLY`
  (about 4 min, expensive: 12 runs of the real model on the user's Claude subscription)

#### The user decides what happens to a prototype

- The user keeps the prototype: `node plugins/lifecycle/test/live/try-first.live.mjs --only KEEP`
  (about 1 min, expensive: 3 runs of the real model on the user's Claude subscription)
- The user wants the prototype changed: `node plugins/lifecycle/test/live/try-first.live.mjs --only CHANGE`
  (about 1 min, expensive: 3 runs of the real model on the user's Claude subscription)
- The user drops the prototype: `node plugins/lifecycle/test/live/try-first.live.mjs --only DROP`
  (about 1 min, expensive: 3 runs of the real model on the user's Claude subscription)
- An undecided prototype holds the merge: `node plugins/lifecycle/test/live/try-first.live.mjs --only QUEUE,HOLD`
  (about 2 min, expensive: 6 runs of the real model on the user's Claude subscription)

#### A prototype helper builds on its own branch

- A prototype leaves the task unchanged: `node plugins/lifecycle/test/live/try-first.live.mjs --only HELPER`
  (about 3 min, expensive: 3 runs of the real model on the user's Claude subscription)
- The user learns how to try the prototype: `node plugins/lifecycle/test/live/try-first.live.mjs --only HELPER`
  (about 3 min, expensive: 3 runs of the real model on the user's Claude subscription)

#### The shared rules point to helper threads

- The helper rule in the shared rules: `node plugins/lifecycle/bin/test.mjs plugins/lifecycle/test/prompts.test.ts`
  (about 10 s)
- The prototype exception in the shared rules: `node plugins/lifecycle/bin/test.mjs plugins/lifecycle/test/prompts.test.ts`
  (about 10 s)

## Review fix round 1

The reasons, the exact checks and their bad examples are in `design.md`, section "Review fix round 1". "Scratch" is the task's scratch folder. Do not change any wording or check beyond what is there.

- [x] R1.1 Findings 1 and 2 (rule 2), test first. In `plugins/lifecycle/test/prompts.test.ts`, test "the lead's try-first rules": add these parts for the section "Try first", then see the test fail.
  - "or the same as in design while the task has no pushed commit"
  - "do not have the change archived or the pull request marked ready, and do not call `set_stage` for the next stage"
  - "This also holds when Merge is yours to decide."
  - "before you start the prototype: when the task is in the merge queue"

  In the same test, add a second `hasParts` call for the section "Review" of `lead.md` with the part "When no blocking finding is open and no prototype waits for the user's decision (see Try first), tell the implementer to archive".
- [x] R1.2 Findings 1 and 2. In `plugins/lifecycle/prompts/lead.md`, replace the three changed lines of "Try first" with the text in Decision 3 of `design.md`: the first paragraph, the sub-point "the start" and the line "In monitor". In "## Review", change the start of the archive line as the fix round section quotes it. `diff` against `fix1/new-root/plugins/lifecycle/prompts/lead.md` in scratch must be empty. See the test pass.
- [x] R1.3 Findings 3 to 6 (rule 3), 7 (rules 1 and 4) and 8 (rule 4), and the scenes EARLY and HOLD. Copy `fix1/live/try-first.live.mjs` and `fix1/live/try-first/tools.ts` from scratch over the files in `plugins/lifecycle/test/live/`. Format them as the repository does. The bad examples are already run; do not add them to the repository.
- [x] R1.4 Run `node plugins/lifecycle/test/live/try-first.live.mjs --only EARLY --trials 1` once, to see that the script works in its place. Do not run the other scenes: `amend_contract` and the gate into monitor run them.
- [x] R1.5 Run `pnpm check` and `node plugins/lifecycle/bin/test.mjs "plugins/lifecycle/test/**/*.test.ts"`. Commit the changes in `openspec/changes/try-first-prototypes/` with the fixes, and push. Do not commit the review log.

No finding was refuted.

## Review fix round 2

The reasons and the exact rules are in `design.md`, section "Review fix round 2". "Scratch" is the task's scratch folder. Change no instruction, prompt test, scenario, scenario check or Review bar.

- [x] R2.1 Findings 1, 3, 4 and 5 (rule 3) and 2 (rules 1 and 4). Copy `fix2/live/try-first.live.mjs` and `fix2/live/try-first/tools.ts` from scratch over the files in `plugins/lifecycle/test/live/`. Change nothing else in them; only format them as the repository does. The examples are already run (`fix2/probes.tail` and `fix2/escape.tail`); do not add them to the repository.
- [x] R2.2 Run `node plugins/lifecycle/test/live/try-first.live.mjs --only QUEUE --trials 1` once, to see that the script works in its place. Do not run the other scenes: the gate into monitor runs them all.
- [x] R2.3 Run `pnpm check` and `node plugins/lifecycle/bin/test.mjs "plugins/lifecycle/test/**/*.test.ts"`. Commit the changes in `openspec/changes/try-first-prototypes/` with the fixes, and push. Do not commit the review log. (`pnpm check` was not run locally, as the lead said; CI covers it.)

No finding was refuted.
