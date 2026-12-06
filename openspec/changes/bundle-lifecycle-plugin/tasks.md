# Tasks

## 1. Plugin takes its asset root and ships the OpenSpec skills

- [x] 1.1 Write `plugins/lifecycle/test/bundle.test.ts` with the tests "the lifecycle loads its assets from the folder it is given" (esbuild-bundles the extension entry points into a temporary folder, creates them with the plugin folder as root, checks the four tools register) and "the package manifest declares the bundled OpenSpec skills". Verify: both fail before the change.
- [x] 1.2 Export a function from the plugin that takes the plugin root and returns the lifecycle and usage-warning factories. Keep the default exports resolving the root from `import.meta.url`. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/bundle.test.ts "the lifecycle loads its assets from the folder it is given"` passes, and `pnpm --dir plugins/lifecycle test` still passes.
- [x] 1.3 Copy the seven `.agents/skills/openspec*` skill folders into `plugins/lifecycle/skills/` and add `"skills": ["./skills"]` under `pi` in `plugins/lifecycle/package.json`. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/bundle.test.ts "the package manifest declares the bundled OpenSpec skills"` passes.

## 2. Built-ins can contribute skills

- [ ] 2.1 Add the tests "a switched-off built-in contributes neither tools nor skills, and both return when switched on" and "a workspace's own skill wins over a bundled skill of the same name" to `packages/pi-sdk-driver/test/builtin-extensions.test.mts`. Verify: both fail before the change.
- [ ] 2.2 Add optional `skillPaths` to `BuiltinExtension`. Have `gatedBuiltinExtensions` return them from a `resources_discover` handler only while the built-in is on. Have the runtime supervisor's snapshot list each bundled `SKILL.md` (source `builtin`, scope `temporary`, enabled from the built-in's switch), leaving out names already listed from another source. Verify: both tests from 2.1 pass with `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/builtin-extensions.test.mts "<name>"`, and `pnpm --filter @pi-gui/pi-sdk-driver test` passes.

## 3. The desktop app registers and shows the lifecycle

- [ ] 3.1 Add the e2e tests "the bundled lifecycle is listed once under pi-gui tools", "a new thread has the bundled lifecycle tools, prompts and usage warning without any install" and "switching the bundled lifecycle off removes all of it and survives a restart" to `apps/desktop/tests/core/extensions.spec.ts`, and "a workspace without its own skills lists the bundled OpenSpec skills once" to `apps/desktop/tests/core/skills-settings.spec.ts`. Use the scripted OpenAI server's recorded tool names and system prompt to check a thread's tools, prompt sections and skills, and launch with `PI_LIFECYCLE_FAKE_EXTRA_USAGE=1` to check the usage warning. Verify: they fail before 3.2.
- [ ] 3.2 Register the `pi-gui-lifecycle` built-in ("Task lifecycle") in `apps/desktop/electron/main.ts`. It runs both factories, declares the plugin's `skills` folder, and resolves the plugin root from `process.resourcesPath` when packaged and from `app.getAppPath()` otherwise. Add the "pi-gui skills" group with disabled switches to the Skills tab. Verify: each test from 3.1 passes with `pnpm --dir apps/desktop run test:core:extensions -g "<name>"` or `test:core:skills-settings -g "<name>"`.
- [ ] 3.3 Update existing e2e tests that break because the lifecycle now loads everywhere, either by expecting it or by seeding `disabledBuiltinExtensions: ["pi-gui-lifecycle"]`. Verify: `pnpm --dir apps/desktop run test:core:extensions` and `pnpm --dir apps/desktop run test:core:skills-settings` pass in full.

## 4. Packaged app

- [ ] 4.1 Copy `plugins/lifecycle/{prompts,roles.json,skills}` into `Resources/lifecycle` through `extraResources` in `apps/desktop/electron-builder.yml`. Add `apps/desktop/tests/production/packaged-lifecycle.spec.ts` and a `test:prod:packaged-lifecycle` script (`pnpm run package:dir`, then that spec) that checks the "Task lifecycle" row, the seven skills under "pi-gui skills", no load error, and skill paths inside the app's resources. Verify: `pnpm --dir apps/desktop run test:prod:packaged-lifecycle` passes.

## 5. Integration

- [ ] 5.1 Run the full repository check. Verify: `pnpm check` passes.

## Workflow follow-up

- After merge, remove `"../../Projects/pi-gui/plugins/lifecycle"` from `packages` in `~/.pi/agent/settings.json`.
