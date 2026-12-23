# code-guardrails Specification

## Purpose

TBD - created by archiving change ios-rust-guardrails. Update Purpose after archive.

## Requirements

### Requirement: One command lints and format-checks the iOS app with pinned tools

The repository SHALL pin SwiftLint 0.65.1 and swift-format 604.0.0 (design.md Decision 1). `pnpm check:ios` SHALL run both, SwiftLint in strict mode, over `apps/ios/Pi` and `apps/ios/PiUITests`, using only the pinned copies, never a copy found on `PATH`. It SHALL exit non-zero on any finding and SHALL change no file. Code formatted by swift-format SHALL pass SwiftLint. Two first-time builds of swift-format with different pins SHALL not share build inputs.

#### Scenario: check:ios passes on the app with the pinned tools only

- **GIVEN** a `swiftlint` and a `swift-format` first on `PATH` that record their call and exit 1
- **WHEN** `pnpm check:ios` runs at the repository root
- **THEN** it exits 0, prints the versions it used (SwiftLint 0.65.1 and swift-format 604.0.0), and neither fake tool was called
- **AND** every file under `apps/ios` has the same content as before the run
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios-lint.test.mjs "check:ios passes on the app with the pinned tools and changes no file"`

#### Scenario: check:ios rejects a planted SwiftLint finding and a planted swift-format finding

- **GIVEN** a temporary copy of `apps/ios/Pi`, `apps/ios/PiUITests`, `apps/ios/.swiftlint.yml` and `apps/ios/.swift-format`
- **WHEN** `node apps/ios/scripts/ios.mjs lint <copy>` runs on the copy with `Pi/LintProbe.swift` that has the comment `//comment`
- **THEN** it exits non-zero, and its output names `LintProbe.swift` and `comment_spacing`, a rule that fails only in strict mode
- **WHEN** it runs on the copy with only `Pi/FormatProbe.swift` that is indented by 2 spaces instead
- **THEN** it exits non-zero, and its output names `FormatProbe.swift` and `Indentation`
- **AND** on the copy without a probe it exits 0
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios-lint.test.mjs "check:ios fails on a planted SwiftLint finding and on a planted swift-format finding"`

#### Scenario: Code formatted by swift-format passes SwiftLint

- **GIVEN** the unformatted layout probe of design.md Decision 3, which has a wrapped `if` condition, a wrapped dictionary literal and a wrapped closure with parameters
- **WHEN** the pinned swift-format formats it with `apps/ios/.swift-format`, and the pinned SwiftLint lints the result in strict mode
- **THEN** SwiftLint reports no finding with `apps/ios/.swiftlint.yml`
- **AND** with an empty SwiftLint config it reports `opening_brace`, `trailing_comma` and `closure_parameter_position`, so the probe does reach the three conflicts
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios-lint.test.mjs "swift-format output passes SwiftLint on the layout probe"`

#### Scenario: Two first-time swift-format builds with different pins each publish their own pin

- **GIVEN** two copies of `apps/ios/scripts/swift-tools.mjs`, each next to its own `apps/ios/tools/pi-ios-tools` whose `Package.resolved` differs from the other, one empty shared tools cache, and a fake `swift` first on `PATH` that waits until both builds have started and then writes a fake `swift-format` that names the SHA-256 of the `Package.resolved` it was given
- **WHEN** both copies install swift-format at the same time
- **THEN** both succeed and return different paths
- **AND** the binary at each path names the SHA-256 of its own copy's `Package.resolved`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios-lint.test.mjs "first-time swift-format builds with different pins each get their own pin"`

### Requirement: The Rust toolchain is pinned

The repository root SHALL have a `rust-toolchain.toml` that pins channel `1.95.0` with profile `minimal`, the components `rustfmt` and `clippy`, and the targets `aarch64-apple-ios`, `aarch64-apple-ios-sim`, `aarch64-apple-darwin` and `x86_64-apple-darwin`. The workspace `rust-version` in the root `Cargo.toml` SHALL be the same string as the channel.

#### Scenario: cargo in the repository uses the pinned toolchain, and the desktop addon builds with it

