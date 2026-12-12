## 1. Test first

- [x] 1.1 Write `packages/pi-sdk-driver/test/runtime-view-host.test.mts` with the three tests named in the spec: "unregistering a view releases its declaration and backend", "repeated reloads do not grow the held declarations", "invalidating a generation releases its declarations". Import `createRuntimeViewHost` from `../dist/process/runtime-view-host.js` and use a stub `RuntimeHostServices` that records `views.changed` payloads. Build backends with `defineFacet` from `@earendil-works/chord` and count disposal with `env.own`. Create declarations inside helper functions and hold them only through `WeakRef`. Get gc in the test file with `setFlagsFromString("--expose-gc")` from `node:v8` and `runInNewContext("gc")` from `node:vm`.
- [x] 1.2 Run the tests with `node --test` and confirm they fail on the current code.

## 2. Release declarations

- [x] 2.1 In `packages/pi-sdk-driver/src/process/runtime-view-host.ts`, replace the global `declarations` map with a per-generation map as described in design.md, release dropped ids and old generations of the same target in `onChanged`, release the generation in `onInvalidated`, and look up `views.activate` by generation and id.
- [x] 2.2 Run the three spec checks and `pnpm --dir packages/pi-sdk-driver test`. All pass.

## 3. Track the change folder

- [x] 3.1 In `.gitignore`, replace the line `release-*/` with `/apps/desktop/release-*/`. Change no other line.
- [x] 3.2 Run the repo-checks scenario check (its `Verified by` command in specs/repo-checks/spec.md). It exits 0.
- [x] 3.3 Commit `.gitignore` and the whole folder `openspec/changes/release-runtime-view-declarations/` together, then push.

## Review fix round 1

See design.md, "Review fix round 1", for the reasons. Do these steps in order. Commit the openspec edits with the fix.

- [x] R1.1 Write the failing tests first, in `packages/pi-sdk-driver/test/runtime-view-host.test.mts`, reusing `setup()` and `targetOf()`. Give `setup()` access to `handlers` (return it) so the tests can call `views.connect` and `views.receive`.
  - Test "a connect waiting on a host does not survive the view's unregister": publish one view in generation `g1`, then await its activation. Start `handlers["views.connect"](["c1", "g1", id], signal)` without awaiting it. Then await a publish of an empty list in `g1`. Assert that the connect promise rejects with /Desktop view backend is unavailable/. Assert that `handlers["views.receive"](["c1", {}], signal)` rejects with /Desktop view connection is unavailable/. On today's code the connect fulfils, so the test fails.
  - Test "re-registering the same declaration object gives it a new id and a working backend": give the declaration a backend whose first `setup` calls `env.onActivate(() => new Promise((resolve) => { release = resolve; }))`. Later setups do not defer. Publish it in `g1` and record id1. Start activation of id1 without awaiting it. Wait 5 ms. Publish an empty list, then publish the same object again, and record id2. Call `release()` and await the first activation. Assert `id2 !== id1`. Await activation of id2, then await `views.connect(["c2", "g1", id2])` and assert that it fulfils. After `collect()`, assert that `disposed` equals the one id of the view. On today's code id2 equals id1, so the test fails.
  - In both reload tests ("repeated reloads do not grow the held declarations"), replace `assert.equal(disposed.length, 19)` with `assert.deepEqual([...disposed].sort(), Array.from({ length: 19 }, (_, n) => `view-${n}`).sort())`.
- [x] R1.2 In `packages/pi-sdk-driver/src/process/runtime-view-host.ts`, remove the `ids` WeakMap and the `declarationId` function. In `observer.onChanged`, after the loop that releases other generations:
  - `const previous = generations.get(runtime.generation)?.declarations;`
  - `const previousIds = new Map([...(previous ?? [])].map(([id, declaration]) => [declaration, id]));`
  - Build `current` with `current.set(previousIds.get(declaration) ?? randomUUID(), declaration)` for each declaration.
  - `const wireIds = new Map([...current].map(([id, declaration]) => [declaration, id]));`
  - Keep the loop that disposes ids that are in `previous` but not in `current`.
  - In the payload, use `declarationId: wireIds.get(declaration)!`.
- [x] R1.3 In `views.connect`, replace `const host = await hosts.get(key); if (!host) throw ...` with `const pending = hosts.get(key); const host = await pending; if (!host || hosts.get(key) !== pending) throw new Error("Desktop view backend is unavailable");`.
- [x] R1.4 Run `pnpm --dir packages/pi-sdk-driver test`, the three runtime-processes `Verified by` commands and the repo-checks `Verified by` command. All pass. Commit and push.
- [x] R1.5 The repo-checks `Verified by` command now uses `git check-ignore -q --no-index`, so it still detects a wrong rule after the change folder is tracked. Run it as written in specs/repo-checks/spec.md. It exits 0. Commit the openspec edits and push.
