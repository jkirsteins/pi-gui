Work in this worktree. Run `pnpm install --frozen-lockfile` once first. Run the local checks with every `PI_*` variable unset, as in CI: `env $(env | grep -o '^PI[A-Z_]*' | sed 's/^/-u /') pnpm check`. Inside pi, the catalog tests fail with "The catalog may only be written by Electron's main process" because of those variables. Commit and push after each group. Never edit the six upstream workflow files or `scripts/workflow-action-policy.mjs`.

## 1. Before the first push: switch off the upstream workflows

- [x] 1.1 Check that the user has enabled Actions: `gh api repos/jkirsteins/pi-gui/actions/workflows --jq '.workflows[].path'` must list `.github/workflows/ci.yml`, `claude-code-review.yml`, `claude.yml`, `desktop-core-trend.yml`, `release.yml` and `windows-release-diagnostic.yml`. If the list is empty, do not push. Report to the lead that the user must enable Actions at https://github.com/jkirsteins/pi-gui/actions, and wait.
- [x] 1.2 Disable each of the six: `gh workflow disable <file name> -R jkirsteins/pi-gui`, for example `gh workflow disable ci.yml -R jkirsteins/pi-gui`. Then check that the command in 1.1, with `--jq '.workflows[]|.path+" "+.state'`, shows `disabled_manually` for all six.

## 2. Make pnpm check green

- [x] 2.1 Formatting: run `pnpm format`. Commit only the formatting changes, in their own commit.
- [x] 2.2 Lint memory: in the root `package.json`, set the `lint` script to `pnpm build:shared && node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js . --max-warnings 0`.
- [x] 2.3 Lint errors:
  - `apps/desktop/tests/core/epic-workflow.spec.ts` (about line 429): add `as { tasks: unknown[] }` to the `JSON.parse(...)` of `list`.
  - `apps/desktop/tests/unit/lag-workload.spec.ts` (about lines 173 and 180): add `as { extensions: unknown }` to both `JSON.parse(...)` of `workload`.
  - `apps/desktop/tests/unit/workflow-plan.spec.ts` (about line 502): replace `const expected = structuredClone(before); expected[0]!.nodes.push({...});` with `const expected = before.map((workflow, index) => index === 0 ? { ...workflow, nodes: [...workflow.nodes, { taskId: "TASK-1.8", title: "Title TASK-1.8", ordinal: 8000, waitsOn: [], status: "waiting" as const }] } : workflow);`.
  - `packages/pi-sdk-driver/test/sent-from-phone.test.mts`, in "a phone message keeps its mark after the session file is reopened": declare `let pumping: Promise<void> | undefined;` next to `releaseHeld`. Replace the `void held.then(() => { const next = reply(model, text); void (async () => { for await (const event of next) out.push(event); })(); });` block with `pumping = held.then(async () => { for await (const event of reply(model, text)) out.push(event); });`. Add `await pumping;` right after `await finished;`.
  - Check: `pnpm lint` exits 0.
- [x] 2.4 Action helper guard:
  - In `apps/desktop/src/app/actions/action-keys.ts`, after `composerStopKey`, add `export const composerClearAnsweredDraftKey = (workspaceId: string, sessionId: string) => \`composer-clear-answered-draft:${workspaceId}:${sessionId}\`;`.
  - In `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx` (about line 254), replace `void api.clearAnsweredComposerDraft(sessionTarget, sent).catch(logUnexpectedActionError);` with `void runStateAction({ key: composerClearAnsweredDraftKey(sessionTarget.workspaceId, sessionTarget.sessionId), label: "Clearing draft...", run: () => api.clearAnsweredComposerDraft(sessionTarget, sent) }).catch(logUnexpectedActionError);`, and import the key.
- [x] 2.5 Protocol type guard:
  - Rename the interface `TaskThread` to `DesktopTaskThread` in `apps/desktop/contracts/task-threads.ts` and at its uses in `apps/desktop/src/features/conversation/task-pills.tsx` and `composer-panel.tsx`. Do not touch `TaskThreadRole`. Do not touch `apps/desktop/electron/remote/phone-projection.ts`, which uses the generated `TaskThread`.
  - In `scripts/remote-protocol-types.test.mjs`, test "a copy with quoted keys counts as a copy", add `cards?: unknown; limits?: unknown;` to the fixture interface, after `transcript?: unknown;`.
