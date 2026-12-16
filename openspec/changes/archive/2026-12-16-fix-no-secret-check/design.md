## Context

The test "no APNs key, device token or bearer secret is committed" in `scripts/remote-architecture-doc.test.mjs` reads every tracked file. It flags a PEM private key header, a `.p8` file name, a run of 100 or more hex digits and a `PUSH_BEARER` value. It skips the generated `apps/relay/worker-configuration.d.ts`. On `jk` it fails with two "100 or more hex digits" hits.

## Record of the current hits

- `crates/pi-remote-protocol/tests/pairing.rs` line 9: `const PRE_NAME_FIRST_MESSAGE`.
- `openspec/changes/archive/2026-12-15-desktop-phone-pairing/tasks.md` line 149: a task step that quotes the same constant.

Both are one value: 336 hex digits, starting `9a901e98b74b3751`. It is the first Noise handshake message, computed from fixed test keys in the pairing test. It grants no access. It is test data, not a secret.

## Goals / Non-Goals

**Goals:** the check passes on `jk`; test data is allowed by exact value only; a test proves the rules fire.

**Non-Goals:** new rules (such as a 64-hex device token rule), changing the test vector or archived files, changing other checks.

## Decisions

1. `findSecrets(files)` takes `[{ path, text }]` and returns `<path>: <rule>` strings, with the same rules and rule names as today. The repository test reads the tracked files as today and asserts `findSecrets(files)` is `[]`. The planted test calls it with in-memory files. This is the simplest way to feed planted files without touching disk.
2. The hex rule checks each match of `/[0-9A-Fa-f]{100,}/g`. A match is skipped when its SHA-256 hex digest is in `ALLOWED_TEST_HEX`. The set holds one digest, `968f0a29c613800c8ffa482f19643bd50ce364ae65199f1806c7ad550fed6201`, with a one-line comment on what it is and why it is allowed. A digest is stored instead of the value, because the 336-digit value would make the test file itself a hit. The match is on the whole run, so any other value still fails.
3. Planted values are built at run time, for example `"-----BEGIN " + "PRIVATE KEY-----"`, `"c".repeat(120)` and `"PUSH_" + "BEARER=" + "s".repeat(20)`.

Rejected: skipping `tests/` or `openspec/changes/archive/`. A real secret there would pass.

## Spikes

Run in `/tmp/spike-nosecret/` on 2026-12-16 against this worktree.

1. `node --test scripts/remote-architecture-doc.test.mjs`: the secret test fails with exactly the two hits above.
2. `git grep -nIE '[0-9A-Fa-f]{100,}'`: three hits, the skipped generated file and the two hits above. Both have SHA-256 digest `968f0a29...6201`.
3. A copy of the designed scan over every tracked file returns `[]`. With planted in-memory files it reports the PEM key, the unlisted 120-digit run and the `PUSH_BEARER` value.

## Risks / Trade-offs

- A 64-hex APNs device token is not caught. -> Accepted by the user. A bare 64-hex rule is too noisy (about 293 checksum lines in `Cargo.lock` alone).
- The digest hides the allowed value. -> The comment names the constant and its file.

## Review bar

The checks prove: the scan reports nothing on the branch; the PEM, 100+ hex and `PUSH_BEARER` rules each report a planted file; the test file holds no literal secret, because the repository scan reads it and passes.

They leave out, as accepted risk: git history, untracked and binary files, 64-hex device tokens, the `.p8` rule (unchanged and not planted), and secret formats the rules do not describe.
