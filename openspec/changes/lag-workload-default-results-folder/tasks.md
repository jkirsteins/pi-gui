## 1. Default results folder

- [ ] 1.1 In `apps/desktop/scripts/lag-probe/workload-cli.test.mjs`, change "two smoke runs write one report with medians" as design D3 says: no `--out`, a unique `--label`, find exactly one new folder under `apps/desktop/lag-results/`, keep the existing run and report assertions, and remove only that folder afterwards. Run it and see it fail.
- [ ] 1.2 In `apps/desktop/scripts/lag-probe/workload.ts` `runWorkload`, change the default folder to `join(desktopDir, "lag-results", "<stamp>-<label>")` (design D1). Run `node --test --test-name-pattern "two smoke runs write one report with medians" apps/desktop/scripts/lag-probe/workload-cli.test.mjs` and see it pass. Check that `apps/desktop/lag-results/` holds no folder left by the test.
- [ ] 1.3 In `workload-cli.test.mjs`, add "git and prettier ignore the results folder" (design D5). Run it and see it fail. Add `/apps/desktop/lag-results/` to the root `.gitignore` next to `test-results/` (design D2). Run it and see it pass.
- [ ] 1.4 In `workload-cli.test.mjs`, add "the readme names the new default folder" (design D5). Run it and see it fail. In `apps/desktop/README.md`, replace `apps/desktop/test-results/lag-workload/<timestamp>-<label>/` with `apps/desktop/lag-results/<timestamp>-<label>/`. Run it and see it pass.

## 2. Output folder check

- [ ] 2.1 In `apps/desktop/scripts/lag-probe/workload-cli.test.mjs`, add "the default results folder is outside every Playwright output folder" as design D4 says. Run `node --test --test-name-pattern "the default results folder is outside every Playwright output folder" apps/desktop/scripts/lag-probe/workload-cli.test.mjs` and see it pass. Then point the expected folder at `apps/desktop/test-results/lag-workload` for one local run, see it fail, and restore it.

## 3. Close

- [ ] 3.1 Run every "Verified by" command of this change, `node --test --test-name-pattern "a busy machine is refused" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts`, and `pnpm format:check`.
