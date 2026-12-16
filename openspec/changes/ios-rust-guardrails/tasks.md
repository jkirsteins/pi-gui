# Tasks

All paths are relative to the repository root. Read `design.md` first. It explains every choice below. For each scenario, write its test first, see it fail, then implement. Commit and push after each group whose scenarios pass. Run Rust commands with `~/.cargo/bin` first on `PATH`. The first commit also commits this change folder. Never edit a CI workflow.

## 1. Rust toolchain pin

- [ ] 1.1 Write `scripts/rust-guardrails.test.mjs` with the test "the Rust toolchain is pinned to the workspace rust-version" (design.md Decision 9). See it fail.
- [ ] 1.2 Add `rust-toolchain.toml` exactly as design.md Decision 5 shows, and set `rust-version = "1.95.0"` in the root `Cargo.toml`.
- [ ] 1.3 Verify: the first scenario check of "The Rust toolchain is pinned" passes, including `node apps/desktop/scripts/build-remote-addon.mjs` and the `lipo -archs` test.

## 2. Shared Rust lints

- [ ] 2.1 Change `scripts/check-rust.mjs` per design.md Decision 7: export `clippyFlags` with `--all-features`, and run the steps only when the file is the main module. Verify: `node plugins/lifecycle/bin/check.mjs scripts/check-rust.test.mjs "check:rust passes on the repository workspace and fails on a format, clippy or test failure"` still passes.
- [ ] 2.2 Add the tests "every workspace crate inherits the shared lints" and "the workspace lints reject planted violations" to `scripts/rust-guardrails.test.mjs` (design.md Decision 9). See them fail.
- [ ] 2.3 Add `[workspace.lints.rust]` and `[workspace.lints.clippy]` to the root `Cargo.toml` exactly as design.md Decision 6 shows, and `[lints]` with `workspace = true` to all 6 member manifests.
- [ ] 2.4 List every finding with `cargo clippy --keep-going --workspace --all-targets --all-features --locked -- -D warnings`. Fix them by the rules of design.md Decision 6: docs, `# Errors` and `# Panics` sections, `#[must_use]`, clippy's suggested fixes, and `#[allow(<lint>, reason = "...")]` only for the four allowed kinds. Add a `reason` to the 6 existing `allow`s. Add `#![allow(missing_docs, reason = "spike code that the app does not ship")]` to each spike target root that needs it. Change no behaviour.
- [ ] 2.5 Regenerate the generated types: `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated` and `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-node --test generated`.
- [ ] 2.6 Verify: both scenario checks of "Every Rust crate shares one set of strict lints" pass (`pnpm check:rust` included), and `node scripts/check-remote-core-portable.mjs` still passes.

## 3. Pinned Swift tools and check:ios

- [ ] 3.1 Write `apps/ios/scripts/ios-lint.test.mjs` with the first three tests of design.md Decision 9. See them fail.
- [ ] 3.2 Add `apps/ios/tools/swift-format/Package.swift` per design.md Decision 1, and create its `Package.resolved` with `swift package resolve --package-path apps/ios/tools/swift-format`. Commit both. Make sure no `.build` or `.swiftpm` folder is left there.
- [ ] 3.3 Write `apps/ios/scripts/swift-tools.mjs` per design.md Decision 1.
- [ ] 3.4 Write `apps/ios/.swift-format` (the pinned binary's `dump-configuration` output with the two changes of design.md Decision 3) and `apps/ios/.swiftlint.yml` exactly as design.md Decision 3 shows.
- [ ] 3.5 Add `lint [<app folder>]` to `apps/ios/scripts/ios.mjs` per design.md Decision 2, update its usage line, and add `"check:ios": "node apps/ios/scripts/ios.mjs lint"` to the root `package.json`.
- [ ] 3.6 Fix the Swift code per design.md Decision 4, then format the app with the pinned swift-format.
- [ ] 3.7 Verify: the three scenario checks of "One command lints and format-checks the iOS app with pinned tools" pass. Then `node apps/ios/scripts/ios.mjs guardrails` and `node apps/ios/scripts/ios.mjs test` still pass, and so does `node --test apps/ios/scripts/ios.test.mjs`.

## 4. Git hooks

- [ ] 4.1 Write `scripts/git-hooks.test.mjs` with its helper and the five tests of design.md Decision 9. See them fail.
- [ ] 4.2 Write `scripts/install-git-hooks.mjs` and the shim per design.md Decision 8, and change the root `package.json` `postinstall` to `node scripts/check-electron-install.mjs && node scripts/install-git-hooks.mjs`.
- [ ] 4.3 Write `scripts/git-hooks.mjs` with `pre-commit` and `pre-push` per design.md Decision 8. Import `clippyFlags` from `./check-rust.mjs` and `ensureSwiftTools` from `../apps/ios/scripts/swift-tools.mjs`. Do not call `ensureSwiftTools`, cargo or rustup before step 1 of pre-commit finds a Swift or Rust file.
- [ ] 4.4 Verify: the scenario checks of "pnpm install installs git hooks that work in every worktree", "Pre-commit formats staged Swift and Rust files and blocks only on lint findings" and "Pre-push runs the iOS and Rust checks only for the languages the pushed commits touch" all pass.
- [ ] 4.5 Run `node scripts/install-git-hooks.mjs` in this worktree. From then on, commit and push through the hooks, without `--no-verify`.

## 5. README and repository checks

- [ ] 5.1 Add the README test "the iOS README lists every guardrail and the pinned versions" to `apps/ios/scripts/ios-lint.test.mjs`. See it fail.
- [ ] 5.2 Rewrite the `## Guardrails` section of `apps/ios/README.md`. Keep what it says about the compiler settings, the warning-line rule and `@MainActor` UI test classes. Add one short subsection per guardrail: SwiftLint (0.65.1, strict, `.swiftlint.yml`, the three rules that are off and why), swift-format (604.0.0, `.swift-format`, built once from `apps/ios/tools/swift-format`), the tools cache (`~/Library/Caches/pi-gui/tools`, `PI_GUI_TOOLS_DIR`), the Rust toolchain (`rust-toolchain.toml`, 1.95.0, rustup installs it on first use; moving to a newer Rust means changing the version in `rust-toolchain.toml` and the same version in the root `Cargo.toml` `rust-version`, on purpose and in one commit), the workspace lints (`[workspace.lints]`: `clippy::pedantic`, `unsafe_code`, `missing_docs`, reasons on every `allow`; exceptions go at their site), and the hooks (`pnpm install` installs them; what `pre-commit` and `pre-push` do; `git commit --no-verify` skips them). List the commands `pnpm check:ios` and `pnpm check:rust` with what each runs. Add `pnpm check:ios` to the Commands table.
- [ ] 5.3 Verify: the README scenario check passes. Then `pnpm format:check`, `pnpm lint` and `pnpm test:guards` pass.
- [ ] 5.4 Review the whole diff for leftovers, unused code and duplicated logic, then rerun every scenario check of this change.
