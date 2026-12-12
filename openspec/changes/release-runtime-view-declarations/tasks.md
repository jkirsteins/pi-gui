## 1. Test first

- [x] 1.1 Write `packages/pi-sdk-driver/test/runtime-view-host.test.mts` with the three tests named in the spec: "unregistering a view releases its declaration and backend", "repeated reloads do not grow the held declarations", "invalidating a generation releases its declarations". Import `createRuntimeViewHost` from `../dist/process/runtime-view-host.js` and use a stub `RuntimeHostServices` that records `views.changed` payloads. Build backends with `defineFacet` from `@earendil-works/chord` and count disposal with `env.own`. Create declarations inside helper functions and hold them only through `WeakRef`. Get gc in the test file with `setFlagsFromString("--expose-gc")` from `node:v8` and `runInNewContext("gc")` from `node:vm`.
- [x] 1.2 Run the tests with `node --test` and confirm they fail on the current code.

## 2. Release declarations

- [x] 2.1 In `packages/pi-sdk-driver/src/process/runtime-view-host.ts`, replace the global `declarations` map with a per-generation map as described in design.md, release dropped ids and old generations of the same target in `onChanged`, release the generation in `onInvalidated`, and look up `views.activate` by generation and id.
- [x] 2.2 Run the three spec checks and `pnpm --dir packages/pi-sdk-driver test`. All pass.

## 3. Track the change folder

- [x] 3.1 In `.gitignore`, replace the line `release-*/` with `/apps/desktop/release-*/`. Change no other line.
- [x] 3.2 Run the repo-checks scenario check: `! git check-ignore -q openspec/changes/release-runtime-view-declarations/proposal.md && git check-ignore -q apps/desktop/release-candidate/x && git check-ignore -q apps/desktop/release-notification-onboarding/x`. It exits 0.
- [x] 3.3 Commit `.gitignore` and the whole folder `openspec/changes/release-runtime-view-declarations/` together, then push.
