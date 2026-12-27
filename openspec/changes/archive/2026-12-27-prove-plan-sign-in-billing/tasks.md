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

## Review fix round 1

Read `design.md` Decisions 2, 3 and 4 again first; they changed in this round. Run `git fetch origin jk && git merge origin/jk` first. Never rebase. Write each test change first and see it fail on the current code, then fix the code. Commit the spec, design and tasks edits of this round with the first fix.

- [x] R1.1 Plan only with positive plan evidence (user decision on the reviewer NOTE about weak headers; contract change). In `scripts/plan-billing.test.mjs`, add Anthropic cases 8 to 10 and OpenAI cases 7 to 10 of `specs/plan-billing-proof/spec.md` to the two classifier tests, with the expected types in the spec. Cases 8 and 9 (Anthropic) and 8 to 10 (OpenAI) give `plan` on the current code, so the tests fail. In `scripts/plan-billing.mjs`: in `classifyAnthropic`, replace `if (status < 400) return { billing: "plan", why };` with `if (status < 400 && (st === "allowed" || st === "allowed_warning") && /^(five_hour|seven_day)/.test(claim ?? "")) return { billing: "plan", why };` followed by `if (status < 400) return { billing: "unknown", why: \`no plan evidence: ${why}\` };`. In `classifyOpenAI`, after the `extra_usage` check, compute `const planType = h.get("x-codex-plan-type") ?? ""` and `const active = ["primary", "secondary"].some((w) => { const used = Number(h.get(\`x-codex-${w}-used-percent\`)); return Number(h.get(\`x-codex-${w}-window-minutes\`)) > 0 && h.get(\`x-codex-${w}-used-percent\`) !== undefined && h.get(\`x-codex-${w}-used-percent\`) !== "" && Number.isFinite(used) && used < 100; })`. Return `plan` only when `status < 400 && planType !== "" && active`; then `if (status < 400) return { billing: "unknown", why: \`no plan evidence: plan-type=${planType || "none"}\` };`; keep the final `refused`.
- [x] R1.2 Codex extra usage from either window (BLOCKING finding 4, rule 3: the test passed with a primary-only rule). OpenAI case 7 added in R1.1 is the regression test. The current classifier already gives `extra_usage`; check that the test fails on a scratch copy where the `exhausted` filter uses only `["primary"]`, then delete the scratch copy. No code change.
- [x] R1.3 No provider error text in the log (BLOCKING finding 1, rule 4 and the requirement "The log SHALL hold no id, token, cookie or provider error text"). In the test `any billing other than the expected one fails the proof`, add cases 8 and 9 of the spec, and add `"fake-key-in-message"` and `"req_fake_id"` to `SECRETS`. They fail on the current code. In `scripts/plan-billing.mjs`, `runProof`: remove `errorMessage` from the report; in the `catch`, set `error: typeof error?.code === "string" ? error.code : "Error"`; delete the `cut` helper. In `scripts/prove-plan-billing.mjs`, `send`: stop returning `errorMessage`, and throw `Object.assign(new Error(\`model not found: ${provider}/${modelId}\`), { code: "MODEL_NOT_FOUND" })`.
- [x] R1.4 Plan requests need a stored sign-in (BLOCKING finding 2, rule 2: trigger is a missing stored Anthropic sign-in with `ANTHROPIC_API_KEY` set; pi then sends the env key on the plan request, so the plan check spends API usage. Reproduced with `PI_CODING_AGENT_DIR` pointing at an empty `auth.json`: `getAuth("anthropic")` returned the env key and `listCredentials()` returned `[]`). In `scripts/plan-billing.test.mjs`, give the `proof` helper a fourth argument `signedIn = () => true` and pass `hasPlanSignIn: async (p) => signedIn(p)` to `runProof`. Add case 10 of the spec with `signedIn = (p) => p !== "anthropic"`, asserting what the spec says. It fails on the current code. In `runProof`, take `hasPlanSignIn` and, for a target with `part === "plan"`, before `send`: `if (!(await hasPlanSignIn(provider))) { report.billing = "refused"; report.why = \`no stored plan sign-in for ${provider}\`; failed = true; log(JSON.stringify(report, null, 2)); continue; }`. In `scripts/prove-plan-billing.mjs`, pass `hasPlanSignIn: async (provider) => (await (await getRuntime(false)).listCredentials()).some((c) => c.providerId === provider && c.type === "oauth")`.
- [x] R1.5 Error paths are refused and do not stop the run (BLOCKING finding 3, rule 3: the test passed with error paths reported as `unknown` and with an early return after the first failure). In the test `any billing other than the expected one fails the proof`, for cases 3, 4, 8 and 9, parse each logged JSON report (the lines that do not start with `skipped:`) and assert: the failing target's report has `billing` `refused`, and there is a report for the other plan target with `billing` `plan`. Check on scratch copies that the test fails with each of the two reviewer mutations, then delete them. No code change expected.
- [x] R1.6 Run every `Verified by` command of `specs/plan-billing-proof/spec.md`, including `pnpm proof:plan-billing` once (it must still print `plan` for both and exit 0 with the new rules). Run `pnpm format:check` and `pnpm lint`. Commit and push.

Refuted: none. The reviewer NOTE on `models.json` proxy routing for the API key part was accepted as it is by the user; no task.
