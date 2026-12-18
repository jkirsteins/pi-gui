## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the exact code, names and file paths. Use them as written.

## 1. Check script

- [x] 1.1 Create `apps/ios/scripts/ipad-layout.test.mjs` exactly as in Decision 4. Run `node --test apps/ios/scripts/ipad-layout.test.mjs` and see all three tests fail.

## 2. Device family (Decision 1)

- [x] 2.1 Add `TARGETED_DEVICE_FAMILY: "1,2"` to `targets.Pi.settings.base` in `apps/ios/project.yml`. Run the `Verified by` command of "The generated project targets iPhone and iPad with every orientation". Commit and push.

## 3. Layout rule (Decision 2)

- [x] 3.1 Create `apps/ios/Pi/Views/RootLayout.swift` as in Decision 2. Run the `Verified by` command of "The layout rule picks the split only for an iPad in regular width". Commit and push.

## 4. Root view (Decision 3)

- [x] 4.1 Change `apps/ios/Pi/Views/RootView.swift` as in Decision 3. Do not edit `ThreadListView`, `ThreadScreen`, `ComposerBar` or `CardBar`.
- [x] 4.2 Run the `Verified by` command of "The root view draws the split for split and keeps the stack and Back for stack". Fix what it reports. Commit and push.

## 5. Finish

- [x] 5.1 Run `node --test apps/ios/scripts/ipad-layout.test.mjs` and `node apps/ios/scripts/ios.mjs guardrails`. Fix what this change broke.
- [x] 5.2 Review the diff for unused code and duplicate paths. Commit and push.
