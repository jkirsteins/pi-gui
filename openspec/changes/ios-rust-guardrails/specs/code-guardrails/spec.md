## ADDED Requirements

### Requirement: One command lints and format-checks the iOS app with pinned tools

The repository SHALL pin SwiftLint 0.65.1 and swift-format 604.0.0 (design.md Decision 1). `pnpm check:ios` SHALL run both, SwiftLint in strict mode, over `apps/ios/Pi` and `apps/ios/PiUITests`, using only the pinned copies, never a copy found on `PATH`. It SHALL exit non-zero on any finding and SHALL change no file. Code formatted by swift-format SHALL pass SwiftLint.

#### Scenario: check:ios passes on the app with the pinned tools only

- **GIVEN** a `swiftlint` and a `swift-format` first on `PATH` that record their call and exit 1
- **WHEN** `pnpm check:ios` runs at the repository root
- **THEN** it exits 0, prints the versions it used (SwiftLint 0.65.1 and swift-format 604.0.0), and neither fake tool was called
- **AND** every file under `apps/ios` has the same content as before the run
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios-lint.test.mjs "check:ios passes on the app with the pinned tools and changes no file"`

#### Scenario: check:ios rejects a planted SwiftLint finding and a planted swift-format finding

- **GIVEN** a temporary copy of `apps/ios/Pi`, `apps/ios/PiUITests`, `apps/ios/.swiftlint.yml` and `apps/ios/.swift-format`
- **WHEN** `node apps/ios/scripts/ios.mjs lint <copy>` runs on the copy with `Pi/LintProbe.swift` that uses `try!`
- **THEN** it exits non-zero, and its output names `LintProbe.swift` and `force_try`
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

### Requirement: The Rust toolchain is pinned

The repository root SHALL have a `rust-toolchain.toml` that pins channel `1.95.0` with profile `minimal`, the components `rustfmt` and `clippy`, and the targets `aarch64-apple-ios`, `aarch64-apple-ios-sim`, `aarch64-apple-darwin` and `x86_64-apple-darwin`. The workspace `rust-version` in the root `Cargo.toml` SHALL be the same string as the channel.

#### Scenario: cargo in the repository uses the pinned toolchain, and the desktop addon builds with it

- **WHEN** the test runs `rustc --version` and `rustup show active-toolchain` at the repository root, and reads `rust-toolchain.toml` and the root `Cargo.toml`
- **THEN** rustc is 1.95.0, the active toolchain is `1.95.0-<host>` set by `rust-toolchain.toml`, the file lists exactly the components and targets above, the installed components and targets include them, and `rust-version` equals the channel
- **AND** `node apps/desktop/scripts/build-remote-addon.mjs` builds the addon for `x86_64` and `arm64`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/rust-guardrails.test.mjs "the Rust toolchain is pinned to the workspace rust-version" && node apps/desktop/scripts/build-remote-addon.mjs && test "$(lipo -archs apps/desktop/out/native/pi_remote_node.node)" = "x86_64 arm64"`

### Requirement: Every Rust crate shares one set of strict lints

The root `Cargo.toml` SHALL define `[workspace.lints]` that deny `unsafe_code`, `missing_docs`, clippy pedantic and `allow` attributes without a reason (design.md Decision 6). Every workspace member SHALL inherit them. Only the spike crates MAY allow `missing_docs`, at their crate root with a reason. `pnpm check:rust` SHALL run clippy with `--all-features` and pass.

#### Scenario: Every crate inherits the lints and the Rust check passes

- **WHEN** the test lists the workspace members with `cargo metadata --no-deps` and reads each member's `Cargo.toml` and the root `Cargo.toml`
- **THEN** every member has `[lints]` with `workspace = true`, the root defines the four lint levels above, and the clippy step of `scripts/check-rust.mjs` passes `--all-features`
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
- **AND** a second run leaves the shim byte for byte the same
- **AND** in a checkout of a commit without `scripts/git-hooks.mjs`, a commit succeeds
- **AND** the root `package.json` `postinstall` script runs `node scripts/install-git-hooks.mjs`, and the installer exits 0 in a folder that is not a git repository
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "install writes path-free hooks into the shared hooks folder"`

### Requirement: Pre-commit formats staged Swift and Rust files and blocks only on lint findings

Pre-commit SHALL format the staged content of staged iOS Swift files and `.rs` files with the pinned formatters and stage the result, keeping unstaged parts out of the commit and in the working tree, without `git stash`. A SwiftLint or clippy finding, or a file that cannot be formatted, SHALL block the commit; formatting alone SHALL not. With no staged Swift or Rust file, it SHALL start no tool (design.md Decision 8).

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
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "pre-commit formats and re-stages only the staged part of Swift and Rust files"`

#### Scenario: Pre-commit blocks a commit on a SwiftLint or clippy finding

- **GIVEN** the throwaway repository of the scenario above
- **WHEN** a staged Swift file uses `try!`
- **THEN** the commit fails, `HEAD` does not move, and the output names `force_try`
- **WHEN** instead a staged `.rs` file has a documented `pub fn` with an `as u8` cast of a `u64`
- **THEN** the commit fails, `HEAD` does not move, and the output names `cast_possible_truncation`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "pre-commit blocks a commit on a SwiftLint or clippy finding"`

### Requirement: Pre-push runs the iOS and Rust checks only for the languages the pushed commits touch

Pre-push SHALL list the files of every pushed commit the remote does not have yet. It SHALL run the iOS check (`pnpm check:ios`) when they touch iOS Swift files or the Swift lint configs, and the Rust check (`pnpm check:rust`) when they touch `.rs` files, `Cargo.toml`, `Cargo.lock` or `rust-toolchain.toml` (design.md Decision 8). It SHALL block the push when a check fails, and run no check otherwise.

#### Scenario: Each push runs only the checks it needs

- **GIVEN** a throwaway repository with a bare remote, the hooks installed, and stub check scripts at `apps/ios/scripts/ios.mjs` and `scripts/check-rust.mjs` that record their call
- **WHEN** a new branch with one commit that changes only a `.ts` file is pushed
- **THEN** the push succeeds and no check ran
- **WHEN** two commits are pushed together, the first changing `apps/ios/Pi/A.swift` and the second a `.ts` file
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