- [x] 2.6 State owner guard: in `scripts/state-owner-boundary.test.mjs`, add `"apps/desktop/electron/platform/worktrees/worktree-tracking.ts"` to the `owners` of the `writeFileAtomicQueued` entry.
- [x] 2.7 Entrypoint guard: in `apps/desktop/tests/core/question-card-toggle.spec.ts`, remove `import { dropFilesOnComposer } from "../helpers/native-input";` and add `dropFilesOnComposer` to the import from `"../helpers/electron-app"`.
- [x] 2.8 Unit test stub: in `apps/desktop/tests/unit/orchestration-restart-status.spec.ts`, in the `host` object of `restarted()`, after `replaceOrchestrationChildren`, add `workflowArchiveOrderOf: () => [], beginArchiving: () => undefined, endArchiving: () => undefined,`.
- [x] 2.9 Disposal error, product fix A (proposed option). In `packages/pi-sdk-driver/src/process/runtime-view-host.ts`:
  - After `hostKeyOf`, add `const removedDisposals = new Map<string, Promise<void>>();`.
  - In `onChanged`, replace the loop body for a removed `id` with: `const key = hostKeyOf(runtime.generation, id); if (!hosts.has(key)) continue; const disposal = disposeHost(key); removedDisposals.set(key, disposal); disposal.catch(() => undefined);`.
  - In the `"views.dispose"` handler: `const key = hostKeyOf(generation as string, id as string); const removed = removedDisposals.get(key); removedDisposals.delete(key); await Promise.all([removed, disposeHost(key)]);`.
  - Check: the `runtime-processes` scenario command passes, and `pnpm --filter @pi-gui/pi-sdk-driver test` passes.
- [x] 2.10 SVG icon test, product fix B (proposed option). In `apps/desktop/tests/unit/phone-icons.spec.ts`, test "a project's icon is sent in pages and an svg icon goes as png":
  - Wrap the P2 `download` and pixel checks in `if (process.platform === "darwin") { ... } else { expect(await ask("P2", V2, 0)).toEqual({ type: "image_missing", content: { thread: "", image: wire("P2", V2), offset: 0, attempt: 7 } }); }`.
  - Change `expect(hugeAnswer.type).toBe("image_page");` to `expect(hugeAnswer.type).toBe(process.platform === "darwin" ? "image_page" : "image_missing");`.
  - Commit the delta spec `specs/desktop-remote-api/spec.md` with it.
- [x] 2.11 Plugin test git identity: in `plugins/lifecycle/test/lifecycle-tools.test.ts`, function `repo()`, run `git(dir, "config", "user.name", "t")` and `git(dir, "config", "user.email", "t@example.invalid")` right after `git init`. Change the commit to `git(dir, "commit", "-q", "-m", "i")`.
- [x] 2.12 Plugin test timing: in `plugins/lifecycle/test/backlog-mcp.test.ts`, add after the imports `async function until(condition: () => boolean, timeoutMs = 5000): Promise<void>`. It loops while `!condition()`, throws `new Error(\`condition not met within ${timeoutMs} ms\`)`after the deadline, and otherwise waits 10 ms. In "when the shared addresses are lost the backlog server is unregistered at once and offered again", replace the 200 ms sleep and`assert.equal(offers.length, 2);`with`await until(() => offers.length === 2);`. Replace the 50 ms sleep after `release(second);`with`await until(() => timeline.length === 3);`.
- [x] 2.13 Check, with the `PI_*` variables unset: `pnpm check` exits 0, and `npx -y node@24 --test "test/**/*.test.ts"` in `plugins/lifecycle` passes, also with `HOME` set to an empty temporary folder.

## 3. The workflow and its test

