---
id: TASK-410
title: >-
  Pre-commit hook: close the symlink race between the path check and the merge
  write-back
status: To Do
assignee: []
created_date: '2026-12-16T09:30:05Z'
labels:
  - tooling
  - ios
dependencies: []
priority: low
type: bug
ordinal: 501000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Known limit accepted by the user in TASK-360.20 (PR #162, OpenSpec change ios-rust-guardrails) after both review fix rounds were used. It was the third-pass BLOCKING finding, closed by the user as a documented known limit.

**Finding:** at `scripts/git-hooks.mjs` (around line 64), pre-commit checks with `workingCopyKind(file)` that no prefix of the path is a symlink. It then runs `git merge-file` and writes the merged bytes to the working copy. If a parent folder is replaced with a symlink to another folder while `git merge-file` runs, the write goes through the new symlink and overwrites an unrelated untracked file. Node's `O_NOFOLLOW` covers only the last path component, so a full fix needs a per-component open or a re-check after the write.

**Impact:** it needs a folder swap within milliseconds during the user's own commit. It is not a security boundary, because the same user can write those files directly.

**Reproduction script** (from the reviewer; run it from a folder holding an archive of the PR head, with scripts/, apps/ios/scripts/swift-tools.mjs and rust-toolchain.toml):

```bash
#!/usr/bin/env bash
set -eu
archive=$(cd "$(dirname "$0")" && pwd)
root=$(mktemp -d "${TMPDIR:-/tmp}/guardrails-hook-swap.XXXXXX")
cd "$root"
git init -q -b main
mkdir -p scripts apps/ios/scripts src nested fake-bin
cp "$archive/scripts/"{git-hooks,check-rust,install-git-hooks}.mjs scripts/
cp "$archive/apps/ios/scripts/swift-tools.mjs" apps/ios/scripts/
cp "$archive/rust-toolchain.toml" .
printf '[package]\nname="hook-probe"\nversion="0.0.0"\nedition="2024"\n' > Cargo.toml
printf 'fn main() {}\n' > src/main.rs
export PATH="$HOME/.cargo/bin:$PATH"
cargo generate-lockfile -q
node scripts/install-git-hooks.mjs
block() { printf 'fn one() {\n%slet _value = 1;\n}\n\nfn two() {\n    let _value = %s;\n}\n' "$1" "$2"; }
block '  ' 2 > nested/sample.rs
git add nested/sample.rs
block '  ' 9 > nested/sample.rs
mkdir replacement
printf 'UNSTAGED SENTINEL\n' > replacement/sample.rs
export REAL_GIT=$(command -v git)
export REVIEW_ROOT="$root"
cat > fake-bin/git <<'SH'
#!/bin/sh
if [ "$1" != merge-file ]; then exec "$REAL_GIT" "$@"; fi
"$REAL_GIT" "$@" || exit $?
: > "$REVIEW_ROOT/merge-done"
i=0
while [ ! -f "$REVIEW_ROOT/continue" ] && [ "$i" -lt 500 ]; do sleep .01; i=$((i+1)); done
[ -f "$REVIEW_ROOT/continue" ]
SH
chmod +x fake-bin/git
printf 'TARGET BEFORE: '; shasum -a 256 replacement/sample.rs
PATH="$root/fake-bin:$PATH" node scripts/git-hooks.mjs pre-commit > hook.log 2>&1 &
hook=$!
for ((i=0;i<500;i++)); do [[ -f merge-done ]] && break; sleep .01; done
if [[ ! -f merge-done ]]; then printf "No synchronization marker.\n" >&2; exit 2; fi
mv nested retained
ln -s replacement nested
touch continue
result=0; wait "$hook" || result=$?
printf 'HOOK STATUS: %s\n' "$result"; rg -n '.' hook.log
printf 'TARGET AFTER: '; shasum -a 256 replacement/sample.rs
printf 'TARGET CONTENTS:\n'; rg -n '.' replacement/sample.rs
printf 'STAGED CONTENTS:\n'; git show :nested/sample.rs
printf 'TEMP: %s\n' "$root"

```

Expected after the fix: the hook leaves `replacement/sample.rs` unchanged (its SHA-256 is the same before and after).

Related tasks: TASK-360.20
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The reviewer's swap-during-merge reproduction leaves the unrelated target file unchanged, and an automated test proves it
<!-- AC:END -->