- **WHEN** the test runs `rustc --version` and `rustup show active-toolchain` at the repository root, and reads `rust-toolchain.toml` and the root `Cargo.toml`
- **THEN** rustc is 1.95.0, the active toolchain is `1.95.0-<host>` set by `rust-toolchain.toml`, the file lists exactly the components and targets above, the installed components and targets include them, and `rust-version` equals the channel
- **AND** `node apps/desktop/scripts/build-remote-addon.mjs` builds the addon for `x86_64` and `arm64`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/rust-guardrails.test.mjs "the Rust toolchain is pinned to the workspace rust-version" && node apps/desktop/scripts/build-remote-addon.mjs && test "$(lipo -archs apps/desktop/out/native/pi_remote_node.node)" = "x86_64 arm64"`

### Requirement: Every Rust crate shares one set of strict lints

The root `Cargo.toml` SHALL define `[workspace.lints]` that deny `unsafe_code`, `missing_docs`, clippy pedantic and `allow` attributes without a reason (design.md Decision 6). Every workspace member SHALL inherit them. Only the spike crates, at their crate root, and `crates/pi-remote-core/src/effect.rs`, which holds only Crux's `#[effect]` enum, MAY allow `missing_docs`, with a reason. `pnpm check:rust` SHALL run clippy with `--all-features` and pass.

#### Scenario: Every crate inherits the lints and the Rust check passes

- **WHEN** the test lists the workspace members with `cargo metadata --no-deps`, reads each member's `Cargo.toml`, the root `Cargo.toml` and the `.rs` files under `crates/pi-remote-core/src`, and runs `cargo clippy --workspace --all-targets --all-features --locked --message-format=json -- --force-warn missing_docs`, which reports missing docs whatever opt-out the source has
- **THEN** every member has `[lints]` with `workspace = true`, and the root defines the four lint levels above
- **AND** that clippy run succeeds and reports missing docs only in files under `spikes/` and in `crates/pi-remote-core/src/effect.rs`, and at least once in `effect.rs`
- **AND** the only `pub` item of `effect.rs` is `pub enum Effect`, and `crates/pi-remote-core/src/effects.rs` re-exports from it only `Effect` and `EffectFfi`, by name
- **AND** `scripts/check-rust.mjs`, run in a temporary workspace whose only clippy finding is a `needless_return` in code that only a non-default feature compiles, exits non-zero and names `needless_return`
- **AND** `pnpm check:rust` exits 0
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/rust-guardrails.test.mjs "every workspace crate inherits the shared lints" && pnpm check:rust`

#### Scenario: The workspace lints reject planted violations

- **GIVEN** a temporary copy of the Cargo workspace
- **WHEN** clippy, with the arguments of `scripts/check-rust.mjs`, checks `pi-remote-protocol` after one probe at a time is appended to its `src/lib.rs`
- **THEN** a documented `as u8` cast fails with `clippy::cast_possible_truncation`, an `unsafe` block fails with `unsafe_code`, and an `#[allow(dead_code)]` without a reason fails with `clippy::allow_attributes_without_reason`
- **AND** an undocumented `pub fn` fails with `missing_docs` in each of `pi-remote-core`, `pi-remote-node` and `pi-remote-protocol`
- **AND** `cargo fmt --all --check` fails on a badly formatted function
- **AND** the copy without a probe passes clippy for `pi-remote-protocol`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/rust-guardrails.test.mjs "the workspace lints reject planted violations"`

### Requirement: pnpm install installs git hooks that work in every worktree

The root `postinstall` script SHALL run `node scripts/install-git-hooks.mjs`, which writes a `pre-commit` and a `pre-push` shim into the hooks folder all worktrees share. A shim SHALL hold no absolute path, SHALL run `scripts/git-hooks.mjs` of the checkout that commits or pushes, and SHALL do nothing where that file does not exist. The installer SHALL replace only hooks it wrote, and SHALL do nothing outside a git repository.

#### Scenario: Install from a linked worktree writes shims that every checkout can use

- **GIVEN** a throwaway repository with a linked worktree, and a `pre-push` hook in the shared hooks folder that the installer did not write
- **WHEN** the installer runs in the linked worktree
- **THEN** the shared hooks folder has an executable `pre-commit` shim that contains no absolute path, and the foreign `pre-push` is unchanged and the installer printed a warning about it
- **AND** a second run does not write the shim again: its inode and modification time stay the same
- **AND** when the shim holds older pi-gui shim text, a run replaces it with a new file (a new inode) that holds the current text, and never rewrites it in place
- **AND** in a checkout of a commit without `scripts/git-hooks.mjs`, a commit succeeds
- **AND** the root `package.json` `postinstall` script runs `node scripts/install-git-hooks.mjs`, and the installer exits 0 in a folder that is not a git repository
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "install writes path-free hooks into the shared hooks folder"`

### Requirement: Pre-commit formats staged Swift and Rust files and blocks only on lint findings