- [x] 3.1 Write `.github/workflows/fork-ci.yml` exactly as the table in `design.md` ("The workflow") says, with a one-line comment above the Node 24 step: `# The plugin needs Node 24; the action policy keeps setup-node on 22.`. Check: `node --test scripts/workflow-action-policy.test.mjs` and `pnpm verify:release-config` pass.
- [x] 3.2 Write `scripts/fork-ci.test.mjs` (Node test runner, `yaml` package, `node:child_process`). Constants: `REPO = "jkirsteins/pi-gui"`, `CHECKS = ["pnpm check", "lifecycle tests", "openspec validate", "ios lint"]`, `UPSTREAM = ["ci.yml", "claude-code-review.yml", "claude.yml", "desktop-core-trend.yml", "release.yml", "windows-release-diagnostic.yml"]`, and a helper `runsOf(job)` that returns the `run` strings of a job's steps. Tests, with exactly these names:
  - "the fork CI workflow runs four checks on pull requests into jk and pushes to jk": parse the workflow. Assert that `on` is exactly `{ pull_request: { branches: ["jk"] }, push: { branches: ["jk"] } }`. Assert the job ids `pnpm-check`, `lifecycle-tests`, `openspec-validate` and `ios-lint`, in that order. Assert their `name`s equal `CHECKS` and their `runs-on` values are `ubuntu-latest` (three times) and `macos-latest`. Assert `runsOf` for each job:
    - `pnpm-check`: `["pnpm install --frozen-lockfile", "pnpm check"]`
    - `lifecycle-tests`: `["pnpm install --frozen-lockfile", 'npx -y node@24 --test "test/**/*.test.ts"']`, and that step's `working-directory` is `plugins/lifecycle`
    - `openspec-validate`: ``[`npx -y @fission-ai/openspec@${version} validate --all --no-interactive`]``, where `version` is `dependencies["@fission-ai/openspec"]` of `apps/desktop/bundled-tools/package.json`
    - `ios-lint`: `["node apps/ios/scripts/ios.mjs lint"]`
  - "the openspec validate job's command fails on a change without a scenario": in a `mkdtemp` folder, write `openspec/config.yaml` (`schema: spec-driven\n`), an empty `openspec/specs/`, and `openspec/changes/broken/proposal.md` with a `## Why` section of one sentence and a `## What Changes` section with `- Add a greeting.`. Also write `openspec/changes/broken/specs/greeting/spec.md` with `## ADDED Requirements`, `### Requirement: Greeting` and `The system SHALL greet the user.`. Run the job's single `run` string with `spawnSync("bash", ["-c", run], { cwd })`. Assert the status is not 0. Then append `#### Scenario: Greets` with `- **WHEN** the user opens the app` and `- **THEN** the system greets the user`, run it again, and assert status 0. Timeout: 120 s.
  - "the ios lint job's command fails on badly formatted Swift": in a `mkdtemp` folder, copy `apps/ios/.swiftlint.yml` and `apps/ios/.swift-format`. Write `Pi/Bad.swift` with `struct   Bad{let value:Int=1}\n` and `PiUITests/Good.swift` with `struct Good {}\n`. Run `spawnSync(process.execPath, ["apps/ios/scripts/ios.mjs", "lint", folder], { cwd: root })` and assert the status is not 0. Then write `Pi/Bad.swift` as `struct Bad {\n    let value: Int = 1\n}\n`, run it again, and assert status 0. Timeout: 900 s, because the first run may build swift-format.
  - "this branch's pull request passed the four fork CI checks": `gh pr view --json headRefOid,statusCheckRollup`. Assert that `headRefOid` equals `git rev-parse HEAD`. Assert that for each name in `CHECKS`, an entry with that `name` and `workflowName` `Fork CI` has `conclusion` `SUCCESS`.
  - "the inherited upstream workflows are disabled on the fork": `gh api repos/jkirsteins/pi-gui/actions/workflows?per_page=100`. Assert that each `.github/workflows/<file>` in `UPSTREAM` has the state `disabled_manually`, and `.github/workflows/fork-ci.yml` has the state `active`.
  - "jk requires the four fork CI checks on an up-to-date branch": `gh api repos/jkirsteins/pi-gui/rulesets`. Find the one with the name `jk required checks`, then `gh api repos/jkirsteins/pi-gui/rulesets/<id>`. Assert:
    - `enforcement` is `active`, and `target` is `branch`.
    - `conditions.ref_name` is `{ include: ["refs/heads/jk"], exclude: [] }`.
    - `bypass_actors` is exactly `[{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }]`.
    - One rule has the type `required_status_checks`, `parameters.strict_required_status_checks_policy` `true`, and `required_status_checks` sorted by `context` equal to `CHECKS` sorted, each with `integration_id` 15368.
- [x] 3.3 Check locally: the first three tests pass.

## 4. Pull request, ruleset and remote checks

- [x] 4.1 Push and open the draft pull request into `jk` (`--base jk`). Wait for the four Fork CI checks. Fix any failure at its cause, then push again.
- [x] 4.2 Create the ruleset: `gh api -X POST repos/jkirsteins/pi-gui/rulesets --input <file>`, with this body:
      `{"name":"jk required checks","target":"branch","enforcement":"active","conditions":{"ref_name":{"include":["refs/heads/jk"],"exclude":[]}},"bypass_actors":[{"actor_id":5,"actor_type":"RepositoryRole","bypass_mode":"always"}],"rules":[{"type":"required_status_checks","parameters":{"strict_required_status_checks_policy":true,"do_not_enforce_on_create":false,"required_status_checks":[{"context":"pnpm check","integration_id":15368},{"context":"lifecycle tests","integration_id":15368},{"context":"openspec validate","integration_id":15368},{"context":"ios lint","integration_id":15368}]}}]}`
      Write the body to a scratch file outside the worktree.
- [ ] 4.3 Check: all six tests in `scripts/fork-ci.test.mjs` pass, on the latest pushed commit.
