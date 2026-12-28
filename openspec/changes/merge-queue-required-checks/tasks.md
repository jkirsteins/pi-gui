## 1. Required-check rule

- [ ] 1.1 Add the GraphQL query, its `gh` arguments and one parser to `plugins/lifecycle/src/merge-ready.ts`; base `isMergeReady`, `isCiPending` and `checksOf` on it, with `missing`
- [ ] 1.2 Extend `merge-ready.test.ts`: readiness, checks pending, every source of required names, wrong app, two pages
- [ ] 1.3 Make `refreshMergeReady` find the pull request with `gh pr view` and run the query; keep `open` when only the query fails
- [ ] 1.4 Add the lifecycle test helper that answers `gh api graphql`, and move the listed lifecycle tests to it

## 2. Merge queue

- [ ] 2.1 Use the query in `runPass`; remove the 2 minute grace; name missing checks at the 60 minute limit
- [ ] 2.2 Send red and never-ending waiting tasks to fixing CI, uncounted, with the "left the line" message
- [ ] 2.3 Add `plugins/lifecycle/src/check-retries.ts` and the host's reader in `app-store.ts`
- [ ] 2.4 Count, uncount and unpause (`ejectCounted`); clear the marks at a merge and a Resume
- [ ] 2.5 Add the new optional keys to `contracts/merge-queue.ts` and the store's decoder; add the retry texts
- [ ] 2.6 Change `ejectMessage` and `mergeMessage` as design decision 7 says, with the "left the line" text for a waiting task
- [ ] 2.7 Update `FakeGh` and write the new and changed cases in `merge-queue.spec.ts`; add the retry text to `merge-queue-status.spec.ts`

## 3. Prompts

- [ ] 3.1 Apply the text of design decision 7 to `babysitter.md` and `lead.md`; change "every check" in `workflow-lead.md` and `leadMergeSafe`
- [ ] 3.2 Update and extend `prompts.test.ts`; update the reason text in `lead-decisions.test.ts`
- [ ] 3.3 Add `test/live/check-retries.live.mjs` from the scratch eval, with the role check, the rule for flaky runs, the 7 lead cases and the real `ejectMessage` and `mergeMessage` texts; run `babysitter` and `lead`

## 4. Desktop surface

- [ ] 4.1 Update `merge-queue-rig.ts` and the fake `gh` of the listed core specs
- [ ] 4.2 Add the Electron case for "Waiting to retry Vercel" to `core/merge-queue.spec.ts`, and look at a screenshot of the row
- [ ] 4.3 Run the listed core specs, the unit specs and the lifecycle tests