Pre-commit SHALL format the staged content of staged iOS Swift and `.rs` files with the pinned formatters and stage it, keeping unstaged parts in the working tree, without `git stash`. A SwiftLint or clippy finding, an unformattable file, or a failed index write SHALL block the commit; formatting alone SHALL not. It SHALL write only to regular working tree files that no symlink leads to. With no staged Swift or Rust file, it SHALL start no tool (design.md Decision 8).

#### Scenario: A commit with no Swift or Rust file runs no tool

- **GIVEN** a throwaway repository with the hooks installed, an empty tools cache (`PI_GUI_TOOLS_DIR`), and fake `cargo`, `rustup`, `rustfmt`, `swift`, `swiftlint`, `swift-format`, `xcrun` and `curl` first on `PATH` that record their call and exit 1
- **WHEN** a commit stages only a `.ts` file, while a `.ts` and a `.rs` file have unstaged edits
- **THEN** the commit succeeds within 1 second, no fake tool was called, and the unstaged edits are still in the working tree
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "a commit without Swift or Rust files runs no tool"`

#### Scenario: Pre-commit formats the staged part of partly staged files and leaves the rest out

- **GIVEN** a linked worktree of a throwaway repository with the hooks installed, a small Cargo workspace that inherits the real workspace lints, and a committed, formatted `apps/ios/Pi/Probe.swift` and `crates/probe/src/lib.rs`
- **WHEN** each file gets a badly indented edit that is staged and a second edit that is not staged, and `git commit` runs
- **THEN** the commit succeeds, and the committed content of each file is the pinned formatter's output of its staged content and does not hold the unstaged edit
- **AND** each working tree file still holds the unstaged edit, `git status --porcelain` shows each file only as changed in the working tree (` M`), and `git stash list` is as long as before
- **WHEN** a badly indented edit of the Rust file is staged, its working tree copy is replaced by a symlink to an untracked file that holds the same bytes, and `git commit` runs
- **THEN** the commit succeeds and holds the formatter's output of the staged edit, the working tree copy is still a symlink, and the untracked file's bytes are unchanged
- **WHEN** a badly indented edit of the Rust file is staged, its folder `crates/probe/src` is then moved to an untracked folder and replaced by a symlink to it, and `git commit` runs
- **THEN** the commit succeeds and holds the formatter's output of the staged edit, `crates/probe/src` is still a symlink, and the file in the untracked folder still holds the staged bytes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "pre-commit formats and re-stages only the staged part of Swift and Rust files"`

#### Scenario: Pre-commit blocks a commit on a SwiftLint or clippy finding

- **GIVEN** the throwaway repository of the scenario above
- **WHEN** a staged Swift file has the comment `//comment`
- **THEN** the commit fails, `HEAD` does not move, and the output names `comment_spacing`, a rule that fails only in strict mode
- **WHEN** instead a staged `.rs` file has a documented `pub fn` with an `as u8` cast of a `u64`
- **THEN** the commit fails, `HEAD` does not move, and the output names `cast_possible_truncation`
- **WHEN** instead a badly indented `.rs` edit is staged, the index is locked (the file that `git rev-parse --git-path index.lock` names exists), and `git hook run pre-commit` runs
- **THEN** it exits non-zero, its output does not contain `formatted`, and the staged content and the working tree file are unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "pre-commit blocks a commit on a SwiftLint or clippy finding"`

### Requirement: Pre-push runs the iOS and Rust checks only for the languages the pushed commits touch

Pre-push SHALL list the files of every pushed commit the remote does not have yet, unquoted and with both sides of each rename. It SHALL run the iOS check (`pnpm check:ios`) when they touch iOS Swift files or the Swift lint configs, and the Rust check (`pnpm check:rust`) when they touch `.rs` files, `Cargo.toml`, `Cargo.lock` or `rust-toolchain.toml` (design.md Decision 8). It SHALL block the push when a check fails, and run no check otherwise.

#### Scenario: Each push runs only the checks it needs

- **GIVEN** a throwaway repository with a bare remote, the hooks installed, and stub check scripts at `apps/ios/scripts/ios.mjs` and `scripts/check-rust.mjs` that record their call
- **WHEN** a new branch with one commit that changes only a `.ts` file is pushed
- **THEN** the push succeeds and no check ran
- **WHEN** two commits are pushed together, the first changing `apps/ios/Pi/A.swift` and the second a `.ts` file
- **THEN** only the iOS check ran
- **WHEN** a commit that adds a Swift file under `apps/ios/Pi/` whose base name is the letter U+00C4 (A with diaeresis) is pushed, a name git quotes by default
- **THEN** only the iOS check ran
- **WHEN** a commit that only renames that file to `nonSwift.txt` is pushed
- **THEN** only the iOS check ran
- **WHEN** a commit changing a `.rs` file is pushed
- **THEN** only the Rust check ran
- **WHEN** a commit changing a `.rs` file is pushed while the Rust stub exits 1
- **THEN** the push fails, and the remote branch still points at the commit it had before
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "pre-push runs only the checks for the languages the pushed commits touch"`

