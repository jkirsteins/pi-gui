## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the flag names, the function, its steps and the test fixture. Use them as written.

## 1. Lead model and effort in the plugin (Decisions 2, 4, 5, 6)

- [ ] 1.1 Write `plugins/lifecycle/test/lifecycle-lead-model.test.ts` with the seven tests named in the scenarios of "A lead runs on the role table's lead model and effort", using the fixture in Decision 6. Run them and see them fail.
- [ ] 1.2 In `plugins/lifecycle/extensions/lifecycle.ts`, add and register the two flags (Decision 2), add `applyLeadModel` and call it from the lead branch of `assignRole` (Decision 4). Replace the comment as written there.
- [ ] 1.3 Add the no-op `setModel`, `getThinkingLevel` and `setThinkingLevel` stubs to `plugins/lifecycle/test/support/harness.ts` and to any other fake `pi` the suite shows failing for this reason (Decision 6). Do not change what those tests assert.
- [ ] 1.4 Run the seven `Verified by` commands, then `node --test "test/**/*.test.ts"` in `plugins/lifecycle`. Commit and push.

## 2. Composer marks touched pickers (Decisions 2, 3)

- [ ] 2.1 Write `apps/desktop/tests/unit/picker-flags.spec.ts` with the test `only the pickers the user touched are marked`. Run it and see it fail.
- [ ] 2.2 Add `MODEL_PICKED_FLAG` and `EFFORT_PICKED_FLAG` to `apps/desktop/contracts/extension-flags.ts`, add `apps/desktop/src/features/threads/picker-flags.ts`, and change the start callback in `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx` as in Decision 3.
- [ ] 2.3 Run the scenario's `Verified by` command and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/extension-flags.spec.ts apps/desktop/tests/unit/task-kind-choice.spec.ts`. Run the repository typecheck and lint from `docs/ci-baseline.md`. Commit and push.

## 3. Finish

- [ ] 3.1 Run `openspec validate lead-model-from-role-table --strict`. Commit and push.

## Review fix round 1

This round replaces the boolean `pi-gui-effort-picked` of design.md Decisions 2, 3 and 4 with a string flag that holds the picked effort. The rest of those decisions stands. The designer tested every change below in a scratch copy (`/tmp/spike-423-7-r1/`). With the plan applied, `node --test "test/**/*.test.ts"` in `plugins/lifecycle` gave 438 passing and 0 failing tests.

- [x] R1.1 (BLOCKING, rule 1: demonstrated defect, Finding 2.) The picked effort is lost when pi lowers it at thread creation. Real pi with a starting model that has no reasoning and a picked `high` ended at `low` on Opus. Carry the picked effort in the flag value instead of reading `pi.getThinkingLevel()`.
  - `plugins/lifecycle/extensions/lifecycle.ts`:
    - Register `EFFORT_PICKED_FLAG` with `type: "string"` and the description `"The effort the user picked in New thread. Set by pi-gui."`.
    - Add `EFFORTS` to the existing import from `"../src/roles.ts"`.
    - In `applyLeadModel`, delete the `effortPicked` and `before` lines and their comment. Put these two lines in their place:
      ```ts
      const picked = pi.getFlag(EFFORT_PICKED_FLAG);
      const effort = (EFFORTS as readonly unknown[]).includes(picked) ? picked : target.effort;
      ```
    - Replace the last line with:
      ```ts
      // Set last: pi's setModel resets the effort to the default effort setting.
      pi.setThinkingLevel(effort as never);
      ```
    - `pi.getThinkingLevel()` is then no longer used there.
  - `apps/desktop/contracts/extension-flags.ts`: change the comment on `EFFORT_PICKED_FLAG` to `/** Set by New thread to the effort the user picked there. */`.
  - `apps/desktop/src/features/threads/picker-flags.ts`: the effort entry becomes `{ [EFFORT_PICKED_FLAG]: picked.thinkingLevel }`. Update the doc comment to match. The hook does not change, because it already passes the raw `thinkingLevel` state.
  - Tests in `plugins/lifecycle/test/lifecycle-lead-model.test.ts`:
    - "a lead started with untouched pickers runs on the table's lead model and effort": the type assertion for `pi-gui-effort-picked` becomes `"string"`.
    - "a lead whose effort was picked in the composer keeps it and takes the table model": change it to `setup({ flags: { "pi-gui-effort-picked": "low" }, level: "off" })`. Keep `models` deep-equal `[OPUS]`. Keep the final level `"low"`. With the old code this test ends at `off`, so it fails before the fix (checked).
  - Test in `apps/desktop/tests/unit/picker-flags.spec.ts`, "only the pickers the user touched are marked": use the four cases of the reworded scenario. Expect `{}`, `{ "pi-gui-model-picked": true }`, `{ "pi-gui-effort-picked": "high" }` and `{ "pi-gui-model-picked": true, "pi-gui-effort-picked": "low" }`.
  - Spikes:
    - The reviewer's real-pi probe (`runtime-probe.sh --picked`, with a non-reasoning start, Claude bridge loaded and default effort `high`), with the flag set to `"high"` and this code, ended on `claude-bridge/claude-opus-5-5` at `high` and exited 0.
    - `resolveExtensionFlags` with the flag registered as `string` passed `"pi-gui-effort-picked": "high"` through in `applied` and kept `chosen` `{}`.
  - Commit the spec edits of this round (the requirement text, scenarios "A lead with untouched pickers...", "A picked effort is kept", the composer requirement and "Only touched pickers are marked") together with this fix.
