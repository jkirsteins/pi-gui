# Design

## Context

See proposal.md for why. This is backlog task TASK-360.20, a subtask of the iOS companion app epic TASK-360. TASK-360.8 (the iOS walking skeleton) is merged. TASK-360.19 (markdown transcript) waits on this task. The epic has no CI (CI is TASK-367), so every guardrail runs locally: in the build, in hooks and in the gate checks. No CI workflow changes.

Binding decisions from the user:

- The hooks are the repository's first. `pnpm install` installs them. They act only on Swift and Rust files, so TypeScript work is unaffected.
- Tool versions are pinned in the repository. Nothing relies on a globally installed tool. Homebrew's `swiftlint` and Xcode's `swift-format` ("main") do not count.
- Existing code must pass the new rules. Fix it, or document each exception at its site. Do not loosen a rule globally to make the code pass.
- Rust is pinned with `rust-toolchain.toml` at exactly 1.95.0, with rustfmt, clippy, the iOS device and simulator targets, and both Mac targets (the desktop addon `pi-remote-node` needs them). The workspace `rust-version` stays in step with it.
- Pre-commit formats the staged Swift and Rust files with the pinned formatters and stages the result. Only SwiftLint and clippy findings block. Unstaged parts of partly staged files stay out of the commit. A commit with no Swift or Rust file is not slowed down. Pre-push and the check commands only read.

What exists: `apps/ios` (xcodegen `project.yml`, `Pi/`, `PiUITests/`, 19 Swift files), `apps/ios/scripts/ios.mjs` (`build`, `guardrails`, `test`), `scripts/check-rust.mjs` (`pnpm check:rust`: fmt check, clippy with warnings denied, tests), and the Cargo workspace with `crates/pi-remote-core` (Crux core, BoltFFI), `crates/pi-remote-node` (napi-rs addon for the desktop), `crates/pi-remote-protocol`, and three spikes under `spikes/remote-foundation/`. The repository is used through many git worktrees: this machine has 225, and they all share one hooks folder.

## Goals / Non-Goals

Goals: the 13 scenarios in `specs/code-guardrails/spec.md`. The existing checks keep passing: `pnpm check` (format, lint, typecheck, baseline tests), `node apps/ios/scripts/ios.mjs guardrails`, `node apps/ios/scripts/ios.mjs test`, and the remote-foundation check of `pnpm check:rust`.

Non-goals (each is also in "Left out"): TypeScript lint, format or hooks; CI; new iOS features; Swift files outside the iOS app; Rust behaviour changes.

## Pre-design spikes

All spikes ran on 2026-12-16 on this Mac (macOS 27, Apple silicon, Xcode 27.0 with Swift 6.4, rustup 1.29.0, Rust 1.95.0 stable, Node 26.4, git 2.54) in `/tmp/guardrails-spike/`, on `git archive` copies of this worktree's `HEAD`.