### Requirement: The iOS README documents every guardrail

`apps/ios/README.md` SHALL have a `## Guardrails` section that lists every guardrail of this capability and the compiler settings, gives the pinned versions of SwiftLint, swift-format and Rust, and says how to install and run each. It SHALL say that moving to a newer Rust is a deliberate change of the version in `rust-toolchain.toml` and `rust-version`.

#### Scenario: The README names every guardrail with the versions the repository pins

- **WHEN** the test reads `apps/ios/README.md`, the SwiftLint and swift-format versions exported by `apps/ios/scripts/swift-tools.mjs`, and the channel in `rust-toolchain.toml`
- **THEN** the `## Guardrails` section contains those three versions and the strings `SWIFT_TREAT_WARNINGS_AS_ERRORS`, `.swiftlint.yml`, `.swift-format`, `pnpm check:ios`, `pnpm check:rust`, `rust-toolchain.toml`, `rust-version`, `[workspace.lints]`, `unsafe_code`, `missing_docs`, `pedantic`, `pre-commit`, `pre-push`, `pnpm install` and `PI_GUI_TOOLS_DIR`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios-lint.test.mjs "the iOS README lists every guardrail and the pinned versions"`

### Requirement: The pinned iOS tools are chosen per platform

`apps/ios/scripts/swift-tools.mjs` SHALL pin one SwiftLint 0.65.1 release zip by SHA-256 for macOS and one for Linux x64, and SHALL fail on any other platform. The default tools folder SHALL stay `~/Library/Caches/pi-gui/tools` on macOS and SHALL follow the XDG cache folder on Linux. `PI_GUI_TOOLS_DIR` SHALL override it.

#### Scenario: The SwiftLint pin and the tools folder follow the platform

- **WHEN** the test asks `swiftlintPin` and `toolsDir` for `darwin` with `arm64` and with `x64`, for `linux` with `x64`, and for `linux` with `arm64` and `win32` with `x64`
- **THEN** both `darwin` cases get `portable_swiftlint.zip` with SHA-256 `c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0` and the folder `<home>/Library/Caches/pi-gui/tools`
- **AND** `linux` with `x64` gets `swiftlint_linux_amd64.zip` with SHA-256 `caeed6f4a679c35539ffaf124f6c4ab4a8416917f7d8796279dc52b74026059d`, the folder `<XDG_CACHE_HOME>/pi-gui/tools` when that variable is `/xdg`, and `<home>/.cache/pi-gui/tools` when it is unset or relative
- **AND** the other two cases throw "SwiftLint is not pinned for linux-arm64" and "SwiftLint is not pinned for win32-x64"
- **AND** `PI_GUI_TOOLS_DIR` set to `/tools` gives `/tools` on both platforms
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/swift-tools.test.mjs "the SwiftLint pin and the tools folder follow the platform"`

### Requirement: A SwiftLint run that skips a rule fails the iOS lint

`node apps/ios/scripts/ios.mjs lint` SHALL exit non-zero when SwiftLint's output has a line "Skipping enabled rule '<rule>'", even when SwiftLint itself exits 0. It SHALL name each skipped rule. SwiftLint prints this line when it cannot load SourceKit, so a Linux machine without a usable SourceKit cannot pass the check with fewer rules.

#### Scenario: A skipped rule fails the lint

- **GIVEN** a temporary `PI_GUI_TOOLS_DIR` with a fake `swiftlint` and a fake `swift-format` at the folders that `swift-tools.mjs` uses. Both print their pinned versions. The fake `swiftlint` prints `warning: Skipping enabled rule 'statement_position' because it requires SourceKit and SourceKit access is prohibited.` for a lint and exits 0. The fake `swift-format` exits 0
- **WHEN** `node apps/ios/scripts/ios.mjs lint` runs with that tools folder
- **THEN** it exits non-zero, and its output names `statement_position`
- **AND** with a fake `swiftlint` that prints nothing for a lint, it exits 0
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/swift-tools.test.mjs "a SwiftLint run that skips a rule fails the iOS lint"`