- [x] R1.2 (BLOCKING, rule 3: the check misses a failure the review bar covers, "later messages and restart", Finding 3.) In `plugins/lifecycle/test/lifecycle-lead-model.test.ts`:
  - In `setup`, add a `laterRun(text)` helper that runs the `input` handler with `{ text }`, then the `before_agent_start` handler with `{ prompt: text, systemPrompt: "", messageType: "user" }`. Return it from `setup`.
  - Rewrite "the lead's model and effort are set once and later changes are left alone" as follows:
    - After `t.input("Fix the sidebar")`, also run `before_agent_start` for "Fix the sidebar" as above.
    - Then set `t.state.level = "low"`, record the counts, and call `await t.laterRun("Continue")`. Assert the same three things as today.
    - For the restarted session `r` (`savedLead: true, level: "low"`), call `session_start`, then `await r.laterRun("Continue")`.
    - Assert `r.models` and `r.efforts` deep-equal `[]` and `r.state.level` is `"low"`.
  - Checked: with the reviewer's mutation (`applyLeadModel` at the start of `before_agent_start` for a lead), the new test fails (exit 1). With the plan's code, it passes.
- [x] R1.3 (BLOCKING, rule 3: the check misses a failure the review bar covers, "unavailable model", Finding 4.) In "a lead whose table model is not available keeps its model, leads, and says so":
  - Loop over the pairs `[{ unknown: [OPUS] }, []]` and `[{ refused: [OPUS] }, [OPUS]]`, declared `as const`.
  - After `input`, assert `t.models` deep-equals the second element: no model set for an unknown model, and only the refused Opus attempt for a refused one.
  - Keep the other assertions.
  - Checked: with the reviewer's mutation (setting `other/wrong` before the notice), the test fails (exit 1). With the plan's code, it passes.
- Refuted, Finding 1 (claimed rule 1: the Claude bridge model is accepted while Claude Code is signed out).
  - It is not a defect against the contract. The requirement says the fallback applies when the table model "is unknown or cannot be set". The bridge model is known, and pi sets it.
  - It also lacks a material consequence, so it does not meet rule 2:
    - Every lifecycle role runs on `claude-bridge` with no fallback except the reviewer: designer, implementer, babysitter and the gate check (`plugins/lifecycle/roles.json`).
    - Workers already take the same path (`assignRole` `trySet`). A designer or implementer is put on the bridge the same way while Claude Code is signed out.
    - So a signed-out user cannot move a lifecycle task past design on any model. Keeping the lead on another model saves nothing.
    - Putting the lead on the bridge is the better state. The app already reports the signed-out state (`apps/desktop/electron/claude-code/claude-code-check.ts`, shown in Settings > Providers). After the user signs in to Claude Code, the same lead thread works on the table model. A lead held on the old model would stay there, because the model is set only once.
  - No code in the plugin can tell a signed-out Claude Code apart today. The setup check that can lives only in the main process. A shared "Claude Code signed out" guard for all roles would be a separate backlog task, outside this change.
