# Tasks

## 1. Move the gate to Sonnet at low effort

- [ ] 1.1 Before the first push, run `git fetch origin jk && git merge origin/jk`. The spec change builds on the text from `jk`, where the implementer runs at low (TASK-423.5). Never rebase. Then run `pnpm install` once. Without it, some plugin tests cannot load their packages.
- [ ] 1.2 In `plugins/lifecycle/test/support/harness.ts`, make the fake `modelRegistry.find` return `{ provider, id }` from its arguments. Add a list `gateCalls` that records `{ model, reasoning }` for each `complete` call, and return it from `harness`.
- [ ] 1.3 In `plugins/lifecycle/test/lifecycle-gate-runs.test.ts`, write the test `a gate call uses the role table's gate model and effort`. It moves a task from design to build and compares the whole `gateCalls` list. See it fail.
- [ ] 1.4 In `plugins/lifecycle/test/roles.test.ts`, change the gate's expected values in `the babysitter runs on Sonnet at medium and the other roles keep their models` to `claude-sonnet-5-6` and `low`. See it fail.
- [ ] 1.5 In `plugins/lifecycle/roles.json`, set the `gate` entry to `claude-bridge/claude-sonnet-5-6` and `low`. In `gateAgent` in `plugins/lifecycle/extensions/lifecycle.ts`, replace `reasoningEffort: target.effort` with `reasoning: target.effort`. See both tests pass. Commit and push.
- [ ] 1.6 Run `node --test "plugins/lifecycle/test/*.test.ts"` and `pnpm check`. Both pass.

## Scenario checks

### role-models

#### Role models and default efforts

- The designer and the lead default to Opus at medium: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the designer and the lead run on Opus at medium by default"`
- The babysitter runs on Sonnet and the other roles keep their models: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the babysitter runs on Sonnet at medium and the other roles keep their models"`

### gate-runs

#### A gate call uses the role table's gate model and effort

- A gate call carries the gate model and its effort: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-gate-runs.test.ts "a gate call uses the role table's gate model and effort"`
