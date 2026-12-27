## 1. Lead instructions

- [x] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, add the test "the lead challenges the named solution before any detail question". Check each phrase and the order from the scenario "The Discuss section holds the challenge". It fails on the current text.
- [x] 1.2 In the test "the lead narrows the request, checks simpler options and cuts it to an MVP", remove the phrases "simpler path" and "as your own call", and assert that the section does not contain "simpler path".
- [ ] 1.3 In the test "the lead writes an understanding summary and the user confirms it on a card", add the checks for the Problem and Simpler options sections from the scenario.
- [ ] 1.4 Change `plugins/lifecycle/prompts/lead.md` to the exact text in `design.md`, parts A and B. Run the three scenario commands, then the whole `prompts.test.ts`.

## 2. New project instructions

- [ ] 2.1 In `apps/desktop/tests/unit/bootstrap-instructions.spec.ts`, add the test "the bootstrap instructions challenge the solution before the stack" from its scenario. It fails on the current text.
- [ ] 2.2 Change `apps/desktop/electron/extensions/project-bootstrap-prompt.ts` to the exact text in `design.md`, part C. Run the whole spec file.
