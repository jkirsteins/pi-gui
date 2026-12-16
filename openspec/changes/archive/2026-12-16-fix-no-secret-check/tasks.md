## 1. Planted secrets test

- [x] 1.1 In `scripts/remote-architecture-doc.test.mjs`, add the test "planted secrets are caught". It calls `findSecrets` with three in-memory files built at run time (design decision 3): a PEM key, an unlisted 120-digit hex run and a `PUSH_BEARER` value. Assert the exact list of three offenders. Run it and see it fail, because `findSecrets` does not exist yet.

## 2. Scan function and allow-list

- [x] 2.1 Add `ALLOWED_TEST_HEX` and `findSecrets(files)` (design decisions 1 and 2) to the same file, with a one-line comment on the allowed entry.
- [x] 2.2 Make the test "no APNs key, device token or bearer secret is committed" read the tracked files as today and assert `findSecrets(files)` is `[]`.
- [x] 2.3 Run both scenario checks with `node plugins/lifecycle/bin/check.mjs` and `node --test scripts/remote-architecture-doc.test.mjs`. All pass.
- [x] 2.4 Commit with this OpenSpec change and push.