| #   | Assumption                                                                                                        | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `rust-toolchain.toml` pins 1.95.0 and rustup installs it on first use.                                            | Holds. With `channel = "1.95.0"`, `profile = "minimal"`, components rustfmt and clippy and the 4 targets, the first `cargo --version` in the folder installed toolchain `1.95.0-aarch64-apple-darwin` with the 4 targets in 12.9 s. It is a separate toolchain from `stable`, even though `stable` is also 1.95.0. `rustup show active-toolchain` then says `1.95.0-aarch64-apple-darwin (overridden by '<folder>/rust-toolchain.toml')`. `rustup which rustfmt` points into that toolchain.                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2   | `pnpm check:rust` and the desktop addon build pass under the pin.                                                 | Holds. `node scripts/check-rust.mjs` passed in 49 s (cold target folder, 26 test binaries ok). `node apps/desktop/scripts/build-remote-addon.mjs` built in 25 s; `lipo -archs` printed `x86_64 arm64`. The script's `rustup target add` works on the pinned toolchain.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 3   | What the new Rust lints find today.                                                                               | With clippy pedantic, `missing_docs` and `unsafe_code` on, and `--all-targets --all-features`: 405 `missing_docs` (pi-remote-core 179, pi-remote-protocol 119, pi-remote-node 62, the crate docs of 17 test files and 1 build script, spikes 27), and 66 pedantic findings: `missing_errors_doc` 11, `must_use_candidate` 10, `cast_possible_truncation` 10, `too_many_lines` 10 (8 in tests and examples), `missing_panics_doc` 5, `wildcard_imports` 4, `needless_pass_by_value` 4, `struct_excessive_bools` 3, `redundant_closure_for_method_calls` 2, `semicolon_if_nothing_returned` 2, `unreadable_literal` 2, and one each of `missing_fields_in_debug`, `similar_names`, `single_match_else`, `assigning_clones`, `doc_markdown`. Clippy of the workspace took about 18 s warm.                                                                                                       |
| 4   | `unsafe_code = "deny"` fires on the code the BoltFFI and napi macros generate.                                    | It does not. With `unsafe_code = "deny"` for every crate and `--all-features` (napi's `node` feature on), clippy reported 0 `unsafe_code` findings. The repository has no hand-written `unsafe`. Rust does not report this lint inside macros from other crates. A planted `unsafe { }` in `crates/pi-remote-core/src/ffi.rs` failed with "usage of an `unsafe` block". So no crate needs an exception today. A future hand-written `unsafe` in the FFI layer needs an `#[allow(unsafe_code, reason = "...")]` at its site.                                                                                                                                                                                                                                                                                                                                                                   |
| 5   | `clippy::allow_attributes_without_reason` is usable and does not fire on generated code.                          | Holds. With `cargo clippy --keep-going`, it fired on exactly the 6 hand-written `allow`s (`pi-remote-core` `lib.rs` and `ffi.rs`, both `tests/common/mod.rs`, the crux spike's `lib.rs` and `ffi.rs`) and on nothing generated. Without `--keep-going`, cargo stops at the first failing crate and hides the rest.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 6   | Doc comments reach generated files.                                                                               | Yes. The TypeScript and Swift types in `crates/pi-remote-protocol/generated/` and `crates/pi-remote-node/generated/` carry the Rust doc comments, and the `generated` tests fail when those files are stale. After adding docs, regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated` and `-p pi-remote-node`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | SwiftLint can be pinned.                                                                                          | Holds. The 0.65.1 release asset `portable_swiftlint.zip` is 12 MB, downloaded in 0.5 s, and its SHA-256 `c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0` matches the digest GitHub lists for the asset. It holds one universal (x86_64, arm64) `swiftlint` binary and a LICENSE. `swiftlint version` prints `0.65.1`. Linting the app's 19 files took 0.1 s.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 8   | swift-format can be pinned.                                                                                       | It has no release binaries (604.0.0 is the latest release, with no assets). A wrapper package with `.package(url: "https://github.com/swiftlang/swift-format.git", exact: "604.0.0")` resolved in 14 s to a `Package.resolved` that pins swift-format 604.0.0 (revision `15d7877c6b32926948f6520f0156657945955ea3`), swift-syntax 604.0.0, swift-argument-parser 1.8.2, swift-cmark 0.9.0 and swift-markdown 0.9.0 by commit. `swift build -c release --product swift-format --scratch-path <cache> --force-resolved-versions` built it in 3 min 45 s the first time and 6 s when the scratch folder existed. It left `Package.resolved` byte for byte the same and wrote nothing next to `Package.swift`. The binary prints `604.0.0`. Integrity rests on the commit hashes in `Package.resolved`.                                                                                           |
| 9   | SwiftLint and swift-format can agree.                                                                             | They contradict each other with the defaults. With swift-format at 4-space indentation and line length 120 (the app's style; the defaults of 2 spaces and 100 gave 811 `Indentation` findings), `swift-format format` changed 10 files and then `swift-format lint --strict` found nothing. A layout probe (Decision 3) formatted by swift-format then gave 7 SwiftLint findings with SwiftLint's defaults: `closure_parameter_position` 5, `opening_brace` 1 (brace on its own line after a wrapped `if` condition), `trailing_comma` 1 (trailing comma in a wrapped collection). With those three rules off, SwiftLint found nothing on the probe or on 3 more probes (wrapped type headers and `where` clauses, wrapped parameter lists, single-element wrapped arrays, trailing closures). `comment_spacing` flags `//text`, but swift-format accepts `// text`, so it is not a conflict. |
| 10  | What SwiftLint finds in the app after swift-format.                                                               | 3 findings: `force_try` in `Pi/Shell/CoreShell.swift` line 18, `cyclomatic_complexity` 11 in `CoreShell.perform(_:id:)`, and `line_length` 135 in `PiUITests/PairingTests.swift` line 38 (a long string literal).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 11  | Formatters can format staged content without touching the working tree.                                           | Holds. `swift-format format --configuration <file> --assume-filename <path> -` reads standard input (without `-` it prints a deprecation warning). `rustfmt --edition 2024 --emit stdout` reads standard input, does not follow `mod x;` declarations from there, and its output for `crates/pi-remote-core/src/app.rs` with broken indentation was byte for byte the committed file, which `cargo fmt --check` accepts. Both exit 1 on a syntax error.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 12  | lefthook 2.3.3 is a fit.                                                                                          | No, for this repository. Its generated hook holds the absolute path of the installing worktree's `node_modules`, then falls back through `npx`, `pnpm`, `swift package`, `mint`, `uv` and others. Every commit with a partly staged file, even a `.ts` file with no matching job, ran `git stash create`, `git stash store` ("lefthook auto backup"), `git checkout --force` on the file, and `git stash drop` by index. It writes its patch to `<git common dir>/info/lefthook-unstaged.patch`; from a linked worktree, `git rev-parse --git-path info` is the shared `.git/info`. So two worktrees that commit at the same time share one patch file and one stash stack. Its partly staged handling itself worked (staged part formatted, unstaged part restored). Its own overhead was about 60 ms.                                                                                       |
| 13  | An index-only pre-commit works from a linked worktree.                                                            | Holds. A 25-line prototype read each staged blob (`git ls-files -s`, `git cat-file blob`), formatted it with `rustfmt` from standard input, wrote it with `git hash-object -w --stdin` and `git update-index --cacheinfo`, and wrote the formatted text to the working tree file when it had no unstaged edit, or merged the formatting into it with `git merge-file -p <file> <staged> <formatted>`. In a linked worktree, with a staged badly formatted edit and an unstaged one: the commit held the formatted staged part only, the working tree kept the unstaged edit (with the formatting merged in), and `git stash list` stayed empty. `git commit -a` also committed formatted content. A shim of `#!/bin/sh` plus `exec node <script>` in the shared hooks folder ran in the linked worktree.                                                                                      |
| 14  | The hook does not slow commits with no Swift or Rust file.                                                        | A `.ts`-only commit took 0.11 to 0.14 s with the node hook and 0.03 to 0.05 s with `--no-verify`: about 90 ms, almost all of it node starting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 15  | Hooks are shared.                                                                                                 | `git rev-parse --path-format=absolute --git-path hooks` in a linked worktree prints the main repository's `.git/hooks`. This repository has no hook today (only `*.sample`) and no `core.hooksPath`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 16  | (Review fix round 1) A no-target wrapper package builds swift-format when its folder is not named `swift-format`. | Holds. `Package.swift` with `targets: []` and the committed `Package.resolved`, in `/tmp/guardrails-fix1/sfbuild/pi-ios-tools`, built with `swift build -c release --product swift-format --package-path <that folder> --scratch-path <private build folder> --force-resolved-versions` in 3 min 36 s. The binary printed `604.0.0`, `Package.resolved` kept its SHA-1, and nothing was written next to the manifest. The reviewer saw "product SwiftFormat not found" when the folder was named `swift-format`.                                                                                                                                                                                                                                                                                                                                                                              |
| 17  | (Review fix round 1) The old install shared one source folder between builds.                                     | Confirmed by reading `swift-tools.mjs` at 1c9333f3: it hashed the worktree's `Package.resolved`, then deleted and refilled the shared `<tools>/swift-format-604.0.0-source` and built into the shared `-build` folder. The reviewer's run with two copies and a synchronized fake `swift` published B's lockfile under A's key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 18  | (Review fix round 1) `missing_docs` in `crates/pi-remote-core/src/effect.rs` can be avoided.                      | It cannot. Without the module `allow`, clippy reported missing docs for an enum (`EffectFfi`), its variants and the methods `is_*`/`into_*`, all at the `#[effect]` span. `#[allow(missing_docs, reason = ...)]` on the enum itself did not reach them, because the macro clears the attributes of `EffectFfi` and puts the methods in a separate `impl`. `EffectFfi` must stay public: `tests/ffi.rs` and the Swift shell decode `Request<EffectFfi>`. With the re-export changed from `pub use crate::effect::*;` to `pub use crate::effect::{Effect, EffectFfi};`, clippy with all targets and features and the core's tests passed, and a planted undocumented `pub fn` in `effect.rs` failed with "function `probe_in_effect` is never used".                                                                                                                                            |
| 19  | (Review fix round 1) Pre-push can see quoted names and renames.                                                   | With the default `core.quotePath`, `git log --format= --name-only` printed `"apps/ios/Pi/L\303\244sa.swift"` and, for a rename to `nonSwift.txt`, only `nonSwift.txt`. `git log -z --format= --name-only --no-renames --diff-merges=first-parent` printed the plain name and both sides of the rename, and a merge's first-parent files. The reviewer's repro (rerun here) ran only the Rust stub, never the iOS stub, for both pushes.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 20  | (Review fix round 1) The other hook findings.                                                                     | Reproduced with the reviewer's `repro-hooks.sh` on an archive of 1c9333f3: with `.git/index.lock` present the hook exited 0, printed `formatted sample.rs`, kept the old staged blob and rewrote the working file; with the working copy a symlink to untracked `important.txt`, the hook changed that file's SHA-256. A second `install-git-hooks.mjs` run kept the shim's inode and changed its modification time, so it rewrote the file in place. `git hook run pre-commit` runs the shim with `basename "$0"` = `pre-commit` and returns its exit code.                                                                                                                                                                                                                                                                                                                                  |
| 21  | (Review fix round 1) Which probes catch a lost strict mode.                                                       | Pinned SwiftLint on `try!` exits 2 with and without `--strict` (`force_try` is an error by default). On `//comment` it exits 2 with `--strict` and 0 without (`comment_spacing` is a warning). swift-format leaves `//comment` as it is and `swift-format lint` passes it. swift-format on the 2-space probe exits 1 with `--strict` and 0 without, so that probe already catches a lost `--strict`. `scripts/check-rust.mjs` in a one-crate workspace with `#[cfg(feature = "extra")]` code that returns with `return 1;` exited 101 naming `needless_return`; with `--all-features` removed from the script it exited 0.                                                                                                                                                                                                                                                                    |
| 22  | (Review fix round 2) The symlink guard of round 1 misses a symlinked parent folder.                               | Reproduced with the reviewer's `repro-hooks.sh` on an archive of 8c0c1c82: with `nested/sample.rs` staged and `nested` replaced by a symlink to the untracked `unstaged-folder`, the hook printed `formatted nested/sample.rs` and changed the SHA-256 of `unstaged-folder/sample.rs`. `fs.lstatSync` checks only the last path part.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 23  | (Review fix round 2) A behavioural check finds every `missing_docs` opt-out.                                      | `cargo clippy --workspace --all-targets --all-features --locked --message-format=json -- --force-warn missing_docs` on 8c0c1c82 succeeded in 31 s (cold target folder) and reported missing docs only in `crates/pi-remote-core/src/effect.rs` (24 messages) and in files under `spikes/`, never in a dependency. With `#[cfg_attr(unix, allow(missing_docs, reason = ...))] pub fn cfg_attr_probe() {}` and `#[allow(warnings, reason = ...)] pub fn warnings_probe() {}` appended to `crates/pi-remote-protocol/src/lib.rs`, it also reported `crates/pi-remote-protocol/src/lib.rs` (4 messages: 2 functions, lib and lib test), while the round 1 regex check only looks for `allow` and `expect`.                                                                                                                                                                                        |

## Decisions

### 1. Pinned Swift tools and the tools cache

New module `apps/ios/scripts/swift-tools.mjs`. It exports:

- `swiftlintVersion = "0.65.1"` and `swiftlintSha256 = "c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0"`. The download URL is `https://github.com/realm/SwiftLint/releases/download/0.65.1/portable_swiftlint.zip`.
- `swiftFormatVersion = "604.0.0"`.
- `toolsDir()`: `process.env.PI_GUI_TOOLS_DIR` when set, else `~/Library/Caches/pi-gui/tools`. The cache sits outside the worktree on purpose: building swift-format takes about 4 minutes, and the repository has hundreds of worktrees. The pins live in the repository; the cache only holds what the pins name, keyed by them.
- `async ensureSwiftTools()`: returns `{ swiftlint, swiftFormat }`, the absolute paths of the pinned binaries. It never looks at `PATH`.

SwiftLint install, when `<tools>/swiftlint-0.65.1-<first 12 hex digits of the SHA-256>/swiftlint version` does not print `0.65.1`:

1. Make the tools folder, and a temporary folder inside it with `fs.mkdtempSync`.
2. Download the zip with `fetch` (it follows the GitHub redirect). Compute its SHA-256 with `node:crypto`. If it differs from `swiftlintSha256`, delete the temporary folder and fail with both hashes.
3. Write the zip and unpack it with `/usr/bin/unzip -q <zip> -d <temp>/out`. Fail unless `<temp>/out/swiftlint version` prints `0.65.1`.
4. `fs.renameSync(<temp>/out, <final folder>)`. If the rename fails because another process got there first, use the final folder when its version check passes. Delete the temporary folder.

swift-format install (changed in review fix round 1, spikes 16 and 17):

1. Read the bytes of `apps/ios/tools/pi-ios-tools/Package.swift` and `Package.resolved` once. The key is the first 12 hex digits of the SHA-256 of the manifest bytes, one 0 byte, and the lockfile bytes. The final folder is `<tools>/swift-format-604.0.0-<key>`. If its `swift-format --version` prints `604.0.0`, use it.
2. Print `Building the pinned swift-format 604.0.0 once. This takes about 4 minutes.` to standard error.
3. Make a private folder with `fs.mkdtempSync(<tools>/tmp-swift-format-)`. Write the bytes read in step 1 to `<private>/pi-ios-tools/Package.swift` and `Package.resolved`. Nothing else is shared between two builds: the source copy and the scratch folder `<private>/build` belong to this run.
4. Run `swift build -c release --product swift-format --package-path <private>/pi-ios-tools --scratch-path <private>/build --force-resolved-versions`, with its output on standard error.
5. Copy `<private>/build/release/swift-format` to `<private>/out/swift-format`, check its `--version`, and rename `<private>/out` to the final folder (same race rule as SwiftLint). Delete the private folder in a `finally` block.

`apps/ios/tools/pi-ios-tools/Package.swift` (tools version 6.0, package name `PiIosTools`, one dependency `.package(url: "https://github.com/swiftlang/swift-format.git", exact: "604.0.0")`, `targets: []`) and its `Package.resolved` from `swift package resolve` are committed. The folder must not be named `swift-format`: SwiftPM then gives the root package the same identity as the dependency, and the build fails with "product SwiftFormat not found" (review note on deviation 2). They are not part of the app and not in the lint scope.

### 2. `pnpm check:ios`

- Root `package.json`: `"check:ios": "node apps/ios/scripts/ios.mjs lint"`.
- `ios.mjs lint [<app folder>]`. The folder defaults to `apps/ios`. Steps:
  1. `ensureSwiftTools()`.
  2. Print `SwiftLint 0.65.1 (<path>)` and `swift-format 604.0.0 (<path>)`.
  3. Run `<swiftlint> lint --strict --quiet --no-cache --config <folder>/.swiftlint.yml <folder>/Pi <folder>/PiUITests`.
  4. Run `<swift-format> lint --strict --recursive --configuration <folder>/.swift-format <folder>/Pi <folder>/PiUITests`.
  5. Run both even when the first fails. Exit 1 when either exits non-zero, else print `ok: SwiftLint and swift-format found nothing` and exit 0.
- Neither command writes a file (no `--fix`, no `format`, no cache). The scenario check compares the content of every file under `apps/ios` before and after.
- The lint scope is the app: `apps/ios/Pi` and `apps/ios/PiUITests`. `apps/ios/generated` is generated and not linted. Swift files elsewhere (the desktop notification helper, the generated protocol Swift, the spike app) are out of scope.
- `ios.test.mjs` stays in `pnpm test:guards`. The new test files need macOS, Xcode and rustup, so they are not added to `test:guards`, which CI runs on Linux.

### 3. The SwiftLint and swift-format configs

`apps/ios/.swift-format` is the output of `swift-format dump-configuration` (604.0.0) with two changes: `"indentation": { "spaces": 4 }` and `"lineLength": 120`. Every other key keeps its 604.0.0 default and is written out, so a later version cannot change it silently.

`apps/ios/.swiftlint.yml`:

```yaml
# swift-format owns layout. These SwiftLint rules reject swift-format's output, so they are off.
disabled_rules:
  - closure_parameter_position
  - opening_brace
  - trailing_comma
```

All other SwiftLint default rules stay on. `--strict` turns their warnings into errors. `line_length` stays at its default of 120, the same as swift-format's `lineLength`.

The layout probe used by the third scenario. The test writes this text exactly (4-space indentation, no trailing spaces) to `LayoutProbe.swift` in a temporary folder:

```swift
import Foundation

enum LayoutProbe {
    static let table: [String: Int] = ["alpha-key-number-one": 1, "beta-key-number-two": 2, "gamma-key-number-three": 3]

    static func check(first: Int, second: Int, third: Int, fourth: Int) -> Int {
        if first > second, second > third, third > fourth, fourth > 0, first < 1_000, second < 1_000, third < 1_000, true {
            return 1
        }
        let sum: (Int, Int, Int, Int, Int) -> Int = { firstNumber, secondNumber, thirdNumber, fourthNumber, fifthNumber in firstNumber + secondNumber + thirdNumber + fourthNumber + fifthNumber }
        return sum(first, second, third, fourth, table.count)
    }
}
```

The test runs `<swift-format> format --in-place --configuration apps/ios/.swift-format <file>`, then `<swiftlint> lint --strict --quiet --no-cache --config apps/ios/.swiftlint.yml <file>` (expect exit 0 and no output), then the same SwiftLint run with `--config` pointing to an empty `.swiftlint.yml` in the temporary folder (expect a non-zero exit and the three rule names in the output). Spike 9 saw exactly this.

### 4. Fixes to the Swift code

- `apps/ios/Pi/Shell/CoreShell.swift`, `init()`: replace `view = try! ViewModel.bincodeDeserialize(...)` with `guard let first = try? ViewModel.bincodeDeserialize(input: [UInt8](core.view())) else { fatalError("The core's first view did not decode. The app and the core come from different builds.") }` and `view = first`. The behaviour is the same: a crash on a build mismatch.
- `CoreShell.perform(_:id:)`: move the inner `switch operation` of the `.store` case into `private func storeOutput(for operation: StoreOperation) -> StoreOutput`, and call it from the case. That brings the complexity under 10 without changing behaviour.
- `apps/ios/PiUITests/PairingTests.swift` line 38: split the payload literal into two string literals joined with `+`, so no line is longer than 120 characters. The value is the same.
- Run `swift-format format --in-place --recursive --configuration apps/ios/.swift-format apps/ios/Pi apps/ios/PiUITests` with the pinned binary. Spike 9 saw 10 files change, all layout.
- Then `node apps/ios/scripts/ios.mjs guardrails` and `node apps/ios/scripts/ios.mjs test` must still pass (they rebuild with warnings as errors and run the UI tests).

### 5. The Rust toolchain pin

`rust-toolchain.toml` at the repository root:

```toml
[toolchain]
channel = "1.95.0"
profile = "minimal"
components = ["rustfmt", "clippy"]
targets = ["aarch64-apple-ios", "aarch64-apple-ios-sim", "aarch64-apple-darwin", "x86_64-apple-darwin"]
```

The root `Cargo.toml` `[workspace.package]` gets `rust-version = "1.95.0"` (today `"1.95"`). The test checks that both strings are equal. Moving to a newer Rust means changing that one version string in both files; the test fails when they differ. GitHub's macOS runners have rustup, which reads the file, so release builds need no workflow change.

### 6. The shared workspace lints

Root `Cargo.toml`:

```toml
[workspace.lints.rust]
unsafe_code = "deny"
missing_docs = "deny"

[workspace.lints.clippy]
pedantic = { level = "deny", priority = -1 }
allow_attributes_without_reason = "deny"
```

Every member `Cargo.toml` gets `[lints]` with `workspace = true`. Cargo does not let a member add its own levels next to `workspace = true`, so every exception goes in the source, at its site.

- **Which crates ship:** `pi-remote-core` (the phone core in the iOS app), `pi-remote-protocol` (inside the core and the addon) and `pi-remote-node` (the addon in the desktop app). They get docs on every public item, every test file and every build script, because `missing_docs` also applies to the crate root of tests, examples and build scripts. The three spike crates do not ship. Each spike target root (`lib.rs`, `build.rs`, and each binary or test root that clippy reports) gets `#![allow(missing_docs, reason = "spike code that the app does not ship")]`. Pedantic lints apply to the spikes too.
- **The one exception in a shipped crate (review fix round 1, spike 18):** Crux's `#[effect]` macro generates the public enum `EffectFfi`, its variants and the `is_*` and `into_*` methods of `Effect` without docs, and an `allow` on the enum does not reach them. So `crates/pi-remote-core/src/effect.rs` holds only the `#[effect]` enum, under `#![allow(missing_docs, reason = "the effect macro generates public items without docs")]`. `effects.rs` re-exports from it by name only, `pub use crate::effect::{Effect, EffectFfi};`, so any other `pub` item added to `effect.rs` is unreachable and fails as dead code. A test holds both rules. The test finds every way to opt out of `missing_docs` (an `allow`, an `expect`, a `cfg_attr`, `allow(warnings)`) by running clippy with `--force-warn missing_docs`, which no source attribute can lower, and checking where it reports (review fix round 2, spike 23).
- **FFI layer and `unsafe_code`:** denied everywhere, with no exception today (spike 4). The macros' generated code passes.
- **"Pedantic where sensible":** every pedantic lint stays on. Each finding today is either fixed or allowed at its site with a reason, by these rules:
  - Fix without a behaviour change: `missing_docs` (one-line `///` or `//!` docs that say what the item is), `missing_errors_doc` and `missing_panics_doc` (add the `# Errors` or `# Panics` section), `must_use_candidate` (add `#[must_use]`), `redundant_closure_for_method_calls`, `semicolon_if_nothing_returned`, `unreadable_literal`, `doc_markdown`, `assigning_clones`, `single_match_else`, `wildcard_imports` (import the names), `missing_fields_in_debug` (use `finish_non_exhaustive()`), `similar_names` (rename the local), and `needless_pass_by_value` on functions without `#[napi]` (take a reference and update the callers).
  - Allow at the site with a reason: `cast_possible_truncation` (on the statement or the smallest enclosing item; the reason names the check or arithmetic that bounds the value, for example `valid_url_len` and `valid_room_id` in `payload.rs`), `too_many_lines` (the reason says what the long function does, for example "one end-to-end scenario, read top to bottom"), `struct_excessive_bools` (the reason says what the flags are), and `needless_pass_by_value` on `#[napi]` functions ("napi passes owned values").
  - Give the 6 existing `allow`s a `reason`.
- Regenerate the generated protocol and addon types after adding docs (spike 6).

### 7. `scripts/check-rust.mjs`

- Export `clippyFlags = ["--all-targets", "--all-features", "--locked", "--", "-D", "warnings"]`. The clippy step becomes `["clippy", "--workspace", ...clippyFlags]`. Adding `--all-features` lints the napi code (feature `node`) and the codegen binary (feature `facet_typegen`), which the default features leave out.
- Run the steps only when the file is the main module (the same `fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)` test `ios.mjs` uses), so the hooks and tests can import `clippyFlags`.
- The existing remote-foundation test (`scripts/check-rust.test.mjs`) keeps passing unchanged.

### 8. Hooks without lefthook

lefthook is not used (spike 12). Its partly staged handling runs for every commit with a partly staged file, including TypeScript-only ones, and it uses the stash stack and a patch file in `.git/info`, which all 225 worktrees share. Its generated hook also holds one worktree's absolute path. The repository's own hooks are small: an installer, a shell shim and one Node script with no npm dependency.

**Installer `scripts/install-git-hooks.mjs`:**

1. Run `git rev-parse --path-format=absolute --git-path hooks` in the current folder. If git fails (not a repository, or no git), exit 0 and print nothing.
2. Make the folder if needed. For `pre-commit` and `pre-push`: if the file holds exactly the shim text and its mode is `0o755`, leave it untouched. Else, if the file does not exist or its content contains `# pi-gui git hook.`, write the shim to `<name>.pi-gui-<pid>.tmp` in the same folder with mode `0o755`, then `fs.renameSync` it over `<name>`, so git never sees an empty or half-written hook (review fix round 1). Otherwise print `pi-gui: left the existing <name> hook in <folder> alone; the pi-gui checks will not run on <name>.` and do not touch it.
3. Exit 0.

Root `package.json`: `"postinstall": "node scripts/check-electron-install.mjs && node scripts/install-git-hooks.mjs"`.

**The shim** (the same text for both hooks, with LF line endings):

```sh
#!/bin/sh
# pi-gui git hook. Written by scripts/install-git-hooks.mjs; edits here are overwritten.
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
script="$root/scripts/git-hooks.mjs"
[ -f "$script" ] || exit 0
if ! command -v node >/dev/null 2>&1; then
  echo "pi-gui $(basename "$0") hook: node is not on PATH, so the hook did not run." >&2
  exit 0
fi
exec node "$script" "$(basename "$0")" "$@"
```

It has no absolute path, so installing from any worktree gives the same file. A worktree on an old branch has no `scripts/git-hooks.mjs`, so its commits and pushes are unaffected. The script needs no `node_modules`, so a worktree that never ran `pnpm install` is also fine.

**`scripts/git-hooks.mjs <hook> [args]`.** It runs with `~/.cargo/bin` first on `PATH` (as `check-rust.mjs` does), in the worktree root. Paths below are relative to that root. Two path rules:

- iOS Swift file: matches `^apps/ios/(Pi|PiUITests)/.+\.swift$`.
- Rust file: ends in `.rs`.

**pre-commit:**

1. `git diff --cached --name-only -z --diff-filter=ACMR`. Keep the iOS Swift files and the Rust files. If none, exit 0 at once: no other command, tool lookup or download.
2. If there is a Swift file, `ensureSwiftTools()`.
3. For each kept file:
   - Every git command of the hook fails the hook when it exits non-zero (review fix round 1). The hook then prints `pre-commit: blocked because git <command> failed: <stderr>` and exits 1.
   - Read its index entry with `git ls-files -s -z -- <file>` (`<mode> <oid> <stage>\t<path>`) and its staged bytes with `git cat-file blob <oid>`.
   - Format the staged bytes from standard input: Swift with `<swift-format> format --configuration apps/ios/.swift-format --assume-filename <file> -`; Rust with `rustfmt --edition 2024 --emit stdout` (the rustup proxy picks the pinned toolchain from the working folder). On a non-zero exit, print the formatter's error output, remember the failure, and go to the next file.
   - If the output equals the staged bytes, go to the next file.
   - Write the output with `git hash-object -w --stdin` and stage it with `git update-index --cacheinfo <mode>,<new oid>,<file>`. Print `pre-commit: formatted <file>`.
   - The working tree step runs only after `git update-index` succeeded. It walks the path from the worktree root with `fs.lstatSync` on each prefix (review fix round 2, spike 22). If a prefix does not exist, stop. If a parent prefix is not a real folder (a symlink to a folder counts as not real), or the last one is not a regular file, print `pre-commit: <file> is formatted in the commit; its working tree copy is not a regular file in real folders, so it is unchanged.` and stop.
   - Working tree: if the file exists and its bytes equal the staged bytes, write the output to it. Else, if it exists, write the staged and the formatted bytes to temporary files and run `git merge-file -p <file> <staged tmp> <formatted tmp>`. On exit 0, write the merged output to the file. Otherwise leave the file as it is and print `pre-commit: <file> is formatted in the commit; its unstaged edits overlap the formatting, so the working tree copy is unchanged.` Delete the temporary files.
   - Never run `git stash`, `git checkout` or `git add` on these files.
4. If a formatter failed, print `pre-commit: blocked because a file could not be formatted.` and exit 1.
5. Lint, running both even when the first fails:
   - Swift: `<swiftlint> lint --strict --quiet --no-cache --config apps/ios/.swiftlint.yml <the kept Swift files that exist in the working tree>`.
   - Rust: map each kept Rust file to the workspace member whose manifest folder is its longest prefix, from `cargo metadata --no-deps --format-version 1 --locked`. Files outside every member are skipped. If any member is left, run `cargo clippy -p <name> [-p <name>...] ...clippyFlags`.
   - The linters read the working tree files. An unstaged edit in a staged file, or in another file of the same crate, is linted too. This is the accepted cost of never hiding the working tree.
6. If a linter failed, print `pre-commit: blocked by the findings above. The formatting stays staged.` and exit 1. Else exit 0.

**pre-push `<remote name> <remote url>`:**

1. Read standard input to the end. Each line is `<local ref> <local oid> <remote ref> <remote oid>`. Skip lines whose local oid is all zeros (a deleted ref).
2. For each line, list files with `git log -z --format= --name-only --no-renames --diff-merges=first-parent <local oid> --not --remotes=<remote name>`, split on NUL bytes and drop empty entries. `-z` gives names unquoted, and `--no-renames` lists both sides of a rename (review fix round 1, spike 19). That lists the files of every commit the remote's tracking refs do not have yet, also for a new branch, and compares a merge to its first parent. When the remote name is a URL, the pattern matches no ref, so the whole history counts and the checks run. That is a slow but safe default.
3. iOS touched: a listed file is an iOS Swift file, `apps/ios/.swiftlint.yml` or `apps/ios/.swift-format`. Rust touched: a listed file ends in `.rs`, is named `Cargo.toml` or `Cargo.lock`, or is `rust-toolchain.toml`.
4. If iOS is touched, run `node apps/ios/scripts/ios.mjs lint`. If Rust is touched, run `node scripts/check-rust.mjs`. Show their output. These are the commands behind `pnpm check:ios` and `pnpm check:rust`, run directly so the hook does not need `pnpm`.
5. If a check failed, print `pre-push: blocked because <check> failed.` and exit 1. Else exit 0.

Each check runs only for its own language. The user's words were "pre-push runs the iOS and Rust checks only when the pushed commits touch Swift or Rust". Running the Rust check (about 50 s) for a Swift-only push would add nothing.

### 9. Tests

Each test makes its own temporary folders under `os.tmpdir()` and deletes them in `finally`. None writes into the worktree except cargo's caches under `target/`. They use the real tools cache, so the first run builds swift-format.

- `apps/ios/scripts/ios-lint.test.mjs`:
  - "check:ios passes on the app with the pinned tools and changes no file": assert `package.json` `scripts["check:ios"]` is `node apps/ios/scripts/ios.mjs lint`. Make a folder with fake `swiftlint` and `swift-format` shell scripts that append their name to a marker file and exit 1. Hash every file under `apps/ios` (skip `generated`, `Pi.xcodeproj`). Run `pnpm check:ios` with that folder first on `PATH`. Assert exit 0, both version lines in the output, no marker file, and equal hashes.
  - "check:ios fails on a planted SwiftLint finding and on a planted swift-format finding": copy `Pi`, `PiUITests`, `.swiftlint.yml` and `.swift-format` into a temporary folder. Probe one: `Pi/LintProbe.swift` = `func lintProbe() -> Int {\n    //comment\n    1\n}\n` (`comment_spacing`, which fails only in strict mode; review fix round 1). Probe two (probe one removed): `Pi/FormatProbe.swift` = `func formatProbe() -> Int {\n  1\n}\n`. Run `node apps/ios/scripts/ios.mjs lint <copy>` for each and once with no probe.
  - "swift-format output passes SwiftLint on the layout probe": Decision 3.
  - "the iOS README lists every guardrail and the pinned versions": read the `## Guardrails` section (up to the next `## ` heading) and assert every string of the scenario. Import the versions from `swift-tools.mjs`, and read the channel from `rust-toolchain.toml`.
- `scripts/rust-guardrails.test.mjs`:
  - "the Rust toolchain is pinned to the workspace rust-version": runs `rustc --version`, `rustup show active-toolchain`, `rustup component list --installed` and `rustup target list --installed` at the repository root with `~/.cargo/bin` first on `PATH`, and reads both files. Assert exact lists for the file's components and targets.
  - "every workspace crate inherits the shared lints": `cargo metadata --no-deps --format-version 1 --locked`; for each package, its manifest matches `/^\[lints\]\s*\nworkspace\s*=\s*true\s*$/m`; the root manifest has the four lint lines of Decision 6 in the right sections; clippy with `--force-warn missing_docs` reports only under `spikes/` and in `effect.rs`, and the `effect.rs` re-export is as in Decision 6 (review fix round 2, task R2.2); and `scripts/check-rust.mjs` fails on a temporary workspace whose only clippy finding is in feature-gated code (review fix round 1, task R1.8).
  - "the workspace lints reject planted violations": copy `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml` and the tracked files of every member folder (`git ls-files -z -- <member folders>`) into a temporary folder. Use `CARGO_TARGET_DIR=<repo>/target/rust-guardrails` so later runs are fast. Run `cargo clippy -p <crate> --message-format=json ...clippyFlags` and look for a compiler message whose `code.code` is the expected lint. Probes, each appended to the crate's `src/lib.rs` and removed after: `\n/// Probe.\n#[must_use]\npub fn pedantic_probe(value: u64) -> u8 {\n    value as u8\n}\n` (`clippy::cast_possible_truncation`); `\n/// Probe.\n#[must_use]\npub fn unsafe_probe() -> u8 {\n    let value = 1u8;\n    unsafe { *(&raw const value) }\n}\n` (`unsafe_code`); `\n#[allow(dead_code)]\nfn allow_probe() {}\n` (`clippy::allow_attributes_without_reason`); `\npub fn missing_docs_probe() {}\n` in each shipped crate (`missing_docs`). Then `\npub fn fmt_probe( ) {}\n` with `cargo fmt --all --check` (non-zero exit). Then the clean copy passes clippy for `pi-remote-protocol`.
- `scripts/git-hooks.test.mjs`. A helper makes a throwaway repository: `git init -b main`, a local user name and email, and copies of `scripts/git-hooks.mjs`, `scripts/install-git-hooks.mjs`, `scripts/check-rust.mjs`, `apps/ios/scripts/swift-tools.mjs`, `apps/ios/.swiftlint.yml`, `apps/ios/.swift-format`, `apps/ios/tools/pi-ios-tools/Package.swift` and `Package.resolved`, and `rust-toolchain.toml`. For Rust it adds a workspace: a root `Cargo.toml` with `[workspace]` `members = ["crates/probe"]`, `resolver = "3"`, the real `[workspace.package]` and the real `[workspace.lints.*]` sections copied from the repository's `Cargo.toml`; `crates/probe/Cargo.toml` (`name = "probe"`, `version = "0.1.0"`, `edition.workspace = true`, `[lints] workspace = true`); `crates/probe/src/lib.rs` = `//! Probe crate.\n\n/// Returns one.\n#[must_use]\npub fn one() -> u8 {\n    1\n}\n`; and a `Cargo.lock` from `cargo generate-lockfile`. It sets `CARGO_TARGET_DIR=<repo>/target/git-hooks-test`. It commits with `--no-verify` and runs the installer.
  - "install writes path-free hooks into the shared hooks folder": the scenario. The shim must not contain the temporary folder's path, `/Users/` or `/private/`. For the old checkout, `git worktree add --detach` an earlier commit that has no `scripts/git-hooks.mjs`, and commit a file there.
  - "a commit without Swift or Rust files runs no tool": the scenario, with `PI_GUI_TOOLS_DIR` set to an empty temporary folder. Time the `git commit` with `process.hrtime.bigint()`.
  - "pre-commit formats and re-stages only the staged part of Swift and Rust files": the scenario, run in a linked worktree (`git worktree add`). The Swift file is `apps/ios/Pi/Probe.swift` = `enum Probe {\n    static func first() -> Int {\n        1\n    }\n\n    static func second() -> Int {\n        2\n    }\n}\n`. Staged edit: `first()` returns `10` with the body indented by 2 spaces. Unstaged edit: `second()` returns `20`. The Rust edit is the same idea on `crates/probe/src/lib.rs` with a second documented function. Compute the expected committed text by running the pinned formatter on the staged text in the test, and also assert it is 4-space indented.
  - "pre-commit blocks a commit on a SwiftLint or clippy finding": the scenario, with `HEAD` read before and after.
  - "pre-push runs only the checks for the languages the pushed commits touch": `git init --bare` remote, added as `origin`; push `main` first with `--no-verify`. The stubs `apps/ios/scripts/ios.mjs` and `scripts/check-rust.mjs` append `ios` or `rust` to a marker file, and the Rust stub exits 1 when `STUB_RUST_FAIL=1`. Clear the marker before each push. Read the remote branch with `git --git-dir <bare> rev-parse`.

## Timings

Measured or estimated on this Mac with a warm tools cache and a warm `target/`:

| Check                                   | Time                                                          |
| --------------------------------------- | ------------------------------------------------------------- |
| `pnpm check:ios`                        | about 1 s (first run ever: about 4 min to build swift-format) |
| ios-lint tests (4)                      | about 5 s                                                     |
| toolchain test plus the addon build     | about 30 s                                                    |
| inheritance test plus `pnpm check:rust` | about 50 s                                                    |
| planted Rust violations                 | about 1 to 2 min cold, about 30 s warm                        |
| git-hooks tests (5)                     | about 20 s                                                    |
| pre-commit, no Swift or Rust            | about 0.1 s                                                   |
| pre-commit, one Swift file              | about 1 s                                                     |
| pre-commit, one Rust file               | clippy of the owning crates: a few seconds warm               |
| pre-push                                | the checks it runs: about 1 s for iOS, about 50 s for Rust    |

## Size

The change has 13 scenarios. Review fix round 1 added the 13th (two first-time swift-format builds). It stays one change: the guardrails only make sense together, the hooks call the checks, and the iOS work that waits on this task (TASK-360.19) needs all of them at once. Splitting now would also split a pull request that is already in review.

## Review bar

The scenario checks prove:

- `pnpm check:ios` uses the pinned tools only, passes on the app, fails on a planted finding of each tool (including one that only strict mode fails), and changes no file.
- Two first-time swift-format builds with different pins each publish the binary of their own pin.
- swift-format's output on a probe that reaches all three known conflicts passes SwiftLint.
- The toolchain pin, the lint levels, every crate's inheritance, the single `missing_docs` exception in a shipped crate (found by forcing the lint, whatever opt-out the source uses), each lint rejecting a planted violation, `check:rust` actually linting feature-gated code, and `pnpm check:rust` passing.
- The installer's output, that it never rewrites a hook in place, and its handling of foreign hooks and old checkouts; pre-commit's formatting of staged content, its handling of partly staged files, symlinked working copies and symlinked parent folders, and the stash, its blocking on lint findings (in strict mode) and on a failed index write, and its no-op for other commits; pre-push's choice of checks (also for quoted names and renames) and its blocking.
- The README's content.

They leave out (accepted risks):

- The SwiftLint download path with a wrong checksum, the race between two first-time SwiftLint installs, and two first-time swift-format builds with the same pin. The code exists, but no scenario forces these paths.
- swift-format and SwiftLint agreeing on layouts the probes do not cover. Four probes covered the known conflicts.
- Pre-commit in unusual commit modes: `git commit <paths>`, merge commits with conflicts, a file staged as deleted, binary files.
- The shim's behaviour without `node` on `PATH`, and the installer when `core.hooksPath` is set.
- That the Rust code fixes keep behaviour. This rests on the existing Rust tests, which `pnpm check:rust` runs, and the existing iOS UI tests for the Swift fixes. It is not checked separately.
- Windows and Linux. The installer runs on them through `pnpm install` in CI and must not fail there, but no scenario runs it there.

## Left out

- lefthook or another hook manager: spike 12. The repository's own small hooks fit its shared worktrees.
- TypeScript, Prettier and ESLint in hooks: the user kept TypeScript out.
- CI workflows: out of scope for the epic (TASK-367).
- SwiftLint opt-in rules and analyzer rules: the user asked for strict mode, not extra rules.
- Linting the staged content (rather than the working tree) in pre-commit: it would need a copy of the whole crate or app for each commit. Pre-push and the checks back it up.
- swift-format `lint` in pre-commit: the user said only SwiftLint and clippy findings block. `pnpm check:ios` at pre-push runs it.
- Swift files outside `apps/ios/Pi` and `apps/ios/PiUITests`, and the tools package manifest: not the app.
- A test that `pnpm install` itself runs the installer: the test checks the `postinstall` text and runs the installer. A full `pnpm install` of the monorepo in a throwaway folder is too slow for a check.
- Moving `boltffi` into the shared tools cache: not asked for.

## Open questions

None blocking. Two points for the user to see on the approval card:

1. Pre-push runs only the check of the language the pushed commits touch, not both checks (Decision 8).
2. Moving to a newer Rust changes one version string in two files, `rust-toolchain.toml` and `Cargo.toml`, kept equal by a test. It is not a single line in one file.

## Review fix round 1

The reviewer raised 8 blocking findings on 1c9333f3. All 8 are accepted. The decision-complete fix plan for the implementer is in `tasks.md`, section "Review fix round 1". Decisions 1, 6 and 8 above and spikes 16 to 21 already describe the fixed design. In short:

1. Pre-commit treats every failed git command as a block, and touches the working tree only after `git update-index` succeeded (rule 1).
2. Pre-commit writes only to regular working tree files, never through a symlink (rule 1).
3. Pre-push lists files with `git log -z ... --no-renames` (rule 1).
4. The installer skips an up-to-date shim and replaces a stale one by renaming a temporary file over it (rule 2).
5. swift-format builds from a private snapshot of the manifest and lockfile in a private folder, keyed by both files. The wrapper folder becomes `apps/ios/tools/pi-ios-tools` with `targets: []` (rule 2).
6. Contract change: `crates/pi-remote-core/src/effect.rs` becomes the one allowed `missing_docs` exception in a shipped crate, re-exported by name only and held by a test (rule 2).
7. The SwiftLint probes of `check:ios` and pre-commit use `//comment` (`comment_spacing`), which fails only in strict mode (rule 3).
8. The inheritance test runs `scripts/check-rust.mjs` on a workspace whose only finding is in feature-gated code (rule 3).

Contract changes: the requirement texts of "One command lints...", "Every Rust crate shares...", "Pre-commit formats..." and "Pre-push runs..." changed; scenarios 2, 5, 7, 9, 10 and 11 were reworded; scenario 13 ("Two first-time swift-format builds with different pins each publish their own pin") was added. No scenario was removed, and every `Verified by` command is the same as before, except the new scenario's.

## Review fix round 2

The reviewer raised 2 blocking findings on 8c0c1c82. Both are accepted. The decision-complete fix plan is in `tasks.md`, section "Review fix round 2". Decisions 6, 8 and 9, the review bar and spikes 22 and 23 already describe the fixed design. In short:

1. Pre-commit checks every part of the path, not only the last, before it writes to the working tree. A symlinked parent folder leaves the working tree copy unchanged (rule 1, reproduced).
2. The `missing_docs` exception check runs clippy with `--force-warn missing_docs` and fails when it reports outside `spikes/` and `crates/pi-remote-core/src/effect.rs`. It replaces the regex scan of round 1, which a `cfg_attr` or `allow(warnings)` opt-out passed (rule 3, reproduced in spike 23).

Contract changes: the "Pre-commit formats..." requirement text now says "regular working tree files that no symlink leads to" (and was shortened to stay under 500 characters, with the same meaning). Scenario 5 ("Every crate inherits the lints and the Rust check passes") now names the forced clippy run instead of a search for `allow` and `expect`. Scenario 9 ("Pre-commit formats the staged part of partly staged files...") gained the symlinked-folder step. No scenario was added or removed, and every `Verified by` command is the same.
