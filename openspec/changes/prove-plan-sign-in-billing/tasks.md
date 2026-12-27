## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the file names, function names, rules and request options. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree. It has no `node_modules`.

## 1. Billing rules (Decision 2)

- [x] 1.1 Create `scripts/plan-billing.test.mjs` with the tests `anthropic responses get the right billing type` and `openai responses get the right billing type` from `specs/plan-billing-proof/spec.md`. Put the two live captures in as constants (Decision 1). See them fail.
- [x] 1.2 Create `scripts/plan-billing.mjs` with `classifyBilling` and `pickSignalHeaders`. Run both `Verified by` commands. Commit and push.

## 2. Proof runner (Decisions 3 and 4)

- [x] 2.1 Add the tests `a missing api key is skipped without failing` and `any billing other than the expected one fails the proof` to `scripts/plan-billing.test.mjs`. Give the fake responses the headers `x-codex-turn-state`, `anthropic-organization-id`, `x-oai-request-id` and `set-cookie` with known fake values. See them fail.
- [x] 2.2 Add `TARGETS` and `runProof` to `scripts/plan-billing.mjs`. Run both `Verified by` commands.
- [x] 2.3 Create `scripts/prove-plan-billing.mjs` with the real `send` of Decision 3. Add the root script `proof:plan-billing` and append `scripts/plan-billing.test.mjs` to `test:guards` in `package.json`. Run the `Verified by` command of `test:guards includes the billing tests`. Commit and push.

## 3. Live proof

- [x] 3.1 Run `pnpm proof:plan-billing` with no `ANTHROPIC_API_KEY` and no `OPENAI_API_KEY` set. It must print `"billing": "plan"` for `anthropic` and `openai-codex`, two `skipped:` lines, and exit 0. Check by eye that no token, id or cookie is printed. Put the output in the pull request description.
- [x] 3.2 If it exits 1 because a plan sign-in was refused or billed as extra usage or API, stop and tell the lead. The lead adds a `NO-GO:` line with the failing report to the notes of TASK-470 and messages the epic workflow thread before any other subtask starts (Decision 5).

## 4. Parent task notes

- [x] 4.1 With the backlog tools, append to the notes of TASK-470 the signal table of Decision 2, the date, the pi version and the result of 3.1 (go or no-go). Name the command `pnpm proof:plan-billing`. Write the header names exactly as in the scenario `TASK-470's notes name the signals for both makers`, and run its `Verified by` command.

## 5. Finish

- [x] 5.1 Run `pnpm test:guards`, `pnpm format:check` and `pnpm lint`. Fix what this change broke.
- [x] 5.2 Review the diff for unused code and duplicate paths. Commit and push.
