# Design

## Context

- pi-gui built-ins (`BuiltinExtension` in `packages/pi-sdk-driver/src/builtin-extensions.ts`) are inline extension factories that `apps/desktop/electron/main.ts` passes to the driver. Sessions get them through `gatedBuiltinExtensions`, which checks the app-wide preference (`disabledBuiltinExtensions`) inside the factory, so a switched-off built-in contributes nothing on the next reload. Settings lists them under "pi-gui tools" (`isPiGuiBuiltinExtension` in `apps/desktop/src/features/extensions/extension-display.ts`) with one app-wide switch.
- The lifecycle plugin (`plugins/lifecycle`) is a pi package with two entry files, `extensions/lifecycle.ts` and `extensions/usage-warning.ts`. Today users install it through `packages` in `~/.pi/agent/settings.json`. Settings then shows one row per entry file, and both rows carry the package name and description.
- `extensions/lifecycle.ts` reads `prompts/*.md` and `roles.json` at module load, relative to `import.meta.url`. A spike bundled both entry files with esbuild into `/tmp`. The bundle built (the only non-Node import, `@earendil-works/pi-coding-agent`, is type-only), but loading it failed with `ENOENT` reading the prompts. Any bundled copy therefore has to be told where its assets are.
- The electron main process is built by electron-vite (`apps/desktop/electron.vite.config.mjs`), which bundles TypeScript sources, including relative `.ts` imports.
- pi lets an extension add skills at runtime: a `resources_discover` handler returns `skillPaths`, which `AgentSession` merges after the settings-resolved skills. In `loadSkills` (pi-coding-agent `dist/core/skills.js`) the first skill loaded under a name wins and later ones are recorded as collisions. Workspace and user skills load before extension-added ones.
- Settings builds its skill list from pi's package resolution (`buildSkillRecords` in `packages/pi-sdk-driver/src/runtime-supervisor.ts`), so skills added through `resources_discover` do not show up there unless the driver adds them.
- The resource list UI (`apps/desktop/src/features/extensions/resource-list.tsx`) already renders a row whose `onToggle` is undefined as a disabled switch.

## Goals / Non-Goals

**Goals:**

- The lifecycle loads in every session with no user install, as one built-in with one switch.
- pi-gui built-ins can contribute skills, gated by the same switch.
- The same plugin source keeps working as a standalone pi package.

**Non-Goals:**

- Bundling the `openspec` or `backlog` command-line tools. The lifecycle already copes when they are missing.
- Keeping the bundled OpenSpec skills in sync with a repository's OpenSpec version automatically. The snapshot is refreshed by hand when OpenSpec is upgraded.
- Detecting and removing a user's existing `packages` entry for the plugin.

## Decisions

### 1. The lifecycle is bundled into the main process, and its assets ship as resources

The plugin exports a function that takes the plugin's root folder and returns the two extension factories. The default exports of `extensions/lifecycle.ts` and `extensions/usage-warning.ts` stay, and resolve that root from `import.meta.url` as now, so `pi install` keeps working. `main.ts` imports the root-taking function, and electron-vite bundles the code into `out/main`. The root is `path.join(process.resourcesPath, "lifecycle")` when `app.isPackaged`, and `plugins/lifecycle` resolved from `app.getAppPath()` otherwise. `electron-builder.yml` copies `prompts/**`, `roles.json` and `skills/**` from `plugins/lifecycle` into `Resources/lifecycle` through `extraResources`.

Alternatives considered:

- Ship the whole plugin folder and have pi load it by path (`additionalExtensionPaths`). pi would treat it as a path extension, so Settings would show it as two rows again, toggled through pi settings rather than the built-in switch. It would also need TypeScript loading at runtime inside the packaged app.
- Inline the prompts with Vite `?raw` imports. That would split how the plugin loads its assets between the app and the standalone package, and the skills still have to exist as files for pi.

### 2. One built-in runs both entry files

`main.ts` registers one `BuiltinExtension` named `pi-gui-lifecycle`, display name "Task lifecycle", with the package's description. Its factory calls the lifecycle factory and then the usage-warning factory with the same `pi`. The usage warning is part of the lifecycle, so the user sees one row and gets all-or-nothing behaviour.

### 3. Built-ins can declare skill folders

`BuiltinExtension` gains an optional `skillPaths: readonly string[]`.

- In sessions, the gated wrapper in `gatedBuiltinExtensions` registers a `resources_discover` handler that returns those paths, inside the enabled branch. A switched-off built-in therefore adds neither tools nor skills, and its skills come back on the next reload after it is switched on. The lifecycle factory itself does not register skills, so the standalone package uses its manifest's `pi.skills` instead.
- In Settings, the runtime supervisor's snapshot adds one record for each `SKILL.md` under a built-in's skill folders: source `builtin`, scope `temporary`, `enabled` equal to the built-in's switch. A bundled record is left out when a skill with the same name is already listed from another source. This matches pi's rule that the first skill loaded under a name wins, and workspace and user skills load first.
- The Skills tab groups records with source `builtin` under "pi-gui skills". Their rows have no `onToggle`, so the switch is disabled and shows the built-in's state.

### 4. The OpenSpec skills are a snapshot inside the plugin

The seven skills are copied from `.agents/skills/openspec*` (generated by OpenSpec 2.3.0) into `plugins/lifecycle/skills/`. `plugins/lifecycle/package.json` adds `"skills": ["./skills"]` under `pi`. This repository keeps its own `.agents/skills` copies, which other agents use. In pi-gui those copies win over the bundled snapshot by the precedence rule above, so they show up once.

### 5. Tests that need a stable tool list switch the lifecycle off

The lifecycle now loads in every e2e session. Existing tests that assert exact tool lists, extension rows or system prompts may change. Those tests should either expect the new row and tools, or seed `disabledBuiltinExtensions: ["pi-gui-lifecycle"]` in the persisted app state when the lifecycle is irrelevant to them. The implementer chooses per test.

## Risks / Trade-offs

- [A user still has the plugin in `packages`, so it loads twice and registers the same tools twice] -> The PR description and the task's closing note tell the user to remove the entry. The duplicate shows in Settings as a separate "User" row, which makes it easy to spot.
- [Changing the lifecycle now needs an app rebuild to take effect, not just a pi reload] -> Accepted. It is the cost of shipping it with the app. Running `pnpm dev` picks up source changes on restart.
- [The bundled OpenSpec skills drift from a repository's OpenSpec version] -> A repository's own copies take precedence, and the snapshot is refreshed when OpenSpec is upgraded.
- [The lifecycle adds tools and prompt text to every session, including in folders that do not use OpenSpec] -> This is the existing passive behaviour of the plugin, and the user can switch it off in one place.

## Migration Plan

1. Merge. The next app build loads the bundled lifecycle.
2. Remove `"../../Projects/pi-gui/plugins/lifecycle"` from `packages` in `~/.pi/agent/settings.json`.
3. Rollback: revert the PR and add the `packages` entry back.
