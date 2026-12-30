## Why

The iOS companion app (epic TASK-360) gets its real features next, starting with the markdown transcript (TASK-360.19). This epic has no CI (CI is TASK-367), so iOS and Rust defects are caught only by what runs locally. The user asked for guardrails before more iOS code is written: pinned linters and formatters, shared Rust lint rules, a pinned Rust toolchain and commit hooks. This is backlog task TASK-360.20. TASK-360.8 already made every Swift compiler warning fail the build.

## What Changes

- **Swift lint and format, pinned.** SwiftLint 0.65.1 (strict) and Apple's swift-format 604.0.0 check the iOS app. The repository pins both: SwiftLint by version and SHA-256 of its release zip, swift-format by a small Swift package with a committed `Package.resolved`. The scripts download or build them once into a tools cache, never use a copy from `PATH`, and check the version before use. The two configs agree: SwiftLint turns off the three layout rules that contradict swift-format's output.
- **One command for iOS.** `pnpm check:ios` (`node apps/ios/scripts/ios.mjs lint`) runs both tools over `apps/ios/Pi` and `apps/ios/PiUITests`, exits non-zero on any finding, and changes no file.
- **Pinned Rust toolchain.** A root `rust-toolchain.toml` pins Rust 1.95.0 with rustfmt, clippy, the two iOS targets and the two Mac targets. The workspace `rust-version` is the same version.
- **Shared Rust lints.** The root `Cargo.toml` gets `[workspace.lints]`: clippy pedantic, `unsafe_code` denied, `missing_docs` denied, and `allow` attributes need a reason. Every workspace crate inherits them. `pnpm check:rust` also lints with all features, so the napi and codegen code is linted too.
- **Existing code passes.** The Swift and Rust code is fixed. Where a fix would change behaviour, the exception is documented at its site (a reason on each Rust `allow`).
- **Commit hooks, the repository's first.** `pnpm install` installs a `pre-commit` and a `pre-push` hook. They are small shell shims with no absolute paths, so they work in every git worktree of the repository. They run `scripts/git-hooks.mjs` of the checkout that commits or pushes, and do nothing where that script does not exist.
  - Pre-commit formats the staged Swift and Rust files with the pinned formatters and stages the result. It formats the staged content itself, so unstaged parts of a partly staged file stay out of the commit. It uses no stash. Only SwiftLint and clippy findings block the commit. A commit with no Swift or Rust file runs no tool.
  - Pre-push runs the iOS check when the pushed commits touch Swift, and the Rust check when they touch Rust. Both checks only read.
- **Proof.** Tests show each guardrail rejecting a planted violation, using temporary copies and throwaway repositories, never the worktree.
- **Docs.** The iOS README lists every guardrail, the pinned versions, how to install and run them, and how to move to a newer Rust.

## Capabilities

### New Capabilities

- `code-guardrails`: pinned Swift linters and the `check:ios` command, the pinned Rust toolchain, the shared Rust workspace lints, the pre-commit and pre-push hooks, and the README that lists them.

### Modified Capabilities

None. The existing `ios-app` requirement that every compiler warning fails the build stays as it is, and its check keeps running.

## Impact

- New: `rust-toolchain.toml`, `apps/ios/.swiftlint.yml`, `apps/ios/.swift-format`, `apps/ios/tools/swift-format/Package.swift` and `Package.resolved`, `apps/ios/scripts/swift-tools.mjs`, `scripts/git-hooks.mjs`, `scripts/install-git-hooks.mjs`, and the tests `apps/ios/scripts/ios-lint.test.mjs`, `scripts/rust-guardrails.test.mjs` and `scripts/git-hooks.test.mjs`.
- Changed: root `Cargo.toml` (lints, `rust-version`), every member `Cargo.toml` (`[lints] workspace = true`), Rust sources (docs, small lint fixes, reasons on `allow`s), the generated TypeScript and Swift protocol types (doc comments), three Swift files, `apps/ios/scripts/ios.mjs` (`lint`), `scripts/check-rust.mjs` (`--all-features`, exported clippy arguments), root `package.json` (`check:ios`, `postinstall`), `apps/ios/README.md`.
- No new npm or Rust dependency. No Rust behaviour change. Tools are cached in `~/Library/Caches/pi-gui/tools` (or `PI_GUI_TOOLS_DIR`).
- Out of scope: TypeScript lint, format and hooks; CI workflows (TASK-367); new iOS features; Swift files outside the iOS app.
