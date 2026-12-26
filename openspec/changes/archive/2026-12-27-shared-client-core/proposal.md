## Why

The desktop window keeps its client state in TypeScript. The phone keeps it in the Rust core `crates/pi-remote-core`. Every feel fix in TASK-473 (optimistic messages, client ids, message states, drafts, transcript cache and merge, reconnect, instant thread actions) would be built twice and drift apart. The user decided that desktop and phone are one product with the same code. This change moves the client state both surfaces share into one Rust core. Behaviour does not change yet. Later TASK-473 subtasks then change it once, in the core.

The user also set a standing rule: "We need to make sure new features are added in the core btw we should never extend anything specifically in typescript." This change records that rule and adds a check that enforces it.

## What Changes

- New crate `crates/pi-client-core`: plain Rust with no dependencies. It holds the open thread's transcript (paging and merge), per-thread drafts, outgoing messages and composer state. Its `testing` feature has a fake desktop host that can delay a reply, hold it until released, or fail it, plus one test suite that runs on both surfaces.
- New crate `crates/pi-client-wasm`: the window's binding. It is WebAssembly built with wasm-bindgen and runs inside the sandboxed renderer. There is no new preload or IPC API.
- `apps/desktop/contracts/client-core.ts` loads the core in the window and in Node unit tests. The TypeScript modules that held the moved logic keep their exported names as thin wrappers over the core, so existing callers and tests do not change.
- `crates/pi-remote-core` (the phone) uses the shared core for the same areas. The phone works as it does today.
- `scripts/build-client-core.mjs` builds the core. `pnpm build:shared` and the desktop build run it, so building the desktop app now needs Rust.
- `scripts/check-client-core-owner.mjs` (run by `pnpm check`) fails when moved logic comes back outside the core, or when the logic of any `.ts` or `.tsx` file under `apps/desktop/src` grows. The rule also goes into `apps/desktop/AGENTS.md`.

## Capabilities

### New Capabilities

- `shared-client-core`: one Rust client-state core for the desktop window and the phone (transcript, drafts, outgoing messages, composer state), its WebAssembly binding in the window, the fake desktop host with its suite for both surfaces, and the rule that new client features go into the core.

### Modified Capabilities

None. Behaviour stays the same, so no existing requirement changes.

## Impact

- Rust: new crates `pi-client-core` and `pi-client-wasm`. `pi-remote-core` changes inside (`mirror.rs`, `app.rs`, `items.rs`). One new quiet phone event, `EditDraft`, so the Swift bindings are generated again.
- Desktop: `use-composer-draft-sync.ts`, `use-session-composer.tsx`, `desktop-app-state.ts`, `contracts/desktop-state.ts` and `src/main.tsx`.
- iOS: `ComposerBar.swift` sends the field's text to the core.
- Build and CI: `rust-toolchain.toml` adds the `wasm32-unknown-unknown` target. The build script installs wasm-bindgen-cli 0.2.131 with cargo when it is missing. Each CI job that builds pays for that install, about 2 minutes (measured locally; the workflow policy allows no cache action).
- Guards: `scripts/check-renderer-boundary.mjs` allows the generated binding folder and nothing else that resolves to a local declaration file. Prettier and ESLint ignore that folder. `apps/desktop/playwright.config.ts` excludes it from transpiling, so Node unit tests can load the core.
- Out of scope here: the thread list (TASK-473.25) and the thread actions (TASK-473.26). Per surface for now: cards and questions, the message queue, the model and thinking pickers, settings, and all other client state.
