## 1. Implementer keeps working

- [x] 1.1 Add the two implementer tests to `plugins/lifecycle/test/prompts.test.ts` and see them fail
- [x] 1.2 Insert the keep-working bullet from design.md into `plugins/lifecycle/prompts/implementer.md` and see both tests pass

## 2. Lead effort rule

- [x] 2.1 Add the five lead tests (role-instructions scenarios) to `plugins/lifecycle/test/prompts.test.ts` and see them fail
- [x] 2.2 Replace the effort line in the Build section of `plugins/lifecycle/prompts/lead.md` with the rule from design.md and see all five tests pass

## 3. Reason line in the plugin

- [x] 3.1 Add the six role-models tests to `plugins/lifecycle/test/assign.test.ts` and see them fail
- [x] 3.2 Read the `Reason:` line in `parseBrief` (`plugins/lifecycle/src/roles.ts`), add the table as a required third argument of `nextAssignment` (`plugins/lifecycle/src/assign.ts`) with the above-default check, pass `roleTable` from `plugins/lifecycle/extensions/lifecycle.ts`, update existing callers in tests, and see all six tests pass

## 4. Checks

- [x] 4.1 Run every scenario's "Verified by" command and the whole `plugins/lifecycle/test` suite
- [x] 4.2 Run `pnpm check` and fix anything this change broke (formatting included)
