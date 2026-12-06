# Tasks

## 1. Tests first

- [ ] 1.1 Add the `test:core:new-thread-project-picker` script to `apps/desktop/package.json`, following the other `test:core:*` scripts. Write `apps/desktop/tests/core/new-thread-project-picker.spec.ts` with one test per scenario in `specs/new-thread-project-picker/spec.md`, using the exact scenario test names from the "Verified by" lines and `stubNextOpenDialog`/`stubNextOpenDialogResult`/`getOpenDialogInvocationCount`. Verify: the script fails against the current code.

## 2. Picker menu

- [ ] 2.1 Add `apps/desktop/src/features/threads/project-picker-menu.tsx` (menu button, project `menuitemradio` items, separator, "Add folder..." `menuitem`, keyboard handling per design.md) and its styles. Verify: `pnpm --dir apps/desktop run typecheck`.
- [ ] 2.2 Replace the `<select>` in `new-thread-view.tsx` with `ProjectPickerMenu`. Add an `onAddFolder` prop and wire it in `App.tsx` to `api.pickWorkspace()` via `updateSnapshot`. Verify: the picker, add-folder and keyboard scenarios pass with `pnpm --dir apps/desktop run test:core:new-thread-project-picker`.
- [ ] 2.3 Add the "Add folder..." button to the no-projects New thread panel in `App.tsx`. Verify: the "the no-projects screen adds a folder and shows the composer" test passes.

## 3. Existing tests and helpers

- [ ] 3.1 Move `expectNewThreadWorkspace` and `startThreadFromSurface` in `apps/desktop/tests/helpers/electron-app.ts`, `apps/desktop/tests/core/sidebar-layout.spec.ts` and `apps/desktop/tests/core/model-scope-toggle.spec.ts` off the old select. Verify: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner apps/desktop/tests/core/sidebar-layout.spec.ts apps/desktop/tests/core/model-scope-toggle.spec.ts apps/desktop/tests/core/open-folder.spec.ts` passes, and `pnpm --dir apps/desktop run test:native:open-folder` passes on macOS.
- [ ] 3.2 Search `apps/desktop/tests` for remaining `new-thread__workspace` or `combobox` "Workspace" uses and update them. Verify: `rg -n "new-thread__workspace" apps/desktop` returns nothing, and `pnpm --dir apps/desktop run test:e2e:core` passes.

## 4. Final checks

- [ ] 4.1 Run `pnpm --dir apps/desktop run typecheck`, `pnpm lint` (if defined at the root) and every "Verified by" command in the spec. Review the diff for leftovers from the old select (unused CSS such as `.new-thread__workspace` and `.new-thread__workspace-picker`).
