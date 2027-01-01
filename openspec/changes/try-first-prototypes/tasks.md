## 1. Instructions

- [ ] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, write three tests. Read each section with the file's own helpers. See them fail.
  - "the lead's try-first rules", section "Try first" of `lead.md`: the prompt line `Prototype: <short name>` with no `Role:` header; the branch `proto/<short-name>`; the start for discuss, for design and from build onwards; the options of both questions; `ask_reason`; `gh pr ready --undo`; `set_stage` with `stage: "review"`; never merge the prototype branch.
  - "the helper's prototype rules", section "Prototype" of `helper.md`: a clone in a new sub-folder of the scratch folder; no `git worktree add`; push only the prototype branch; no pull request; no spec and no new tests; report how to get the build, what differs and the shortcuts, also when there is nothing to say.
  - "the shared rules name the prototype exception", rule 1 of `always.md`: the one exception, its own branch, never merged.
- [ ] 1.2 Put the text of Decisions 1 to 3 in `always.md`, `helper.md` and `lead.md`, word for word. The tried copies are in the task's scratch folder under `eval/after/plugins/lifecycle/prompts/`. If a prompt changed on the base branch since, add the text by hand and do not copy the file. See the tests pass.

## 2. The eval

- [ ] 2.1 Copy `eval/live/try-first.live.mjs` and `eval/live/try-first/tools.ts` from the task's scratch folder to `plugins/lifecycle/test/live/`. Format them as the repository does.
- [ ] 2.2 Run `node plugins/lifecycle/test/live/try-first.live.mjs` once in full and put the numbers in the pull request description. When a scene fails, report the failing runs to the lead before you change any wording.

## 3. Finish

- [ ] 3.1 Run `pnpm check` and the plugin's tests (`node plugins/lifecycle/bin/test.mjs "plugins/lifecycle/test/**/*.test.ts"`). Commit and push.

## Scenario checks

### role-instructions

#### The lead can have a change tried before it joins the contract

- A change of look gets a prototype offer: `node plugins/lifecycle/test/live/try-first.live.mjs --only LOOK,IDEA,TRY`
  (about 3 min, expensive: 9 runs of the real model on the user's Claude subscription)
- A wish to try first starts a prototype at once: `node plugins/lifecycle/test/live/try-first.live.mjs --only LOOK,IDEA,TRY`
  (about 3 min, expensive: 9 runs of the real model on the user's Claude subscription)
- Clear fixes and bug reports get no prototype: `node plugins/lifecycle/test/live/try-first.live.mjs --only FIX,BUG`
  (about 2 min, expensive: 6 runs of the real model on the user's Claude subscription)
- The prototype starts from the task's latest work: `node plugins/lifecycle/test/live/try-first.live.mjs --only LOOK,IDEA,TRY`
  (about 3 min, expensive: 9 runs of the real model on the user's Claude subscription)

#### The user decides what happens to a prototype

- The user keeps the prototype: `node plugins/lifecycle/test/live/try-first.live.mjs --only KEEP`
  (about 1 min, expensive: 3 runs of the real model on the user's Claude subscription)
- The user wants the prototype changed: `node plugins/lifecycle/test/live/try-first.live.mjs --only CHANGE`
  (about 1 min, expensive: 3 runs of the real model on the user's Claude subscription)
- The user drops the prototype: `node plugins/lifecycle/test/live/try-first.live.mjs --only DROP`
  (about 1 min, expensive: 3 runs of the real model on the user's Claude subscription)
- A task in the merge queue leaves it before the trial: `node plugins/lifecycle/test/live/try-first.live.mjs --only QUEUE`
  (about 1 min, expensive: 3 runs of the real model on the user's Claude subscription)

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
