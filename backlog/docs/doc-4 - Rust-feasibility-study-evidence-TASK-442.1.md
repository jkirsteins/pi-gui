---
id: doc-4
title: 'Rust feasibility study: evidence (TASK-442.1)'
type: other
created_date: '2026-12-31T14:17:28Z'
tags:
  - rust
  - headless
  - feasibility
  - task-442
---
# Rust feasibility study: evidence (TASK-442.1)

These are the section reports behind the feasibility report of TASK-442.1, written by research helpers on 2026-12-31 and kept as they were written, because their working folder is deleted. **Read the feasibility report first. Where the two differ, the feasibility report is right.** Known differences:

- Effort in "engineer-weeks", "weeks of one developer" or "agent-team days" is replaced by the table in section 3 of the feasibility report.
- File paths into a scratch folder no longer exist.
- The spec map is in the appendix of the feasibility report, not here.


---

# Section: Host

### The host that runs threads and workers (criterion #11, process part of #8)

Scratch folder with all spikes, scripts and logs: `task-442-1-rust-fe-b8df56/host/` in the study's scratch folder (paths below are relative to it). Clone: `host/repo` at commit `ac903c3f7`.

#### Summary

- The real pi-gui host (`DesktopAppStore` and everything it pulls in: 112 files, about 40,500 lines of `apps/desktop/electron`) already runs under plain Node with no Electron, on macOS and in a Linux container. It forks the real pi runtime bundle with `child_process.fork`; a sent message gets a streamed reply from a local model, and Stop ends the run. Measured, Spike 1.
- A Rust process of about 600 lines spawns the same Node pi runtime and drives it over the existing protocol (version 1, newline JSON on Node's IPC fd), on macOS and Linux. Measured, Spike 2. The protocol is small (14 message kinds, about 70 host-to-runtime and 63 runtime-to-host methods). What a Rust host must reimplement is the about 50,000 lines of host logic behind it, which grew by 45,712 added lines in the last 30 days.
- Memory on Linux (PSS): a Node host costs about 160 to 180 MB, a Rust host 1 to 2 MB; each pi runtime costs 150 to 210 MB in both. The host language decides about 30% of the total at 1 thread and about 9% at 10 threads. Idle host start: Node about 0.7 s, Rust milliseconds; a thread's first word waits mostly on its pi runtime (about 0.7 s) in both.
- Binding pi's library into the Rust process means embedding a JavaScript engine; it would lose the per-family crash and Stop isolation and saves little memory. Keep pi in Node processes.
- The phone bridge addon (`crates/pi-remote-node`) builds, loads in Node and passes its 65 tests on Linux. It is macOS-only by a user scope decision (2026-12-13), not for a technical reason.
- Recommendation: a shared TypeScript host now (TASK-563 before TASK-442), about 1.5 to 4 days of agent time for TASK-563.1; Rust later, piece by piece behind its seams. A Rust host now is about 9 to 22 days plus a freeze-or-port-twice decision and a long soak, and holds back the server.

#### 1. Inventory: what in `apps/desktop/electron` needs Electron

Basis: repository at commit `ac903c3f7` (branch `jk`), read 2026-12-31.

Size (sourced, `wc -l` on non-test `.ts`): 62,576 lines. By folder: application 10,168 (of which `app-store.ts` 9,148), platform 6,162, remote 5,074, orchestration 4,662, conversation 4,515, mcp 2,968, ipc 3,111, workspace 3,022, diagnostics 2,482, workbench 2,119, workflows 2,057, runtime 1,895, persistence 1,878, scheduled-tasks 1,859, windows 1,380, extensions 1,268, project-runs 1,037, merge-queue 972, thread-pause 956, turn-gate 594, pull-requests 511, main.ts 2,620, preload.ts 907.

The task text says 25 non-test files import Electron. Confirmed: 25 (sourced, grep for `from "electron"`). Of those, 6 are type-only imports.

| File | What it uses | Host or desktop | Replacement on a server under plain Node |
| --- | --- | --- | --- |
| `main.ts` | app, BrowserWindow, clipboard, dialog, Menu, nativeImage, nativeTheme, net, powerMonitor, protocol, shell | Both: composition of host and shell | Split into a host composition (store, runtime host handlers, orchestration, scheduled-task and workflow bridges, MCP hub, phone bridge owner, phone view) and a desktop shell (windows, menus, protocols, dialogs). This is the main work item. |
| `preload.ts` | contextBridge, ipcRenderer, webUtils | Desktop | Not needed. |
| `windows/window-owner.ts` | BrowserWindow, WebContents | Desktop | Not needed. |
| `windows/window-chrome.ts`, `pending-draft-flush.ts`, `renderer-crash-recovery.ts` | types only | Desktop | Not needed. |
| `ipc/main-frame-ipc.ts`, `ipc/register-desktop-ipc.ts` | ipcMain, shell | Desktop | Not needed; the phone uses `remote/phone-*` over the bridge. |
| `diagnostics/lag-probe.ts`, `lag-probe-ipc.ts` | app.getPath, BrowserWindow, powerMonitor, ipcMain | Desktop diagnostics | Optional; the core is plain Node (`lag-probe-core.ts`). |
| `extensions/extension-view-actions.ts` | webContents | Desktop (extension frames) | Not needed headless. |
| `platform/notification-manager.ts`, `notification-permission.ts` | Notification, app, shell, macOS helper | Desktop | Phone push already goes through the bridge (`phonePushSink`). |
| `platform/theme-manager.ts` | nativeTheme | Desktop | Not needed. |
| `platform/update-checker.ts` | app, net, Notification, shell | Desktop | Server updates are TASK-563.6 (package manager or self-update). |
| `platform/terminal-service.ts` | WebContents type | Desktop | Not needed. |
| `conversation/session-visibility.ts` | BrowserWindow type | Host, typed against a window | A "which threads are being viewed" callback; headless answers "none". |
| `application/app-store.ts` | BrowserWindow type (`getWindow`) | Host | Same callback; the spike passed nothing and it worked. |
| `runtime/spawn-runtime.ts` | utilityProcess | Host | `child_process.fork(..., { serialization: "advanced" })`. Proven in the spike; the runtime entry already falls back to `nodeParentPort`. |
| `mcp/hub/hub-process.ts` (+ `mcp-hub-entry.ts` uses `process.parentPort`) | utilityProcess | Host | `fork` plus a small port shim in the entry (as `runtime-entry.ts` already has). Not run in the spike. |
| `remote/bridge-process.ts` (+ `bridge-entry.ts` uses `process.parentPort` and the global `WebSocket`) | utilityProcess | Host | `fork` plus the same shim. Node 22+ has a global `WebSocket`. Not run in the spike. |
| `providers/provider-api-keys.ts` | safeStorage | Host | The class already takes a `SecretBox` interface. On a server: a file readable only by the service user (mode 0600 in a 0700 folder), optionally loaded from systemd credentials (`LoadCredential=`) or an environment file. pi itself already keeps `auth.json` with mode 0600 (sourced: `pi-coding-agent/dist/core/auth-storage.js`, `AUTH_FILE_WRITE_OPTIONS = { mode: 0o600 }`). On Linux the code already refuses Electron's `basic_text` backend, so desktop Linux without a keyring cannot store keys today. |
| `remote/remote-identity.ts` | safeStorage | Host | Same `SecretBox`. |
| `ipc/composer-attachment-pixels.ts` | nativeImage | Host (attachments, including phone uploads) | Read pixel size from the PNG/JPEG/GIF/WebP header in TypeScript (about 100 lines), or `sharp` (already an allowed build dependency). |
| `workspace/workspace-icons/electron-raster.ts` | nativeImage | Host (project icons for the phone) | Same; or keep SVG and PNG as-is and skip re-encoding on the server. |

Indirect dependence, found by grep for `process.execPath`, `ELECTRON_RUN_AS_NODE`, `process.resourcesPath`, `app.getAppPath`, `isPackaged`, `parentPort`, `process.versions.electron`:

- `process.execPath` used as "a Node binary" with `ELECTRON_RUN_AS_NODE=1`: `bundled-tools.ts` (openspec), `mcp/bundled-mcp-servers.ts` (chrome-devtools MCP), `packages/pi-sdk-driver/src/mcp-cli.ts` (`pi mcp`), `mcp/hub/mcp-hub.ts`. Under plain Node `process.execPath` is `node` and Node ignores the variable, so these work unchanged (assumption for these four paths; the runtime path was exercised).
- `isPackaged`, `process.resourcesPath`, `app.getAppPath()` decide where the lifecycle plugin, bootstrap script, bundled tools and the chrome-devtools MCP live (`lifecycleRoot`, `bootstrapRoot`, `resolveBundledTools`). A server needs one "resources folder" setting. The spike passed paths in the clone.
- `app.getPath("userData")`: the env override `PI_APP_USER_DATA_DIR` already exists. A server would default to `$XDG_STATE_HOME` or `~/.local/state/<generic-name>` on Linux and `~/Library/Application Support/<generic-name>` on macOS.
- `app.requestSingleInstanceLock()`: a server needs a pid lock file.
- `platform/process-guard.ts`: a macOS helper binary inside the app bundle that kills leftover processes if main dies. On Linux, systemd `KillMode=control-group` does this; on macOS launchd kills the job's process group. TASK-401 covers Linux.
- `worktree-manager.ts` checks `process.versions.electron` only to avoid Electron's asar file handling; plain Node takes the normal path.
- `packages/catalogs` refuses catalog writes when `PI_GUI_PROCESS_ROLE=runtime`. Its message says "Electron's main process", but the check is only the variable. See blocker 1 below.
- `remote/remote-bridge-owner.ts` returns early unless `platform === "darwin"`; `apps/desktop/scripts/build-remote-addon.mjs` skips non-macOS.

Conclusion (sourced plus measured): 11 of the 25 files are desktop-only, `main.ts` composes host and desktop, 6 use only types or a viewing callback, and 7 are host code that needs a replacement: three spawners, two secret stores, two image decoders. All seven already sit behind small functions or interfaces. The real coupling is `main.ts`, which composes host and desktop in one 2,620-line file.

#### 2. Spike 1: the real host under plain Node, no Electron

Code: `host/spike-node-host/host.ts` (about 250 lines), built with esbuild with `electron` aliased to a stub that records every export touched (`electron-stub.cjs`). Run: `host/spike-node-host/build.sh` then `host/spike-node-host/run.sh` (clean environment, own HOME and data folder).

What it starts: the real `DesktopAppStore` with its real owners (conversation, workspace, orchestration, scheduled tasks, workflows, persistence, turn gate, runtime router), the real `ProviderApiKeyStore`, the real `createMainHostHandlers`, and the real runtime bundle `apps/desktop/out/main/runtime.js` (built by `electron-vite build` in the clone) forked with `child_process.fork({ serialization: "advanced" })`. The model is the repository's scripted OpenAI-compatible server (`apps/desktop/tests/helpers/scripted-openai-server.ts`), streaming 40 chunks 150 ms apart. The spike adds a project folder, starts a thread with a prompt through `startThreadFromPhone`, counts `assistantDelta` events, calls `cancelCurrentRun` after 5 deltas, and passes when the thread is idle again and the model stopped before chunk 40.

What it leaves out: the MCP hub, the phone bridge, extension views (stubbed), and the store-backed orchestration, scheduled-task and workflow bridges, which `main.ts` builds (stubbed as empty objects; the runtime logged "could not look up the workflow of a thread" and carried on).

Result (measured):
- macOS 27.0.1, Apple M1 Max, 10 cores, 64 GiB, Node 26.4.0: SPIKE_OK, repeated about 8 times with 1, 2 and 5 threads. Electron exports touched at run time: only `safeStorage` (`isEncryptionAvailable`, stubbed to false; no keys were saved).
- Linux: Debian 12 container `node:26-bookworm` (Node 26.15.1, aarch64, OrbStack kernel 7.0.11), same bundle: SPIKE_OK. Store ready 186 ms after start, workspace runtime ready, first delta, Stop, idle.
- Bundle closure: 112 files, 40,546 lines of `apps/desktop/electron`, plus the lifecycle plugin and the client-core wasm. Three files that import Electron are in it (`electron-raster.ts`, `composer-attachment-pixels.ts`, `provider-api-keys.ts`), and none of them calls Electron on this path except `safeStorage.isEncryptionAvailable`.
- External packages the bundle and runtime load besides the workspace packages: `cross-spawn`, `yaml`. Nothing native beyond what pi loads.

Blockers hit, in order:
1. Environment leak: running from inside pi-gui, the spike inherited `PI_GUI_PROCESS_ROLE=runtime` and `PI_GUI_RUNTIME_CONFIG`, so the catalog refused every write and no workspace could be added. The test helper already strips these (`INHERITED_APP_ENV_VARS` in `tests/helpers/electron-app.ts`). A server service must start with a clean environment. Fixed by `env -i` in `run.sh`.
2. `electron` import at load time: solved by aliasing to a stub. A real host package must not import `electron` at all; three files need their Electron call moved behind an injected function.
3. Main-only composition: orchestration, scheduled-task and workflow bridges, MCP hub, phone bridge and extension views are wired in `main.ts`, not in the store. The spike had to stub them. A shared host must move that wiring out of `main.ts`.
4. Not a blocker for Node, but important for Rust: with `serialization: "json"` instead of `"advanced"`, the run broke. `undefined` in a parameter array becomes `null` in JSON (`catalog.sessions.setStoppedReplyId(ref, undefined)` arrived as `null`), the catalog codec rejected `null`, "saving the stopped run failed" and the thread stayed "running". In one run exactly two calls carried such a `null`: `catalog.sessions.setStoppedReplyId` and `orchestration.decisionPolicy`. Advanced serialization is V8 structured clone, which only a JavaScript peer speaks.

#### 3. Spike 2: the smallest useful Rust host

Code: `host/spike-rust-host/src/main.rs` (about 600 lines, dependencies `serde_json` and `libc`). Build: `cargo build --release` (7 s). Run: `host/spike-rust-host/run.sh [threads]`.

How it talks to pi: it spawns `node apps/desktop/out/main/runtime.js` (the unchanged runtime bundle) with a socket pair on fd 3, `NODE_CHANNEL_FD=3` and `NODE_CHANNEL_SERIALIZATION_MODE=json`. Node then treats fd 3 as its IPC channel with newline-delimited JSON, so the runtime's `process.send` and `process.on("message")` work without any change. The Rust host waits for `ready` (checks protocol version 1), pushes `config`, sends `createSession`, `watchSession` and `sendUserMessage`, acknowledges every `event` with `eventAck`, sends `cancelCurrentRun` after 5 deltas, answers the runtime's `call`s, and ends with `shutdown`. It keeps the catalog in memory and treats `null` as "clear" for `setStoppedReplyId`. It also runs the scripted model itself.

Result (measured):
- macOS (same machine): SPIKE_OK, repeated about 6 times. One thread: runtime ready about 1.1 to 1.5 s after start, first delta 0.2 to 0.4 s after the session, Stop to idle 10 to 100 ms, the runtime exits 40 ms after `shutdown`.
- Linux container (same image, Rust 1.95.0): SPIKE_OK; Stop to idle 27 ms.
- Host calls the runtime made in a minimal run: `catalog.workspaces.getWorkspace`, `catalog.workspaces.upsertWorkspace`, `catalog.sessions.upsertSession`, `catalog.sessions.setStoppedReplyId`, `catalog.setSessionFile`, `turnCapture.boundary`, `views.changed`, `mcpUse.hint`. With pi-gui's built-in extensions on (lifecycle, orchestration, workflows): also `orchestration.decisionPolicy`, `orchestration.pullRequests`, `runtime.childStarted`, `workflows.workflowOf`. Unanswered calls fail softly; the run still worked.

Protocol surface (sourced: `packages/pi-sdk-driver/src/process`, 1,127 lines):
- Envelope: 8 message kinds from host to runtime (`request`, `cancelRequest`, `response` ok/error, `eventAck`, `ping`, `config`, `shutdown`), 6 from runtime to host (`ready`, `response`, `call`, `cancel`, `event`, `pong`). Protocol version 1.
- Requests the host can send: 33 session methods, 4 workspace methods, 28 runtime-supervisor methods (`rs.*`), 5 view methods: 70.
- Calls the runtime makes into the host: 20 catalog methods, 16 orchestration, 8 workflows, 3 scheduled tasks, 3 `mcpUse.*`, `mcpHub.server`, 2 `turnGate.*`, `turnCapture.boundary`, 5 `views.*`, `openUrl`, `endOfRun.slowStep`, `runtime.childStarted`, and `callback` (a function passed as a parameter, encoded as `{__fn: id}`): about 63. Abort signals travel as `{__signal: 1}` plus `cancelRequest`.
- Payload types: `SessionDriverEvent` has 18 event types; the shared contract package `packages/session-driver` is 1,763 lines of types, `packages/catalogs` 884 lines.

What a Rust host would have to reimplement:
- The protocol itself: small. Envelope, request ids, event acknowledgement per subscription, callbacks and signals: the spike did the core of it in about 300 lines. Typed Rust structs for the 70 + 63 methods and their payloads would be generated or hand-written from `session-driver` and `catalogs` types (the repo already generates TypeScript from Rust with `typeshare` for the remote protocol; the reverse direction is needed here).
- A JSON-clean protocol: either the runtime normalizes `undefined` and other structured-clone-only values before sending, or the contracts change. Small, but it touches the shared contract and must be done before any non-JS host.
- Everything behind the protocol: the catalog (`JsonCatalogStore` and its strict codec), the runtime router (families, heartbeat, crash handling, process groups), and then all host owners: the store and its projection, conversation (drafts, queues, attachments), workspace and worktrees, orchestration and supervision, epic workflows, merge queue, scheduled tasks, thread pauses, turn gate, persistence with its exact file formats and backups, MCP hub, the phone API (`remote/phone-*`, 5,074 lines), task-state watchers for the lifecycle. That is the about 50,000 lines. This, not the protocol, decides the effort.
- What stays in Node either way: pi, `packages/pi-sdk-driver`, the lifecycle plugin (`plugins/lifecycle`, loaded inside the runtime), user extensions (loaded by pi with jiti), the MCP servers.

#### 4. The phone bridge on Linux

Why it is macOS-only today (sourced): `docs/remote-architecture.md` line 20, "Scope change by the user on 2026-12-13: ... macOS only (no non-macOS builds of the addon or the phone access for now)". It shows in three places: `build-remote-addon.mjs` skips non-macOS, `RemoteBridgeOwner` returns unless `platform === "darwin"`, and the identity is encrypted with Electron `safeStorage`.

Measured on Linux (container above): `cargo build --locked --release -p pi-remote-node --features node --lib` succeeds in 47 s, produces a 5.2 MB `libpi_remote_node.so`, which Node loads (`require` exposes `Bridge`). `cargo test -p pi-remote-node -p pi-remote-protocol`: 65 passed, 0 failed. The crate is sans-IO pure Rust (ed25519-dalek, sha2, serde, napi); the WebSocket is opened by the JavaScript entry with the global `WebSocket`, which Node has. Not tested: a live pairing and relay session from Linux, and an x86_64 Linux build.

What Linux needs: build the addon for linux-x64 and linux-arm64, remove the darwin check, store the identity with the server `SecretBox`. A Rust host would link the crate directly and drop the napi layer and the bridge process.

#### 5. Running pi's library from Rust: why "keep Node", and the alternatives

The user asked: "why do we need to keep node? Pi has a library that encapsulates the behavior. Can't we bind that?" pi's library (`@earendil-works/pi-coding-agent`, about 69,000 lines of JavaScript in `dist`, 23 MB) is JavaScript that uses Node APIs (child processes, files, process groups, `jiti` to load TypeScript extensions at run time). Rust can only use it by running a JavaScript engine. "Binding" means choosing where that engine runs. Bun is covered by another helper.

| | Node as a separate process (today, and Spike 2) | JavaScript engine embedded in the Rust process (libnode, or deno_core with Deno's Node compatibility) |
| --- | --- | --- |
| Loads pi, the driver, the lifecycle plugin, user extensions with jiti | Yes, measured (Spike 1 and 2 load all four; lifecycle on in Spike 2 with `SPIKE_BUILTINS=1`) | libnode: should, since it is Node (assumption; not built). deno_core alone: no, it has no Node APIs; Deno's Node compatibility lives in `deno_runtime`/`ext/node`, which is a large embed, and pi's process-group handling, `child_process` details and jiti are exactly the less-covered parts (assumption, not tested). |
| macOS and Linux | Yes, measured | libnode: assumption, not checked against current docs: Node ships no prebuilt shared library, so we would build Node with `--shared` for each platform and keep it in step with pi's Node version. deno_core: builds on both (assumption). |
| Size | Node binary about 100 to 120 MB (assumption; not measured) plus pi and the bundles | libnode about the same as Node; deno_runtime adds tens of MB to the Rust binary (assumption) |
| Memory | Measured (section 6): about 210 MB PSS for one runtime, about 153 MB PSS each with 10 (Linux) | One engine for all families saves the per-process base (assumption: tens of MB per family). Several isolates in one process would be needed to keep families apart, and pi keeps module-level state, so one isolate for all families would change behaviour. |
| What a crash or a blocked thread takes down | One family. Today each family has its own process, the router restarts it on next use and marks interrupted threads (sourced: `docs/architecture.md`, Runtime lifetime). | The whole host, with every family and the phone connection. A busy-looping extension blocks the engine's thread for every family sharing it. Process-group cleanup of a family's commands also gets harder. |
| Effort | Done | Large and with upstream risk: embedding Node or keeping Deno's Node compatibility working against pi's releases becomes our job. |

Conclusion: keep pi in separate Node processes. The isolation per family is a product feature (crash containment, Stop, process-group cleanup), and the memory that an embedded engine could save is the base cost of one engine per family, which a per-family isolate would mostly pay again. The host language cannot remove pi's own memory; see section 6.

#### 6. Memory and startup

What is measured: the host process alone when idle (store loaded, no thread), and the host plus its pi runtime processes after 1, 5 and 10 threads each streamed a reply and were stopped. In the Node host each thread family gets its own runtime process, plus one workspace runtime per project (it serves model lists, sign-in and MCP calls). The Rust spike starts only family runtimes; a Rust host with the same features would also need the workspace runtime.

##### Linux (the server target)

Measured in the container above (Debian 12, aarch64, Node 26.15.1, OrbStack VM with 10 vCPUs and 15.7 GiB; VM load average 0.2 to 2.1; the Mac's own load average was about 45 to 90 at the time). Memory from `/proc/<pid>/smaps_rollup` at the moment all threads were stopped and idle, 2 runs per cell, alternating Rust and Node; values are the two runs. PSS splits shared pages between processes, so it is the fairer number; RSS counts them in full.

| Threads | Rust host RSS / PSS (MB) | Runtimes under Rust host: count, PSS sum (MB) | Node host RSS / PSS (MB) | Runtimes under Node host: count, PSS sum (MB) |
| --- | --- | --- | --- | --- |
| 0 (idle) | 2 / 1 | - | about 218 / 180 | - |
| 1 | 2 / 1 | 1, 208 to 210 | 218 / 181 | 2, 333 to 343 |
| 5 | 2 / 1 | 5, 808 to 815 | 204 to 217 / 157 to 170 | 6, 949 to 955 |
| 10 | 3 / 2 | 10, 1,524 to 1,531 | 217 to 218 / 166 to 167 | 11, 1,671 to 1,672 |

One pi runtime: about 210 MB PSS alone, about 153 MB PSS each when 10 run (they share Node's code pages), about 202 MB RSS each.

Start, 5 runs alternating (same container, `measure/linux-start.sh 5`):
- Idle host, from spawn to ready: Node host median 693 ms (643 to 717), which includes loading the 2.6 MB host bundle and initializing the store; Rust host median 18 ms (2 to 19).
- From spawn to the first streamed word of one thread: Node host median 1,677 ms (1,574 to 1,766), measured from the host's own clock, so it leaves out the about 0.1 to 0.2 s before the bundle runs; Rust host median 767 ms (721 to 944). Most of the Node host's extra time is not the language: it adds the project first (git scan, workspace runtime start), which the Rust spike skips. Both pay the pi runtime's own start of about 0.7 s.

##### macOS

Measured on Apple M1 Max, 10 cores, 64 GiB, macOS 27.0.1, Node 26.4.0, with `measure/run-all.sh 3` (3 runs per cell, alternating Node and Rust), RSS from `ps`. The load average was 30 to 230 during these runs because other helpers ran at the same time: absolute times are taken under load.

| | Node host | Rust host |
| --- | --- | --- |
| Idle host RSS | 219 MB (209 to 220) | 2 MB (2 to 2) |
| Idle host, spawn to ready (under load) | 1,733 ms (951 to 3,265) | 19 ms (10 to 270) |
| RSS per runtime process | 215 to 217 MB | 220 to 222 MB |
| Total RSS, 1 thread | 642 MB (3 processes) | 225 MB (2 processes) |
| Total RSS, 5 threads | 1,509 MB (7 processes) | 1,108 MB (6 processes) |
| Total RSS, 10 threads | not sampled, see below | 2,204 MB (11 processes) |
| First word, from start (under load) | 1 thread 2.1 to 2.3 s, 5 threads 2.7 s, 10 threads 5.3 to 5.7 s (6 shell runs, `measure/node-shell-mem.sh`) | 1 thread 1.1 to 1.8 s, 5 threads 1.6 to 3.8 s, 10 threads 3.1 to 3.8 s |

The Node host's runs inside `measure.mjs` lost the first message (see "What I could not find out"), so its memory there is after the sessions opened but without a reply; the 10-thread sampling failed. The same build passed 6 of 6 runs started from a shell here (host RSS 219 to 232 MB for 1 to 10 threads) and 12 of 12 runs on Linux.

For reference only (sourced: `ps` on the user's running pi-gui at 13:19, read-only): Electron main 958 MB RSS after long real use, runtime utility processes 206 to 369 MB each. These hold real sessions and history, so they are not comparable with the spikes, but they show that the real host heap grows with state well past the idle 220 MB.

##### How much the host language can influence

- Memory: the host language decides only the host's own heap. On Linux with PSS, a Node host costs about 160 to 180 MB, a Rust host 1 to 2 MB. With the workspace runtime counted for both, that is about 30% of the total at 1 thread (about 525 vs 360 MB), about 15% at 5 threads, and about 9% at 10 threads (about 1,840 vs 1,680 MB). The share falls as threads grow, because each thread's pi runtime costs about 150 to 210 MB whatever the host is written in. The real host heap grows with state (958 MB on the user's Mac after long use); how much of that a Rust host would save was not measured.
- Start: the Node host is ready in about 0.7 s on quiet Linux, the Rust host in milliseconds. A thread's first word waits mostly for its pi runtime to start (about 0.7 s), which both pay.
- Many threads: both hosts handled 10 concurrent runtimes without errors on Linux. The turn gate's default cap of 5 running turns applies in the TypeScript host and would have to be reimplemented in a Rust host.

##### Repeating the measurements

- macOS, all host variants, alternating: `"<scratch>/host/measure/run-all.sh" 3` (rebuilds the Node spike bundle and the Rust spike; needs the built clone in `host/repo`). Node host from a shell: `"<scratch>/host/measure/node-shell-mem.sh" <threads>`.
- Linux: start a `node:26-bookworm` container with the `host` folder mounted read-only at `/scratch`; copy the clone to `/work` without `node_modules`, `target` and `.git`; run `pnpm install --frozen-lockfile --ignore-scripts` (pnpm 10.25.0); install Rust 1.95.0 and build `/scratch/spike-rust-host` into `/opt/spike-rust-host`; then `/scratch/measure/linux-mem.sh rust|node <threads>` and `/scratch/measure/linux-start.sh 5`. The Node bundle `out/spike/host.mjs` and `out/main/runtime.js` are copied from the macOS build (they are plain JavaScript).

#### 7. Ways to build the host, compared

##### How the estimates are made

Unit: elapsed time for AI agent task leads working in this repository, with up to three leads at once (the app's default). Basis given by the study lead from `jk` history, first commit to merge, added lines without backlog, openspec and lock files: PR #56 4,787 lines in 2.2 h, #50 3,871 in 3.6 h, #41 5,612 in 18.5 h, #49 7,735 in 44 h. Writing code takes minutes per thousand lines; the time goes to builds, checks, CI, review rounds and finding behaviour differences. So each estimate counts pull requests of about 3,000 to 6,000 lines, which can run in parallel, and which wait. I use 3 to 18 h per PR for moves and new seams (like #56, #50, #41), and 18 to 44 h for PRs that must reproduce existing behaviour exactly (like #49).

Facts that drive the numbers (sourced, git in the clone): `apps/desktop/electron` got 945 commits and 45,712 added lines (10,760 deleted) in the last 30 days. The desktop has 241 Playwright core specs and 230 unit specs that pin today's host behaviour.

##### Way A: one shared TypeScript host now, Rust later (TASK-563 first)

What it is: move the host owners out of `apps/desktop/electron` into a host package that imports no Electron, give it a small `HostPlatform` (spawn a runtime/hub/bridge, a `SecretBox`, an image-size probe, "which threads are viewed", open a URL, paths), split `main.ts` into "create the host" and "the desktop shell", and add a headless entry that runs the same host under plain Node. The desktop keeps running it inside Electron main, with Electron's spawners and `safeStorage`.

Pull requests:
1. Host package and platform seam: move store and owners, inject the seven Electron uses (section 1), update `check-host-boundary`. Mostly moves. 1 to 2 PRs. Must go first and fast, because it touches the files 945 commits a month touch.
2. Split `main.ts` into host composition and desktop shell. 1 PR, after 1.
3. Node platform: `fork`-based spawners for runtime, MCP hub and phone bridge with the port shim; file `SecretBox`; header-based image size. 1 PR, parallel with 2.
4. Headless entry: start command, data folder, clean environment (blocker 1), pid lock, SIGTERM runs `shutdownRuntimes` and `flushPersistence`, process-group cleanup on Linux (overlaps TASK-401), focused tests for start, send, stream, Stop and restart. 1 PR, after 2 and 3.
5. Phone bridge on Linux: build the addon for Linux, drop the darwin check, identity through `SecretBox`. 1 PR, parallel with 4.
6. (TASK-563.6, not 563.1) Server package with a Node runtime, systemd and launchd units. 1 to 2 PRs, parallel with 4 and 5.

Effort: 6 to 8 PRs, critical path 1 -> 2 -> 4 (3 to 4 PRs in sequence). Elapsed 1.5 to 4 days for TASK-563.1 itself; 2 to 5 days including 5 and 6. The low end assumes the move lands like #56; the high end assumes one #49-like round of behaviour fixes when the desktop runs on the moved host.

What more agents cannot shorten: user decisions (generic names for package, binary and data folder; secret storage policy on a server); a short freeze or coordination window while PR 1 lands, because it conflicts with every open host PR; real use of the desktop on the moved host (about 2 to 3 days of normal use) to catch differences the 241 core specs miss; a Linux machine or VM the user wants the server on, for TASK-563.8. Upkeep afterwards: one host; the boundary guard keeps Electron out of it.

Risks: the big move collides with work in flight; hidden Electron assumptions in code the spike did not run (MCP hub, phone bridge, extension views, notifications); a server without a desktop session hits paths that assume a window (the spike found none on the send/stream/stop path).

How the desktop moves: it already runs this host; nothing to switch. Two hosts side by side: never.

Fit with a later Rust move: good. The host package, `HostPlatform` and the headless test lane become the boundary and the acceptance tests a Rust host would replace, piece by piece or whole.

##### Way B: a new Rust host now, pi kept in Node runtime processes

What it is: write the host in Rust (Spike 2 is its seed), speaking protocol v1 to the unchanged Node runtimes, then move the desktop onto it: Electron main becomes a thin shell that forwards IPC to the Rust host and shows its state.

Pull requests:
1. Contracts in Rust for `session-driver` and `catalogs` types and the 133 protocol methods, and a JSON-clean protocol (section 2, blocker 4). 1 to 2 PRs, first.
2. Core, in sequence: catalog store with the exact file format and codec, runtime router (families, heartbeat, crash handling, process groups), store state, persistence of every file format (`ui-state.json` v19, child store, thread pauses, scheduled tasks, workflows, merge queue) with the same backup and corruption rules, the state projection. About 5 to 7 PRs.
3. Owners, three at a time after the core: conversation, workspace and worktrees, orchestration and supervision, epic workflows, merge queue, scheduled tasks, thread pauses and turn gate, MCP hub, phone API (`remote/phone-*`), lifecycle task-state watchers. About 9 to 12 PRs.
4. Desktop onto the Rust host: Electron main forwards the 3,111 lines of IPC registration to Rust, state pushes come from Rust, the 241 core specs pass. 2 to 3 PRs, last.

Effort: 17 to 24 PRs, about 50,000 to 65,000 lines of Rust. Critical path about 1 + 6 + 4 rounds of owners + 2 = 12 to 13 PRs in sequence, mostly parity work at 18 to 44 h each: 9 to 22 days elapsed. Even at the optimistic 8 h per PR it is 4 to 5 days. The range is driven by how many behaviour differences the core specs find per PR, and by the moving target below.

What more agents cannot shorten: the user's decision on the TypeScript host during the rewrite (freeze it, or port every change twice); at the current rate of 45,712 added lines a month in the TypeScript host, either choice costs real time; real-use soak of the desktop after the switch (longer than in way A, because everything changed; at least a week of normal use); the server (TASK-563) waits until the Rust host has nearly everything, since a server needs orchestration, lifecycle, workflows, scheduled tasks, merge queue and the phone API. Upkeep: two hosts until the switch.

Risks: parity bugs in persistence formats lose or corrupt user data; the rewrite chases a moving target; the server is delayed by the whole rewrite.

What it buys (measured, section 6): about 200 MB less memory (the TypeScript host's own heap) and a start time of milliseconds instead of about 1 s for the host process. pi's runtimes stay as they are, so a server still ships Node. Service install, secrets and the phone bridge are slightly simpler in Rust (one binary, the bridge crate linked directly), but each is a small PR in way A too.

Fit with a later Rust move: it is the Rust move, for the host only. The desktop UI question (criterion #6) stays open.

##### Way C: way A now, then Rust piece by piece behind the host's seams

What it is: do way A. Then move pieces whose own value justifies it into Rust crates loaded by the TypeScript host through napi (the pattern `pi-remote-node` already uses), each one PR or two, with no second host. Candidates: the phone bridge (already Rust), the catalog and persistence stores (strict codecs, atomic writes), the runtime router and process supervision (process groups, heartbeat), the protocol codec. When the TypeScript left in the host is thin, a Rust binary takes over composition, or the move stops there if measurements show no gain.

Effort: way A, plus 1 to 2 PRs per piece, any time, three in parallel. Nothing to soak twice. Upkeep: napi build per platform (already done for the bridge on macOS; Linux build measured in section 4).

Risks: napi boundaries add serialization cost on hot paths (event streams); choose pieces that are not on the per-event path, or move the whole runtime router.

##### Comparison

| | A: shared TS host now | B: Rust host now | C: A, then Rust pieces |
| --- | --- | --- | --- |
| Elapsed effort to a shared headless host | 1.5 to 4 days (2 to 5 with phone bridge and packaging) | 9 to 22 days, then soak | as A |
| Two hosts side by side | never | the whole rewrite plus soak | never |
| Server (TASK-563) can start | after about 1.5 to 4 days | after the rewrite | as A |
| Desktop move | none (already runs it) | switch at the end, big soak | none |
| Fit with later Rust | good: clean boundary and test lane | is the Rust host | best: Rust where it pays, measured each step |
| Service install (systemd, launchd) | Node + bundle + unit files | Rust binary + Node + unit files | as A |
| Secrets without keychain prompt | file `SecretBox` (0600, systemd credentials); desktop keeps `safeStorage` | same design in Rust | as A |
| Phone bridge on Linux | build addon for Linux (works, measured) | link the crate | as A, later linked |
| Memory saved | none | about 200 MB per host | per piece, small |
| Main risk | collision of the big move with work in flight | parity and moving target | napi cost on hot paths |

A "Rust launcher now" (a small Rust binary that supervises the TypeScript host and installs the service) was considered and left out: the server still needs Node for pi, systemd and launchd already supervise, so it adds a process and little value.

#### 8. Recommendation and order of epics

Recommend way C: build the shared TypeScript host now (way A, as TASK-563.1), and move to Rust later piece by piece behind its seams, through epic TASK-442, only where a measurement shows a gain.

Reasons, from evidence: the host already runs without Electron (Spike 1, macOS and Linux), so a shared host is days of moves and seams, not a rewrite. A Rust host saves about 200 MB and about 1 s of host start, which is small next to about 220 MB per pi runtime that both ways keep (section 6), and Node stays on the server either way. The rewrite would chase a host that grew by 45,712 lines in the last month, and would hold the server back for its whole length. The AI-hours framing does not change this: it shrinks both estimates, but way B stays several times longer, keeps two hosts alive, and its user-side costs (freeze decision, soak, delayed server) do not shrink with more agents.

Order: TASK-563 comes before TASK-442. TASK-563.1 becomes way A (split it into the PRs above under TASK-563). TASK-442 then owns the later Rust pieces and uses the shared host's package boundary and headless tests as its acceptance line.

First concrete step: one PR that creates the host package with the `HostPlatform` seam and moves `runtime/` and `application/` behind it (PR 1 of way A), landed in a short coordination window.

#### What I could not find out or did not test

- Not run headless: the MCP hub, the phone bridge process with a live relay and phone, extension views, the store-backed orchestration, scheduled-task and workflow bridges (stubbed in Spike 1), real providers and plan sign-ins (a local scripted model only).
- An unexplained failure in Spike 1: in runs started by the Node measurement script `measure.mjs` on macOS, the thread was created but its first message never reached pi (no model request, nothing in the session file, no error, nothing queued); 24 of 27 such runs without event tracing failed. The same build passed every run started from a shell on macOS (more than 15, with 1, 2, 5 and 10 threads), 12 of 12 on Linux, and 5 of 5 from small Node scripts that spawn it the same way. With event tracing on, the failing setup passed. Memory is not affected (the processes and sessions exist), and the Rust host never showed it (all runs passed). I did not find the cause in the time I had. It may come from my stubs (empty orchestration bridges) or be a real race in the background send of `startThreadFromPhone`. It needs a look in TASK-563.1 before the headless test lane is trusted.
- x86_64 Linux: only aarch64 Linux (OrbStack) was tested.
- Embedded JavaScript engines (libnode, deno_core with Node compatibility): not built; the table in section 5 is assumption and documentation. Bun: covered by another helper.
- macOS RSS counts shared pages; Linux PSS is given above. Memory after long real use (large transcripts, many sessions) was not measured for either host.
- Timings on macOS were taken under load average 30 to 600 from other work on the machine; the Linux VM was quiet but shares the same Mac.
- Effort numbers are estimates from the PR basis above, not measured.


---

# Section: Agent base

## The agent base: pi, opencode, an own Rust core, or Electron + pi as today

Covers criterion #5, the provider part of #3, and #7 for the agent base. Plan terms and plan sign-in are covered in another section; here they are only noted where an option depends on them.

Evidence labels: **[measured]** (with setup), **[sourced]** (file path, or URL and date read), **[assumption]**. All sources were read on 2026-12-31.

### Summary

- **Recommendation for the agent base: keep pi, in Node processes.** This holds both if the app stays on Electron and if a Rust host is built. pi-gui already talks to pi through its own versioned process protocol. A Rust host can speak that protocol over a pipe or socket instead of an Electron channel. The driver (15,484 lines of TypeScript) stays as it is.
- **Do not build on opencode.** It is a good, MIT-licensed agent server. But it changes very fast. Its brand is built into the code. It cannot run pi extensions or read pi sessions. And it would replace one dependency with a bigger one that pi-gui does not control.
- **An own Rust core is possible, but not now.** It means rewriting about 96,000 lines of pi TypeScript. Even with Rust libraries for MCP and for model APIs, that is about 16 to 32 weeks of work. After that, someone must keep up with providers and models forever. pi ships about 2 releases a week. The gain is less memory per runtime process. Agent work waits on the network, so turns would not get faster in any way a user notices.
- **Correction to the task text:** the repository now has 1,272 TypeScript files (146,428 non-test lines), not about 700. `openspec/specs` has 153 capabilities, not 43. **Correction to docs/architecture.md:** it names "private Pi 0.87.1 APIs", but the repository is on pi 1.12.0 (`packages/pi-sdk-driver/package.json`).

### 1. What pi-gui really uses from pi

**[sourced]** `packages/pi-sdk-driver` (56 non-test files, 15,484 lines), `plugins/lifecycle` (7,572 lines), and the installed `@earendil-works/*` 1.12.0 packages in the primary checkout's `node_modules`. pi-gui imports from four pi packages: `pi-coding-agent` (83 import sites), `pi-ai` (55), `chord` (12, for extension views), and `pi-mcp` (2). It uses 49 named exports of `pi-coding-agent`. The main ones are `createAgentSession*`, `AgentSession`, `AgentSessionRuntime`, `SessionManager`, `SettingsManager`, `DefaultResourceLoader`, `DefaultPackageManager`, `ModelRuntime`/`ModelRegistry`, `ExtensionAPI`/`ExtensionFactory`, and `createMcpExtension`/`createCodemodeExtension`/`createToolSearchExtension`.

pi-gui uses almost all of pi, not a thin slice. An own core would have to provide this list:

| Feature | Where it lives in pi 1.12 (non-test lines) | How pi-gui uses it |
|---|---|---|
| Agent loop | `agent/src` 2,812 (`agent-loop.ts` 952, `agent.ts` 629) | Every run. `compat/pi-step-end.ts` wraps `agent.finishTurn` so a pause can stop at a step boundary |
| Session orchestration | `coding-agent/src/core/agent-session.ts` 4,673, `agent-session-runtime.ts` 501 | prompt, steer, followUp, clearQueue, abort, compact, navigateTree, fork, reload, executeBash/abortBash, getSessionStats, subscribe (about 40 members used) |
| Sessions and file format | `session-manager.ts` 2,066. JSONL tree, format version 3, 13 entry types (`message`, `compaction`, `branch_summary`, `custom`, `custom_message`, `label`, `session_info`, `model_change`, `thinking_level_change`, `usage`, `context_edit`, ...). Documented in `docs/session-format.md` | Thread history, branching, fork, labels. pi-gui writes custom entries and model changes and reads branches (`getBranch`, `getTree`, `buildSessionContext`) |
| Compaction | `core/compaction/` 1,676 | Auto and manual compaction, `compaction_end` events |
| Steering and queueing | in `agent-session.ts` | Queued messages, steer vs follow-up, `replaceQueuedMessages`, pause/resume (`compat/pi-agent-queue.ts`) |
| Retries | in `agent-session.ts` | Automatic retry. Turn capture waits for `agent_settled`, so a retry does not close an interval early |
| Built-in tools | `core/tools/` 5,419 (read, write, edit, bash, grep, find, ls) | All coding work. pi-gui renders each tool by name |
| Extensions | `core/extensions/` 5,230. 32 events, about 50 API methods, TypeScript loaded through jiti | Lifecycle (15 tools, 13 event kinds), orchestration and scheduled-task tools, turn capture, transcript identity, desktop extension views, bundled Claude bridge, and the user's own pi packages |
| Packages | `package-manager.ts` 3,031 | Installs and resolves the user's pi packages, and finds a user copy of the Claude bridge |
| Skills, prompt templates, context files | `skills.ts` 511, `prompt-templates.ts` 341, `resource-loader.ts` 1,333, `system-prompt.ts` 249 | Bundled skills (lifecycle, openspec-*), user skills, AGENTS.md |
| MCP client | `pi-mcp` 5,897 plus `extensions/mcp` 4,011 (stdio, streamable HTTP, OAuth) | User `mcp.json` servers, MCP sign-in, bundled servers through the local MCP hub |
| Codemode | `pi-codemode` 4,316 (QuickJS as WASI) plus `extensions/codemode` 1,536 | The codemode tool |
| Tool search | `extensions/tool-search` 137 | Loads deferred tools on demand |
| Model catalogue | `pi-ai` model data, `models-store`, `remote-catalog-provider.ts` 268, `model-registry.ts`, `model-resolver.ts` 650, `model-runtime.ts` 1,121, `provider-composer.ts` 960 | Model pickers, role models, scoped models, custom providers |
| Providers | `pi-ai/src/api` 15,393 (about 20 wire protocols: Anthropic Messages, OpenAI Responses/Completions/Codex, Google, Vertex, Bedrock, Mistral, ...), `providers` 3,598 logic plus 616 data lines (about 45 providers) | All model calls except Claude through the bridge |
| Auth and sign-in | `pi-ai/src/auth` 4,377 (OAuth for OpenAI Codex/ChatGPT, Anthropic, Copilot, Google, xAI, ...), `auth-storage.ts` 513 | API keys from the app's secure storage. Plan sign-in is covered by the plan section |
| Cost and usage | `Usage` on every assistant message, `usage` entries, `usage-totals.ts`, `cache-stats.ts`, `cache-warmer.ts` 356 | `session-usage.ts`, `response-billing.ts`, `billing-stop.ts`, usage warning, plan limit estimate |
| Settings, trust | `settings-manager.ts` 1,485, `trust-manager.ts` 254 | Global and project settings (`compat/pi-project-settings.ts`, `compat/pi-global-settings.ts`) |
| Claude plans | not pi: `pi-claude-bridge` 0.13.4 (MIT, 5,459 lines). Depends on `@anthropic-ai/claude-agent-sdk`, which runs the installed `claude` CLI | Bundled as a built-in pi extension (`bundled-claude-bridge.ts`) |

pi-gui shares pi's default folder `~/.pi/agent` with the pi CLI: settings, `auth.json`, `mcp.json`, installed packages and session files **[sourced]** (`apps/desktop/electron/application/app-store.ts` resolves `agentDir` from pi's global settings path). Under any option that drops pi, this sharing ends.

### 2. Size of pi and what following it costs

**Size [measured]**, from a clone of `github.com/earendil-works/pi` at `58ac65d` (2026-12-31). Non-test `.ts` lines:

| Package | Non-test lines | Test lines | Needed by pi-gui |
|---|---|---|---|
| ai | 36,353 | 55,552 | yes (about 30,000 without model data and image/media parts) |
| agent | 2,812 | 4,347 | yes |
| coding-agent | 98,341 (core 38,092, TUI modes 26,101, examples 15,935, built-in extensions 7,566, utils 4,096) | 89,132 | core, utils, and the mcp/codemode/tool-search extensions (about 48,000) |
| mcp | 5,897 | 4,696 | yes |
| codemode | 4,316 | 2,900 | yes |
| schema | 4,863 | 3,949 | yes |
| chord | 87,378 | 170,699 | only for extension views |
| tui, durable, env, evals, telemetry | 88,987 | | no |

**The part pi-gui depends on is about 96,000 non-test lines of TypeScript, with about 160,000 lines of tests.** Chord is not counted.

**Size of a Rust replacement [assumption]**: 40,000 to 60,000 lines of own Rust, plus the same again in tests. This assumes the provider layer, the MCP client and the JavaScript engine come from libraries (section 4), and that the TUI, examples and pi's package manager are not ported. Rust is usually as long as TypeScript or longer for the same logic, so the saving comes only from reused libraries.

**How fast pi changes [measured]**, from the git tags of the clone:

- 216 tags since 2026-01-01. 48 releases from 2026-07-01 to 2026-12-31, which is about 2 a week. 1.0.0 came on 2026-10-01. 1.12.0 came on 2026-12-25.
- 9,082 non-merge commits since 2026-10-01. 6,874 of them are by the lead author.
- Source churn in `agent`, `ai` and `coding-agent` (non-test, generated files excluded): 0.87.1 -> 1.0.0 changed 365 files (+19,028 / -35,601). 1.0.0 -> 1.12.0 changed 428 files (+23,832 / -21,368). Many minor releases are small: 1.11.0 -> 1.12.0 was 15 files.
- The coding-agent changelog mentions "breaking" 58 times.

**What following pi has cost pi-gui [measured]**, from this repository's git history: 10 pi upgrade commits between 2026-05-07 and 2026-12-27. The first only renamed the package scope. Diff sizes of the other 9 (added plus removed lines, lockfile left out): 12, 32, 87, 196, 200, 271, 440, 805, 1,501 lines (two large ones: the 0.85.1 migration, which included a ModelRuntime rewrite, and 1.0.0). The median is about 200 lines. The private-API seams in `packages/pi-sdk-driver/src/compat` are 8 files and 277 lines. So following pi costs about one upgrade a month, mostly small, with a large one about every three months.

### 3. opencode

**[sourced]** Clone of `github.com/sst/opencode` (redirects to `anomalyco/opencode`) at `7daf7e7` (2026-12-31), version 2.7.0.

- **Licence:** MIT (root `LICENSE`, `packages/desktop/LICENSE`, and all Rust crates).
- **Architecture:** a TypeScript server (`packages/core`, 143,415 lines, plus `packages/server`, 8,959) built on Effect. It runs on Bun or Node, with SQLite through `sqlite.bun.ts` or `sqlite.node.ts`. Clients connect over HTTP + SSE + WebSocket with an OpenAPI description, or embed it in process through `@opencode/sdk`. Its new clients are written in Rust: `packages/cli-rs` (the TUI, about 300,000 lines, preview, "a client of the TypeScript opencode server") and `packages/desktop` ("OpenCode Desktop, rewritten from scratch in Rust on Rune", GPU UI). So opencode itself chose "Rust UI and clients, TypeScript agent server". That is the same split as keeping pi in Node under a Rust host. Another section covers the UI side.
- **Server API:** REST under `/api` (handlers for session, message, provider, model, mcp, skill, permission, worktree, automation, pty, usage, and others), an event feed, pairing and remote access (`server/src/pairing.ts`, `remote-access.ts`). It has a background service and headless mode, which is prior art for TASK-563.
- **Providers:** its own `@opencode/ai` (TypeScript, 45,688 lines), the AI SDK, and models.dev for the catalogue. There are about 40 provider plugins in `core/src/plugin/provider`.
- **Plans:** `chatgpt.ts` signs in with ChatGPT through an OAuth flow with a "token sharing" scope. `claude-agent/` serves Claude through `@anthropic-ai/claude-agent-sdk`, the same method as pi-gui's bridge. Whether the plan terms allow this is for the plan section.
- **Extension model:** in-process TypeScript plugins (`@opencode/plugin`, Promise or Effect API) with transform hooks on agent, command, mcp, model, provider, skill, tool and other domains. Runtime hooks include `session.context`, `session.retry`, `experimental.idle`, `tool execute.before`, permissions and storage. GUI plugins for the Rust desktop are separate "Psychoscript" JavaScript plugins. 4,327 npm packages are tagged `opencode-plugin`, against 16,235 tagged `pi-package` **[measured, npm search API]**.
- **Pace of change [measured]:** 308 release tags in 2026, 117 of them since 2026-07-01. 13,018 commits since 2026-10-01. 2.0.0 (2026-09-11) was a rewrite. The 2.7.0 upgrade notes remove a tool (`webfetch`), drop config flags, and move permissions.

**What pi-gui would lose or have to fork:**

1. **One product identity.** The brand is in the code. The ChatGPT sign-in sends `agent_name_hint: "OpenCode"` (a constant in `chatgpt.ts`). It also sends attribution headers to providers, uses `~/.config/opencode`, a service named `opencode`, and a built-in "opencode" (Zen) provider. Hiding all of this means patching or forking.
2. **pi extensions and pi sessions.** None of the user's pi packages run, and pi JSONL sessions are not readable (section 5).
3. **pi-gui's own hooks.** The pause at a step boundary (the `finishTurn` wrapper), turn capture at `agent_start` / `message_start` / `agent_settled`, transcript identity, and the extension UI dialogs that pi-gui shows as cards would all be redone against a different and newer hook set. Chord extension views have no counterpart.
4. **Process model.** opencode is one server process for many sessions. pi-gui isolates one runtime process per thread family (TASK-147).

### 4. An own agent core in Rust: what can be reused

**[sourced]** crates.io and GitHub APIs, read 2026-12-31:

| Library | Licence | State | Use |
|---|---|---|---|
| `rmcp` (official MCP Rust SDK) | Apache-2.0, older parts MIT (licence change in progress) | 3.17.1, 42.9M recent downloads | MCP client: stdio, streamable HTTP, and OAuth (`auth` feature) |
| `opencode-ai` (opencode's `packages/ai-rs`) | MIT | 0.1.1, first published December 2026, 2,213 downloads, pins Rust 1.99.1 | 38 providers, streaming, tool loops, prompt caching, compaction. New and experimental |
| `rig-core` | MIT | 0.48.0-rc.5, 2.8M recent downloads | More than 20 providers, agent helpers |
| `genai` | MIT OR Apache-2.0 | 0.8.0-alpha.2 | Multi-provider client |
| `async-openai` | MIT | 0.43.0 | OpenAI only |
| OpenAI Codex (`openai/codex`, `codex-rs`) | Apache-2.0 | 1.36M lines of Rust. `core` alone is 171,478 | A complete Rust coding agent (rollout JSONL sessions, compaction, MCP, sandbox, ChatGPT sign-in). Its only wire format is the OpenAI Responses API (`model-provider-info/src/lib.rs`, `enum WireApi { Responses }`), so it is not multi-provider. Useful to read, but hard to take parts from |
| goose (`aaif-goose/goose`) | Apache-2.0 | 1.65.0. `oi-kit-agent` / `oi-kit-providers` 0.1.0-alpha.17 | Reusable agent loop as a state machine, providers, MCP through rmcp. Alpha |
| Zed agent crates | GPL-3.0-or-later | | Not usable in a closed or permissively licensed app |
| `rquickjs`, `boa`, `deno_core` | MIT (all three) **[assumption, not checked today]** | | Engine for codemode (pi uses QuickJS) |

With these libraries, the own code is still the agent session layer: queueing, steering, retries, compaction, the session tree and its file format, tools, skills, settings, the extension/plugin model, the MCP integration and its sign-in, the model catalogue, plan sign-in flows, and usage/cost. None of the crates above provides pi's session semantics or its extension API.

**The Claude bridge** depends on the Claude Agent SDK (TypeScript). The SDK runs the installed `claude` CLI (`bundled-claude-bridge.ts` finds that executable), so a Rust core could drive the CLI directly. This is **[assumption]**: the CLI's stream protocol was not tested here.

### 5. Existing user sessions and installed pi extensions

| Option | User sessions | User's pi extensions |
|---|---|---|
| Electron + pi (today) | Unchanged | Unchanged |
| pi in Node under a Rust host | Unchanged. The same pi JSONL files in `~/.pi/agent/sessions`, still shared with the pi CLI | Unchanged. pi loads them in the runtime process as today |
| opencode | pi JSONL v3 needs a one-way converter into opencode's SQLite schema. Branches, `custom` entries, compaction entries and provider-specific message fields (thinking signatures, response ids) would likely be lost or flattened. Alternative: show old threads read-only | Lost. They would have to be rewritten as opencode plugins. pi-gui's built-ins (lifecycle, bridge, orchestration tools) must be ported |
| Own Rust core | Can keep reading and writing pi JSONL v3: the format is documented and has 13 entry types. But messages carry `pi-ai` types with provider-specific fields. To stay resumable by the pi CLI, the core must follow pi's format changes. Simpler: read pi files, write its own | Lost, unless a Node host implementing pi's extension API (32 events, about 50 methods) is kept. That brings back pi in all but name and never fully matches |

### 6. Performance of the agent base

**[measured]** Apple M1 Max, 10 cores, 64 GB, macOS 27.0.1, Node 26.4.0, `@earendil-works/pi-coding-agent` 1.12.0 installed into the scratch folder with an empty agent folder. The model is pi's built-in "faux" provider registered by an extension, so no network calls and no money. **The machine was very busy: load average 115 to 785 during the runs (other helpers were running).** Times are therefore pessimistic and noisy. Memory figures are more reliable.

| What | Runs | Median | Spread |
|---|---|---|---|
| `import("@earendil-works/pi-coding-agent")` time | 7 | 974 ms | 624 to 1,528 ms |
| RSS after that import (after GC) | 7 | 101 MB | 99 to 103 MB |
| Bare `node -e` process, max RSS | 5 | 45 MB | 44.9 to 45.3 MB |
| `pi --mode rpc --no-session`, spawn to first `get_state` reply | 5 | 2,748 ms | 1,837 to 3,223 ms |
| Same, RSS idle after start | 5 | 126 MB | 124 to 128 MB |
| One Node process, SDK, 10 sessions each running 5 turns (one tool call each): total RSS | 3 | 140 MB | 139 to 142 MB (about 3.9 MB per session) |
| Same with 50 sessions: total RSS | 3 | 212 MB | 211 to 214 MB (about 2.2 MB per session) |
| Same with 50 sessions: wall time for all 250 turns | 3 | 6.2 s | 5.6 to 7.6 s |

Scripts: `spike/rpc-bench.mjs`, `spike/sdk-multi.mjs`, `spike/import-time.mjs`, and `spike/faux-ext.ts` in this section's scratch folder.

**Running pi-gui, read-only `ps` once [measured]:** 19 Node utility processes (pi runtimes plus the MCP hub and the phone bridge). Median RSS 86 MB, range 43 to 254 MB, 2,088 MB in total. macOS memory compression can make RSS look smaller under pressure.

What this means:

- **The fixed cost of pi is about 55 to 80 MB of RAM per process on top of bare Node, plus about 1 to 3 seconds to start.** Each extra session in a process costs only 2 to 4 MB. pi-gui pays the fixed cost once per thread family (one runtime process each). Memory is therefore the real cost of pi: about 2 GB in the session observed. Options that cut it without leaving pi: more sessions per process, or a lazy and shared runtime. This trades away some of the isolation TASK-147 chose.
- **The agent loop is not the bottleneck.** 250 turns over 50 sessions finished in about 6 seconds in one process, on a heavily loaded machine. Real turns wait on the model for seconds. A Rust core would not make turns faster for the user **[assumption, based on this measurement]**.
- **A Rust core would cut memory and start time [assumption, not measured]:** probably 10 to 30 MB per process, with a start time under 100 ms. No Rust agent was built or measured here: the machine load and the Rust toolchain that `opencode-ai` pins made that impractical within this task.

### 7. Options compared

**Effort unit:** weeks of one developer directing AI coding agents at the pace this repository shows. Basis: 28,781 lines of Rust in five crates (`crates/pi-remote-*`, `pi-client-*`) written from 2026-12-14 to 2026-12-31. pi-gui itself is 146,428 non-test lines of TypeScript written since 2026-03-19. These ranges cover only the agent base. The host, the UI and the lifecycle are estimated in other sections.

#### A. Stay on Electron + pi

- **Effort:** none new. Upkeep: about one pi upgrade a month, median about 200 changed lines, a large one about every three months (section 2). About 1 to 3 days a month.
- **Risks:** pi's speed and direction are outside pi-gui's control. Private-API seams (8 files) can break on any release. pi is MIT, so a fork stays possible as a last resort.
- **Gains:** all features, sessions and extensions keep working. pi gets new providers and models at once.
- **One identity:** yes, with work. Today the UI shows "pi" in places ("pi stopped unexpectedly", "The pi runtime keeps crashing", "Pi extension runtime was replaced"), and the product is called pi-gui. pi's add-ons show up as `builtin:mcp` and similar in settings. These are strings and settings names. A harder product choice: keep sharing `~/.pi/agent` with the pi CLI (users see "pi" folders and share config), or use the app's own folder (hides pi, but ends the sharing and needs a one-time import).

#### B. pi in Node processes, driven from a Rust app or host

The boundary already exists. `packages/pi-sdk-driver/src/process/protocol.ts` (version 1) has about 70 methods from host to runtime (session, workspace, supervisor, view), calls from the runtime back to the host, an event stream with acks, ping, config pushes and shutdown. Today it runs over an Electron `utilityProcess` port. Only `spawn-runtime.ts`, `hub-process.ts` and `bridge-process.ts` use `utilityProcess`.

```mermaid
flowchart LR
  UI[UI: Electron or Rust] --> Host[Host: TypeScript or Rust]
  Host -- "protocol v1 over pipe or socket" --> R1[Node runtime: pi-sdk-driver + pi]
  Host -- "protocol v1" --> R2[Node runtime: pi-sdk-driver + pi]
  R1 -- "host calls" --> Host
```

- **Effort (agent-base part only):** 2 to 4 weeks. The runtime entry runs under plain Node with a stdio or Unix-socket transport and the same framing. A Rust client implements protocol v1, with its types generated from or checked against the TypeScript. The app ships a Node runtime, since Electron supplies Node today. The host-side handlers in Rust belong to the host estimate.
- **Upkeep:** the same as A, plus keeping the protocol types in sync between Rust and TypeScript.
- **Risks:** two languages at one boundary. Shipping and signing a Node binary with the app (its size was not measured; Homebrew's `node` links dynamically, so it does not count). pi's per-process memory stays.
- **Gains:** all of A's, plus a host that can run headless (TASK-563). pi's own `--mode rpc` (JSONL over stdio, documented in `docs/rpc.md`) is a fallback, but it exposes less than pi-gui's in-process hooks need. Keep pi-gui's protocol.
- **One identity:** the same as A.

#### C. Build on opencode

- **Effort:** 10 to 20 weeks. Port the lifecycle (7,572 lines) to opencode plugins. Replace the driver (15,484 lines) with an opencode client adapter. Port the orchestration and scheduled-task tools. Rework usage and billing on opencode's model. Write a session converter. Maintain identity patches. Plus permanent fork upkeep.
- **Risks:** very high churn (117 releases and about 13,000 commits a quarter, a rewrite in September 2026, behaviour changes in minor releases). A fork is needed for identity. Effect-based internals are costly to patch. The user's pi extensions are lost, and sessions convert with loss.
- **Gains:** a mature server with a headless mode and remote pairing, many providers, Rust client crates (`opencode-kit`, `session-view`) under MIT. No performance gain in the agent itself: it is TypeScript too.
- **One identity:** only with a fork or deep patches (section 3).

#### D. Own agent core in Rust

- **Effort:** 16 to 32 weeks to match what pi-gui uses (section 1), reusing `rmcp`, a provider crate and a JavaScript engine. Add 6 to 12 weeks for a pi-extension compatibility host, if wanted, and it will never fully match. Plan sign-in flows depend on the plan section's findings.
- **Upkeep:** permanent and large. pi spends about 2 releases a week on providers, models and fixes. The model catalogue needs a source (models.dev, which opencode uses, is one option; its licence was not checked here).
- **Risks:** behaviour drift from what users know. Provider quirks (thinking signatures, caching, Codex responses) found again the hard way. The user's pi extensions are lost. The candidate libraries are young (`opencode-ai` 0.1, goose `oi-kit` alpha, `rig` pre-1.0).
- **Gains:** one language from host to agent. Less memory and faster start per runtime (section 6, assumption). Full control of the harness and of identity.
- **One identity:** yes, fully.

#### Side by side

| | A. Electron + pi | B. pi in Node, Rust host | C. opencode | D. own Rust core |
|---|---|---|---|---|
| Agent-base effort | 0 | 2 to 4 weeks | 10 to 20 weeks + fork | 16 to 32 weeks (+6 to 12 for pi-extension compatibility) |
| Upkeep | about 1 to 3 days a month | as A, plus protocol sync | high (fork on fast upstream) | high (providers, models) |
| Providers | about 45 through pi | same | about 40 | what you build or borrow |
| User sessions | kept | kept | converted with loss | kept if pi format kept |
| User's pi extensions | kept | kept | lost | lost |
| Memory per runtime | about 100 to 130 MB (measured) | same | not measured | 10 to 30 MB (assumption) |
| Turn speed | network-bound | same | same | same |
| One identity | strings and folder | strings and folder | fork | full |
| Licence | MIT | MIT | MIT | MIT/Apache crates; avoid Zed (GPL) |

### 8. What I could not find out or did not test

- No Rust agent was built or measured. The memory and start-time figures for D are assumptions.
- opencode was read, not run. Its memory, start time and API behaviour were not measured.
- The Claude CLI stream protocol, which a Rust core would use instead of the Agent SDK, was not tested.
- The size of a Node binary shipped with a Rust app was not measured.
- The licences of models.dev, `rquickjs`, `boa` and `deno_core` were not checked today.
- The plan terms of each option (ChatGPT token sharing in opencode, pi's OAuth flows, the Claude bridge) are left to the plan section.
- All timings ran at load average 115 to 785 on 10 cores, so absolute times are pessimistic. Only the memory figures and the relative conclusions should be relied on.


---

# Section: goose and rig spike

## Rust agent spike: goose oi-kit, rig, and goose as a separate process

Part of the Rust feasibility study (TASK-442.1). Question: if pi-gui dropped pi (TypeScript) for an agent without JavaScript, how much would we build ourselves? Three options were built as the same small headless coding agent and run against one local fake model server.

- **(a) oi-kit**: goose's library crates `oi-kit-agent`, `oi-kit-providers`, `oi-kit-provider-types`, `oi-kit-context-management`, 0.1.0-alpha.16 from crates.io.
- **(b) rig**: `rig-core`, `rig-agent`, `rig-tools`, `rig-memory`, `rig-rmcp` 0.47.2 from crates.io.
- **(c) goose as a process**: the released lean `goose-acp` 1.64.0 binary, driven over ACP (JSON-RPC on stdio) by a small Python client.

Evidence labels: **[measured]** (I ran it; setup given), **[sourced]** (file path, or URL and date read), **[assumption]**. All URLs were read on 2026-12-31. Goose source: commit `250d77d` (2026-12-24, workspace 1.65.0) in `agent-core/goose`. Crate sources: the spike's own cargo home, `rust-agents/toolchain/cargo/registry/src/*/`.

### Summary

- **All three can run a pi-gui style coding turn.** Every functional scenario passed on both wire formats, Anthropic Messages and OpenAI Responses: oi-kit 18/18, rig 18/18, goose 14/14 [measured]. Thinking blocks and their signatures (Anthropic) or encrypted reasoning (Responses) were sent back on every later request in all three [measured].
- **The gaps are the same ones the agent-core report predicted, and they are large.** None can load the user's TypeScript pi extensions or pi packages. None reads pi's session tree faithfully: goose's built-in pi importer walks the file top to bottom, so an abandoned branch ends up in the context, and it drops branch summaries, extension messages and thinking signatures [measured]. pi-gui's lifecycle (8,058 lines of TypeScript) would be a rewrite in every option.
- **oi-kit is the most complete library for the loop itself**: in-band compaction, steering, cancellation with interrupted-tool results, a tool approval step that can deny with a reason, skills, MCP, and a bundled models.dev catalogue with prices (9,945 models). Sessions, coding tools, plan sign-in and the Claude CLI bridge are in the `goose` crate, not in oi-kit. It is alpha, it was renamed from `gdk` in November 2026, and the published alpha.16 lags the git alpha.17 (alpha.16 has no tool-result hook) [sourced, measured].
- **rig has the richest hooks and ships coding tools and a session store**, but steering is ours to build (a hook-injected message is sent but not kept), a cancelled run keeps nothing of the cut turn, and compaction is helpers we wire ourselves. Its compaction module is a port of pi's own compaction, with pi's MIT notice [measured, sourced].
- **goose as a process needs the least code (about 240 lines)** and has the most features out of the box: SQLite sessions, auto compaction, steer, model switch, cancel in about 30 ms, skills, AGENTS.md, MCP, ChatGPT and Claude plan providers. But from outside we cannot change a tool result or the context before a model call: PostToolUse and UserPromptSubmit hook output is ignored [measured]. Its system prompt says "goose, created by AAIF" [measured]. And the release binary fetches `https://models.dev/api.json` at every start with no off switch [measured, sourced].
- **Memory is where Rust wins, as expected**: one session 25 MB (rig), 58 MB (oi-kit), 83 MB (goose) against 126 MB for an idle pi RPC process. Ten sessions in one process: 28, 61 and 89 MB against 140 MB for pi [measured; conditions differ, see section 4]. Start to ready: 31 to 171 ms against about 2.7 s for pi [measured under load average 90 to 990].
- **Effort to parity with what pi-gui uses from pi** [assumption]: about 35 to 70 agent days on oi-kit, 30 to 65 on rig, 25 to 55 with goose as a process (plus a goose fork). Not shortened by more agents: user decisions, weeks of real-use soak, upstream waits, upkeep (section 7).
- **Recommendation unchanged: keep pi.** Nothing here removes the big items (extensions, session compatibility, the lifecycle port, plan sign-in, provider upkeep). The memory gain is real but can largely be had inside pi-gui by running more sessions per Node process. Section 11 lists the evidence that would change this.

### 1. Setup

- Machine: Apple M1 Max, 10 cores, 64 GB, macOS 27 (as in the agent-core report). It was shared with three other helpers. Load average during the runs: 90 to 990 [measured]. All absolute times are taken under this load.
- Rust: 1.99.0 installed with `RUSTUP_HOME` and `CARGO_HOME` inside `rust-agents/toolchain` (rig 0.45+ needs Rust 1.97.1; oi-kit needs 1.95). Builds used `-j 3`, one at a time.
- Fake model server: `fake/server.mjs` (Node, no dependencies). It speaks Anthropic Messages, OpenAI Responses and Chat Completions, streaming and not. A scripted plan (`fake/plans/*.json`) is picked by a `[[plan:NAME]]` marker in the user message; the step is the number of tool results since that message. Each streamed reply carries thinking with a signature (`sig-<request id>`) or reasoning with `encrypted_content` (`enc-<request id>`), so the next request shows whether it was replayed. Usage numbers include cache read and write.
- Isolation: every scenario ran with its own empty `HOME`, XDG folders, `TMPDIR`, work folder and session file. Only fake keys were set. `HTTP_PROXY`, `HTTPS_PROXY` and `ALL_PROXY` pointed at the fake server, which logs and refuses any proxied outbound request, and `lsof` on our own child process sampled for non-loopback TCP peers. Goose ran with `GOOSE_DISABLE_KEYRING=1` (checked in `crates/goose/src/config/base.rs`: with it, secrets go to a file in the config folder, never the keychain), `GOOSE_TELEMETRY_OFF=1` (`crates/goose/src/posthog.rs`), `GOOSE_PATH_ROOT` inside the run folder, and `GOOSE_MODE=auto`. No real model was called, nothing was signed in, and pi-gui was not touched.
- Result of the network check [measured]: oi-kit and rig made no outbound attempt. goose-acp tried `CONNECT models.dev:443` once per start (refused by the proxy). No run had a non-loopback TCP peer.

Files: `oikit/src/main.rs`, `rigagent/src/main.rs`, `goose-test/acp_harness.py`, `goose-test/lifecycle_mcp.py`, `harness.py`, `measure.py`, `bench_build.sh`, results in `runs/*-results.json`, `runs/measure-*.json`, `runs/build-times.jsonl`.

### 2. Functional results (items 1 to 6)

All on both wires unless stated [measured]. "Ours" means code we wrote in the spike.

| Test | (a) oi-kit | (b) rig | (c) goose process |
|---|---|---|---|
| Streamed tool loop: read, run, edit | Pass. Tools are ours (read_file, bash, edit_file, about 100 lines) | Pass. rig-tools `read`, `shell`, `edit` | Pass. Built-in `shell`, `edit` (no read tool: it reads with `cat`) |
| Thinking/reasoning replayed on the next request | Yes, every request | Yes, every request | Yes, every request |
| Same session, switch wire (Anthropic <-> Responses) | Works; foreign signed thinking is dropped | Works; foreign reasoning is sent as plain assistant text | Not tested (provider is fixed per process) |
| Our own tool | ToolProvider | `Tool` trait | MCP server (88 lines of Python) |
| Block a tool call with a reason | `ToolApproval` Deny; the model sees the reason | `on_dispatch` deny (`ErrorKind::Denied`) | PreToolUse hook script, exit 2; the model sees "denied by policy hook ...: <reason>" |
| Change system prompt before a model call | `prompt_parts` on every call | `on_completion_call` preamble patch | Only between turns: `_goose/unstable/session/system-prompt/set` |
| Change context before a model call | `InferenceRequestPreparer` adds messages | `RequestPatch.history` | **Not possible**: UserPromptSubmit `additionalContext` is ignored |
| Change a tool result | alpha.16: wrap the tool provider (works only for our tools). alpha.17 in git adds `amend_tool_results` [sourced] | `on_outcome` rewrite | **Not possible**: PostToolUse output is ignored |
| Steer into a running turn | `SteerOperation`: seen in the next request of the same turn, kept in history | Hook injection: seen in the same turn, **not kept** in history; host must persist it | `_goose/unstable/session/steer` with the active run id: seen in the same turn |
| Follow-up after the turn | Push a message, run again | New run with history | Second `session/prompt` |
| Switch model within a session | New `InferenceRunner` per turn | Per run, or `on_model_select` | `session/set_config_option` `model` |
| Stop while a tool runs | Turn ends 1.8 s after start (cancel at 1.5 s). Our tool kills its process group. History gets "Tool call was interrupted before completing" | Ends at 1.8 s. rig-tools kills the process group. **The cancelled run keeps nothing**: the next request has no trace of the cut prompt | Stops about 30 ms after `session/cancel`; process group killed; history keeps the cut call with "Tool call was interrupted before completing" (same machine as oi-kit) |
| Lifecycle slice: set_stage refused until gate passes, edit guard, question that waits for the host | Pass (tools + ToolApproval; question is a tool that awaits the host's stdin answer) | Pass (tools + `on_dispatch`) | Pass (MCP tools; edit guard by PreToolUse hook; question by MCP elicitation forwarded to the ACP client as `elicitation/create`) |
| Save, close, resume in a new process | Ours: JSON file of oi-kit messages (about 40 lines); signatures survive | rig-memory `DirStore` (`rig-session/4` JSONL); signatures survive | Built-in SQLite; `session/load` in a new process; signatures survive |
| Continue a made-up pi JSONL session with branches | Ours (about 90 lines): active branch only, branch summary and custom message kept as text, Anthropic signatures kept | Ours (about 90 lines): same, but signatures attached with `with_native` were **not** sent | Built-in `_goose/unstable/session/import`: **abandoned branch included**, branch summary and custom message dropped, signatures dropped |
| Compaction | Built in (`CompactionOperation`, in-band summary) | rig-memory helpers; trigger and wiring ours. `summary_request` + `DynModel::call` blocked the runtime (no request sent); worked around with a plain agent run | Built in, automatic |
| Usage and cost | Per request incl. cache read/write; cost from the bundled catalogue (0.57 USD for the test totals priced as claude-sonnet-4.5) | Per run incl. cache read/write; catalogue pricing exists [sourced], not tested | ACP gives input/output/total tokens and context used/size; no cache or cost fields seen |
| Prompt caching markers (Anthropic) | 3 `cache_control` markers | 0 markers (not enabled by default) | 4 markers |
| MCP stdio server | Built in (ExtensionManager), tool `echo__echo` | rig-rmcp; naming ours | Built in via `mcpServers` in `session/new` |
| Skills | Built in (discovery + `load_skill`) | Not in these crates; ours (list in prompt, read with `read`) | Built in (`load_skill`) |
| AGENTS.md | Ours (10 lines) | Ours (10 lines) | Built in |

What pi loses on import, per option [measured with `fixtures/pi-session.jsonl`, a made-up file]: in (a) and (b), by our converter: the system message (prompt sections, tool loadout), per-message usage and cost, provider/model/stopReason, `model_change`, `custom` and `label` entries, and the abandoned branch (on purpose). In (c), by goose's importer (`crates/goose/src/session/import_formats/pi.rs`): the tree (it reads top to bottom, its comment says so), `branch_summary`, `custom_message`, `model_change`, labels, and thinking signatures (`with_thinking(text, "")`). Usage totals are kept.

### 3. Plan sign-in (item 7, from code only, nothing run)

| | ChatGPT plan | Claude plan |
|---|---|---|
| (a) oi-kit | None in oi-kit crates (only Databricks OAuth). The goose crate has it (below), Apache-2.0, so it could be copied [sourced] | None in oi-kit |
| (b) rig | Built in: `providers/chatgpt/auth` with device code and loopback sign-in at `auth.openai.com`, a `FileTokenStore`, token refresh per request (`client/signed_in.rs`). Also GitHub Copilot [sourced] | None found |
| (c) goose | `providers/chatgpt_codex.rs`: OAuth with the Codex client id against `auth.openai.com`, calls `chatgpt.com/backend-api/codex` [sourced] | `providers/claude_code.rs` runs the installed `claude` CLI with `stream-json` (the same idea as pi-gui's bridge), and `claude_acp.rs` runs `claude-agent-acp` [sourced] |

Whether these uses fit the plan terms is for the plan section. Goose also ships a `pi-acp` provider that drives pi as an ACP agent (`providers/pi_acp.rs`) [sourced].

### 4. Numbers (item 8)

Five runs per option, order rotated each run; ten-process runs only in runs 1 and 2. Load average median about 700 (range 90 to 990). Command: `python3 rust-agents/measure.py 5` [measured]. Raw data: `runs/measure-151048.json`.

| | (a) oi-kit | (b) rig | (c) goose-acp | pi 1.12 (agent-core report) |
|---|---|---|---|---|
| Start to ready, median (min to max) | 31 ms (17 to 129) | 55 ms (29 to 456) | 171 ms (164 to 1,053) to `session/new` answered | 2,748 ms (1,837 to 3,223) spawn to first `get_state` of `pi --mode rpc` |
| RSS, one session after 5 turns | 57.5 MB (47.8 to 65.7) | 24.9 MB (24.9 to 25.0) | 82.6 MB (19.5 to 83.5; the 19.5 looks like memory compression) | 126 MB idle RPC process |
| RSS, 10 sessions x 5 turns (one tool call each) in one process | 61.1 MB (49.7 to 69.7) | 27.7 MB (27.5 to 27.9) | 88.5 MB (79.3 to 88.8) | 140 MB (139 to 142) |
| 10 processes, one session each, total | 508 MB (2 runs) | 249 MB (2 runs) | 821 MB (2 runs) | about 1,260 MB (10 x 126, computed) |
| Binary | 20.8 MB stripped (29.4 MB not stripped) | 19.1 MB stripped (25.5 MB) | goose-acp 15.6 MB; full `goose` CLI 173.7 MB | Node runtime plus `node_modules` (not measured) |
| Clean release build, -j 3 (2 runs, under load) | 379 s, 945 s | 535 s, 805 s | not built (downloaded release) | none |
| Lines of our code | 702 agent + 174 scenario (Rust) | 475 agent + 153 scenario (Rust) | about 240 (ACP client and hook plugin, Python) + 88 (MCP server) | 15,484 driver (exists) |
| Dependency crates (normal) | 345 | 254 | n/a | n/a |

Start to ready means: for oi-kit and rig, process start until the provider client and tools are built and the program prints `ready`; for goose, process start until `initialize` and `session/new` have been answered; for pi, process start until the first RPC reply. Conditions differ: pi used its in-process "faux" provider, while these agents stream over HTTP to the fake server. pi's ten sessions ran in one Node process through the SDK; here ten tokio tasks or ten ACP sessions. Goose's numbers include its whole agent (platform extensions, SQLite store, title generation calls). Under memory pressure macOS compresses memory, so RSS can read low; the medians are consistent across runs except the one goose outlier. oi-kit's baseline is higher than rig's, likely because it loads the bundled 6.6 MB models.dev catalogue [assumption].

Clean release build, `-j 3`, crates already downloaded [measured, under load]: oi-kit 379 s and 945 s (load 1,004 to 62 during the second), plus 321 s for the first build of the day; rig 535 s and 805 s (load 278 to 1,004). Only 2 clean runs each were made (`bench_build.sh 5` was stopped after run 2): each build took 6 to 16 minutes on the shared machine and added three busy cores for the other helpers. The spread is dominated by machine load, so these numbers say only that both clean builds take minutes, with `aws-lc-sys` (TLS) and the async stacks as the long poles [assumption]. Incremental rebuilds of our own crate took 5 s to 3 min [measured].

### 5. Maturity (item 9)

| | oi-kit | rig | goose |
|---|---|---|---|
| Version | 0.1.0-alpha.16 on crates.io (2026-11-25); alpha.17 only in git (changelog 2026-12-09) [sourced: crates.io API, `crates/oi-kit-agent/CHANGELOG.md`] | rig-core 0.47.2 (2026-12-02), 0.48.0-rc.5 (2026-12-30) [crates.io API] | 1.64.0 (2026-12-17); git at 1.65.0 [GitHub releases API] |
| Release rate, last 3 months | 7 alphas (alpha.11 to alpha.17) | 4 minor releases (0.44 to 0.47) plus 5 release candidates | 18 releases (1.53.0 to 1.64.0) |
| Breaking changes, last 3 months | Crate family renamed from `gdk` to `oi-kit` (Nov 2026); hook APIs removed from the library (alpha.14); `amend_tool_results` added (alpha.17). Every alpha may break | Each 0.x minor may break; the classic agent moved to `rig-agent`; Rust 1.97.1 required from 0.45 | ACP methods are under `_goose/unstable/`; changes there are allowed by name |
| Licence | Apache-2.0 | MIT | Apache-2.0 |
| Published | Yes on crates.io, but it lags git; a git dependency is needed for the newest API | Yes on crates.io | Binaries on GitHub; the `goose` crate on crates.io is an unrelated load tester |
| Downloads (crates.io, recent) | about 6,800 | rig-core about 2.8 M | n/a |

### 6. Per option: what pi-gui uses from pi, and what each gives

Scale: **provided** (works as is or with configuration), **small** (hours to about 2 agent days), **large** (more than 2 agent days), **not possible** (without a JavaScript engine or a fork). Rows follow section 1 of the agent-core report.

| What pi-gui uses | (a) oi-kit | (b) rig | (c) goose process |
|---|---|---|---|
| Agent loop, streaming, tool loop | provided [m] | provided [m] | provided [m] |
| Session layer: prompt, steer, follow-up, abort, model switch | small: steer and abort provided [m]; our agent wrapper about 150 lines | small: abort by dropping the stream [m]; steer and partial-turn keeping are ours | provided over ACP [m] |
| Session tree: branches, fork, navigate, labels | large (no store at all) | small to large: rig-memory has fork up to a turn and rewrite [s]; no labels or tree navigation | large: linear SQLite sessions with fork [s]; no tree |
| Read and continue pi JSONL sessions | large: our converter loses entries (section 2) | large: same, and signatures not sent | large: built-in importer is linear and lossy [m] |
| Compaction | provided [m] | small: helpers ported from pi; trigger ours; one hang to understand [m] | provided [m] |
| Retries | provided (`ProviderRetry`) [s] | provided (`error/retry.rs`) [s] | provided (`ops_retry.rs`) [s] |
| Built-in tools (read, write, edit, bash, grep, find, ls) | small: ours (3 written) | provided: rig-tools read, write, edit, search, list, shell, delete [m for 3] | partly: shell, edit, write, tree [m]; read and grep go through shell |
| pi-gui's lifecycle and other own extensions (block, prompt, context, result, cards, gates) | large: every hook exists [m]; the 8,058-line plugin must be rewritten in Rust | large: same, hooks exist [m] | large, partly **not possible**: block and own tools work [m]; per-call context and result changes need a goose fork |
| The user's TypeScript pi extensions and pi packages | not possible | not possible | not possible |
| Skills, prompt templates, AGENTS.md | provided skills [m]; AGENTS.md and templates small | small: all ours | provided [m] |
| MCP client: stdio, streamable HTTP, OAuth | stdio provided [m]; HTTP provided [s]; OAuth not checked | stdio provided [m]; HTTP and OAuth through rmcp features [s] | stdio provided [m]; others in goose [s] |
| Codemode | large | large | provided by goose's code_execution extension [s, not tested] |
| Tool search | small | small (`retrieved_tools`) [s] | provided (extension manager search) [m: listed] |
| Model catalogue | provided: bundled models.dev, 9,945 models with prices [m] | provided: bundled catalogue [s]; unknown models need `max_tokens` set [m] | provided, but fetched online at every start with no opt-out in the release [m] |
| Providers (pi: about 45, 20 wire formats) | about 9 native plus about 55 declarative OpenAI-compatible [s]; Bedrock, Vertex, Codex are in the goose crate, not oi-kit | about 40 [s] | about 50 provider files [s] |
| Plan sign-in | large (copy from the goose crate) | ChatGPT and Copilot provided [s]; Claude large | ChatGPT, Claude CLI, Copilot, Gemini provided [s] |
| Usage, cost, cache stats | provided per request [m]; totals ours | provided per run [m]; caching markers not on by default | tokens only over ACP [m] |
| Settings and trust | small to large: ours | small to large: ours | goose's own config; trust model is goose's |
| Claude plan through the bridge | large: port goose's `claude_code.rs` | large | provided [s, not tested] |
| pi-gui's own hooks: pause at a step boundary, turn capture, transcript identity, cards | small: the loop is a list of steps; the host drives `step`/`apply` [s] | small: `AgentRun` is a steppable, serializable state machine [s] | partly not possible: no step-boundary pause over ACP; cards via elicitation and permission requests [m] |
| Chord extension views | not possible | not possible | not possible |
| One product identity | full | full | needs `system-prompt/set` mode `set` [s] and a rebuild without the models.dev fetch; goose folders and names stay |

[m] measured, [s] sourced.

### 7. What would remain to reach parity, and effort

Effort is elapsed time for AI agents working in this repository's way (agent days, not the agent-core report's developer weeks, so the two are not directly comparable) (see the lifecycle report: the merge queue, 2,264 lines, landed in one day; 28,781 lines of Rust in five crates in 17 days). All effort figures are [assumption].

**Common to every option** (none of them avoids these):
- Port the lifecycle plugin (8,058 lines TypeScript, 16,189 test lines) and pi-gui's other built-in extensions (orchestration and scheduled-task tools, turn capture, transcript identity, bundled Claude bridge) to the new hook model: 10 to 20 agent days.
- Replace the driver's use of pi (15,484 lines) with the new core: 5 to 10 agent days.
- Session compatibility with existing pi threads: read pi's tree faithfully (13 entry types, branches, compaction entries) or show old threads read-only: 3 to 8 agent days.
- Drop the user's pi extensions and packages, or keep a Node side process that hosts pi's extension API, which brings pi back in all but name.

**(a) oi-kit, additionally:** session store and tree, coding tools (7), settings, AGENTS.md and templates, codemode, MCP OAuth check, plan sign-in and Claude bridge copied from the goose crate, provider gaps (Bedrock, Vertex, Codex): 15 to 30 agent days. Total about 35 to 70 agent days.

**(b) rig, additionally:** steering and partial-turn keeping, session tree on top of rig-memory, skills, AGENTS.md, compaction wiring and the hang, Claude plan, codemode, settings: 12 to 25 agent days. Total about 30 to 65 agent days.

**(c) goose process, additionally:** a Rust or TypeScript ACP client (we wrote about 240 lines of Python for the tests); a goose fork or upstream changes for tool-result and per-call context hooks and a step-boundary pause; rebuild goose-acp without the models.dev fetch and with pi-gui's identity; a lifecycle MCP server instead of a pi extension: 8 to 15 agent days plus fork upkeep. Total about 25 to 55 agent days. Note: this replaces one fast-moving dependency (pi) with another (goose: 18 releases in 3 months).

**What more agents cannot shorten:** user decisions (drop pi extensions? read-only old threads? accept goose's identity?); a real-use soak of several weeks to find provider quirks again (thinking signatures across providers, caching, retries); upstream waits (oi-kit alpha.17 is not on crates.io; goose hook changes would need PR review); permanent upkeep against alpha/0.x churn and provider changes.

### 8. Notable findings

- **Both rig and goose use pi as a reference.** rig-memory's `compaction/pi.rs` is a port of pi's compaction, with pi's MIT notice (`rig-memory-0.47.2/src/compaction/pi.rs`). Goose has a pi session importer and a `pi-acp` provider [sourced].
- **oi-kit's published crate lags its source.** Code written against the git README (`amend_tool_results`) did not compile against crates.io alpha.16 [measured].
- **Paths with spaces broke goose plugin hooks silently** until the hook command was quoted: `${PLUGIN_ROOT}` is substituted without quoting and a failed observe-only hook is ignored [measured]. pi-gui's app data folder ("Application Support") has a space.
- **rig needs `max_tokens` for Anthropic** when the model is not in its catalogue: the first run failed with "`max_tokens` must be set for Anthropic" [measured].
- **Cross-wire switching behaves differently:** oi-kit drops foreign signed thinking; rig re-sends foreign reasoning as plain assistant text [measured].
- **Cancellation semantics differ:** oi-kit and goose keep the turn and answer the cut call with "Tool call was interrupted before completing"; rig keeps nothing of the cancelled run, so the host must rebuild it from the streamed items [measured].

### 9. What I did not test

- Real providers, real sign-in, real money: none, by rule.
- Thinking with a real provider's signature verification (the fake only checks that the signature is sent back).
- goose's full CLI (`goose` 173.7 MB) and goose's HTTP server; only the lean ACP binary. goose built from source (time and size).
- oi-kit at git alpha.17; only crates.io alpha.16.
- MCP over streamable HTTP and MCP OAuth in any option.
- Retries, rate-limit handling, very long sessions, images.
- rig's own coding agent (`rig-harness`, a Bevy app with plugins and skills); only the library crates.
- Windows and Linux.
- The root cause of the rig `summary_request` + `DynModel::call` hang.
- Peak memory for goose (only settled RSS); CPU use.

### 10. How to repeat

```sh
cd "rust-agents"
source env.sh                       # isolated toolchain and cargo home
(cd oikit && cargo build --release -j 3); (cd rigagent && cargo build --release -j 3)
python3 harness.py oikit            # functional, results in runs/oikit-results.json
python3 harness.py rig
python3 goose-test/acp_harness.py   # needs goosebin/acp/goose-acp (v1.64.0 release asset)
python3 measure.py 5                # start time and memory, runs/measure-*.json
./bench_build.sh 5                  # clean builds, runs/build-times.jsonl
```

### 11. Does this change the recommendation to keep pi?

No. The spike confirms that a Rust agent can do a pi-gui style turn with much less memory and a much faster start. But the work that decides the question is unchanged: the user's TypeScript extensions cannot run, pi session trees do not convert cleanly, the lifecycle must be rewritten, and every option brings its own fast-moving upstream. The memory gain (about 100 MB per runtime process against pi's measured 126 MB) can be had largely inside pi-gui by running more sessions per Node process (pi: 140 MB for 10 sessions).

Evidence that would change it:
1. Data that few users run their own pi extensions or packages, so losing them is acceptable.
2. pi-gui memory becoming a user-visible problem that multiple sessions per Node process cannot fix.
3. oi-kit or rig holding a stable API for three or more months (oi-kit published at the git version, rig at 1.0).
4. A goose release that lets an ACP client change tool results and the context before a model call, and turn off the models.dev fetch, if option (c) is to be revisited.
5. A faithful pi session reader in Rust (tree, compaction entries, signatures) proven on real pi-gui threads.


---

# Section: Bun spike

## Bun instead of Node for the pi runtime processes

### Summary

- **Verdict: works, with limits [measured].** A whole pi-gui turn with 4 tool calls (bash, write, a TypeScript user extension, an extension with its own npm dependencies) passed with the runtime under Node 26, under `bun run` (Bun 1.5.0), and as one compiled Bun executable, on macOS arm64 and Linux arm64. The lifecycle loaded both built in and as TypeScript through pi's jiti loader.
- **Limits.** The host channel must be JSON plus a small codec: Electron's structured clone is not available between Node and Bun, and plain JSON breaks protocol v1 (`undefined` becomes `null`). A Rust host needs the same codec. A compiled executable needed about 5 fixes, all tied to pi's private Bun build layout: static imports for 2 computed imports in pi-sdk-driver, OAuth flow registration, the QuickJS wasm path and codemode worker, pi's `package.json` next to the executable, and the Claude bridge shipped as files. `node-pty` does not work under Bun, but the runtime does not use it.
- **Numbers [measured, under heavy load].** Footprint per runtime after one turn: Node 182 MB, Bun 107 MB, executable 89 MB. Five processes: 905 / 498 / 417 MB. Start to ready: 1.2 s / 0.96 s / 0.33 s (0.2 s with `--bytecode`). Executable 156 MB (49 MB xz), against Node's 148 MB binary.
- **No separate Node needed:** Bun, or the executable with `BUN_BE_BUN=1`, ran openspec and Chrome DevTools MCP. The Claude bridge runs a native `claude` executable.
- **Main risk:** pi tests only Node, and its Bun executable only by a smoke test. Every pi release (about 2 a week) and Bun release needs our own Bun test run.
- **Effort [assumption]:** about 1.5 to 2.5 weeks of agent time, plus a 2 to 4 week real-use soak and ongoing upkeep.

Evidence labels: **[measured]** (with setup), **[sourced]** (file path, or URL and date read), **[assumption]**. All sources read on 2026-12-31.

### Setup

- Bun 1.5.0 (`1.5.0+9749a871a`), the latest release, published 2026-12-18 **[sourced]** (https://github.com/oven-sh/bun/releases/tag/bun-v1.5.0, read 2026-12-31). File `bun-darwin-aarch64.zip`, SHA-256 `f194c2c97c18cf3b1e55b5be86bcc6f31d8fb614e196da266986df44027e6e67`, matched the release's `SHASUMS256.txt` **[measured]**. The PGP signature (`SHASUMS256.txt.asc`) was not checked.
- Kept in `bun/bin/bun` in the scratch folder. Cache, install and temp folders point there too (`bun/env.sh`). No system-wide install.
- Node 26.4.0 (Homebrew) for comparison.
- pi-gui code: an APFS copy of the host helper's checkout (`bun/repo`, commit `ac903c3f7`, already built, `node_modules` hoisted). pi 1.12.0.
- Machine: Apple M1 Max, 10 cores, 64 GB, macOS. Very heavy load from other work (load average about 290 to 560 at the start).

### Functional results (macOS arm64 unless noted)

#### 1. pi itself under Bun

**[measured]** `import("@earendil-works/pi-coding-agent")` and pi's SDK work under `bun`. Five SDK sessions with pi's faux model each ran 5 turns with one `ls` tool call per turn: 21 messages per session, same as Node (`repo/spike-bun/sdk-multi.mjs`).

pi's own Bun code paths **[sourced]** (`node_modules/@earendil-works/pi-coding-agent/dist/config.js`, `core/extensions/loader.js`, `utils/image-resize.js`, `core/bug-report.js`, and the pi source at `agent-core/pi`, commit `58ac65d`):

- `isBunBinary` is true only inside a compiled Bun executable (`import.meta.url` contains `$bunfs` or `~BUN`). `isBunRuntime` is true for any Bun.
- In a Bun executable: pi looks for `package.json`, themes, assets, `export-html`, docs and examples **next to the executable** (`getPackageDir()` returns `dirname(process.execPath)`). The extension loader switches to `jiti/static` with pi's embedded "virtual modules" (`typebox`, `@earendil-works/pi-*`, and the old `@mariozechner/*` names) and `tryNative: false`. The codemode worker is asked for by the path `./src/extensions/codemode/worker.ts`. pi's install-change detection and self-update are off.
- Under any Bun: image resizing first tries a worker by a string path. Bug reports say `bun/<version>`. The install method is reported as `bun`.
- pi's own Bun entry (`packages/coding-agent/src/bun/`) also registers the OAuth flows statically (`registerBunOAuthFlows`), sets the embedded QuickJS wasm path, and restores an empty `process.env` from `/proc/self/environ` (a workaround for https://github.com/oven-sh/bun/issues/27802, Linux sandboxes).
- pi ships its own CLI as a Bun executable for 6 platforms, built with **Bun 1.4.4** (pinned in `.github/workflows/build-binaries.yml`). Release CI smoke-tests that executable only with `--help`, `--version` and one codemode script. pi's test suite runs on Node (vitest). Nothing in pi tests the SDK under `bun run`, or a third-party program that embeds pi in its own Bun executable.

#### 2. Driver, runtime entry and the channel to the host

Test: `host-bun/host.ts`. It is the host helper's Node host (the real `DesktopAppStore` with an `electron` stub) changed to start the real runtime bundle (`apps/desktop/out/main/runtime.js`) under Node, Bun or a compiled executable over Node's IPC channel. One thread runs one whole turn against a local scripted OpenAI-compatible server: the model asks for 4 tools at once (`bash`, `write`, a TypeScript user extension tool, an extension tool with npm dependencies), then streams a text answer. Checks: the tool results the model gets back, the files on disk, `runCompleted`, and the offered tool list (which includes the lifecycle tools).

| Runtime | Channel | Result |
|---|---|---|
| Node 26 | Node IPC, `advanced` (structured clone, like Electron) | pass **[measured]** |
| Node 26 | Node IPC, `json` | **fail [measured]**: the run never completes. Main rejects catalog writes ("Invalid catalog file contents"), because JSON turns `undefined` arguments into `null` |
| Bun 1.5.0 | Node IPC, `advanced` | **fail [measured]**: no `ready` message ever arrives. A Node parent and a Bun child can only use `json` |
| Node 26 | Node IPC, `json` + a 40-line codec (`host-bun/wire-codec.cjs`) | pass **[measured]** |
| Bun 1.5.0 (`bun runtime.js`) | Node IPC, `json` + codec | pass **[measured]** |
| Bun executable | Node IPC, `json` + codec | pass **[measured]**, after the fixes in section 3 |

The codec keeps what structured clone keeps and JSON loses: `undefined`, `Date`, `Map`, `Set`, `BigInt`, byte arrays and `Error`. It runs on both ends. The runtime end is installed by a wrapper entry (`host-bun/runtime-wrapper.cjs`) that wraps `process.send` and `process.on("message")`, so the repository was not changed. **A Rust host needs the same thing anyway**: protocol v1 relies on structured clone today, and a Rust host speaks JSON (or similar) over a pipe or socket. So this cost is shared with the Rust-host plan, not extra for Bun.

#### 3. Extensions: lifecycle, a TypeScript user extension, an extension with npm dependencies

Fixtures (`fixtures/extensions/`): `spike-echo.ts` (TypeScript, an `enum`, a type-only import, `typebox`), `spike-values.ts` (imports runtime values from `@earendil-works/pi-ai`, `@earendil-works/pi-coding-agent` and the old `@sinclair/typebox` name), and `dep-ext/` with its own `node_modules` (`nanoid` 5, ESM only, and `ms` 2, CommonJS, installed by npm). The lifecycle plugin was loaded twice: as pi-gui's built-in (compiled into the runtime bundle), and as plain TypeScript files through pi's jiti loader (`plugins/lifecycle/extensions/lifecycle.ts` and `usage-warning.ts`).

| | Node | `bun run` | Bun executable |
|---|---|---|---|
| Lifecycle built-in, 9 tools offered to the model | pass | pass | pass **[measured]** |
| Lifecycle as TypeScript through jiti (9 tools, 12 event handlers) | pass | pass | pass **[measured]** |
| TypeScript user extension, tool runs | pass | pass | pass **[measured]** |
| Extension importing pi values | pass | pass | pass, but pi's `VERSION` reads `0.0.0` **[measured]** |
| Extension with its own npm dependencies (ESM and CJS), tool runs | pass | pass | pass **[measured]** |

All extensions lived outside the executable, and the executable ran from a folder with no `node_modules` above it.

**What a naive `bun build --compile` of the runtime gets wrong [measured]**, and the fixes used:

1. **pi-sdk-driver loads pi's private files by a computed path** next to pi's package entry: `pi-auth-storage.ts` (auth.json store), `bundled-mcp.ts` (MCP runtime, open-browser) and `mcp-cli.ts` (spawns pi's `bundle/cli.js`). In an executable these resolve against the virtual file system and fail ("Cannot find package '@earendil-works/pi-coding-agent' imported from /$bunfs/root/pi-gui-runtime"), and adding a workspace fails. The first test passed only because the process ran inside the repository, so Bun quietly loaded pi from the repository's `node_modules`. Fix used: a bundler plugin (`repo/cexe/build-exe.ts`) that turns the first two into static imports. `mcp-cli.ts` is not fixed: it would need pi's CLI shipped as a file and the executable run as Bun (`BUN_BE_BUN=1`), or a change to call pi in process.
2. **Codemode** fails: "Cannot find module 'quickjs-wasi/quickjs.wasm'". **OAuth sign-in flows** fail to load: "Cannot find module '/$bunfs/root/anthropic.ts'" (pi-ai imports them by a variable specifier). Fix used: an entry (`repo/cexe/bun-setup.mjs`) that does what pi's own Bun entry does: `registerBunOAuthFlows()` from `@earendil-works/pi-ai/bun-oauth` (public export), the wasm file embedded with `with { type: "file" }`, `setEmbeddedQuickJSWasmPath()` (not public: a deep import of `dist/config.js`), and the codemode worker passed as an extra entry point at the path pi asks for (`src/extensions/codemode/worker.ts`). After that, codemode ran a script (`return 6*7` -> 42) and three OAuth flow modules loaded (no sign-in was started).
3. **pi's package folder is the executable's folder.** `VERSION` is `0.0.0` unless pi's `package.json` is placed next to the executable. `VERSION` goes into pi's user agent string. Themes, export HTML and docs are also looked up there.

#### 4. Native modules and Node built-ins

Found from the code **[sourced]**: `node:` imports in pi's packages, pi-sdk-driver, session-driver, the runtime bundle and pi-claude-bridge, plus every `.node` file under `node_modules`. The runtime processes load **no native addon of their own**. pi-tui's `darwin-platform.node` (clipboard, modifier keys) is used by pi's terminal UI only. `node-pty` is used by Electron main (`apps/desktop/electron/platform/terminal-service.ts`), not by the runtime. WebAssembly: QuickJS (codemode) and photon (image resize). `koffi` is listed in `pnpm-workspace.yaml` but not installed.

Test: `repo/spike-bun/features.mjs` (and a compiled copy built with the fixes above). **[measured]**

| What | Node 26 | `bun run` | Bun executable |
|---|---|---|---|
| codemode tool (QuickJS wasm in a worker thread), `return 6*7` | pass | pass | pass with the setup entry, fail without |
| `read` tool on a PNG (photon wasm, image resize) | pass | pass | pass |
| OAuth flow modules (load only, no sign-in) | pass | pass | pass with `registerBunOAuthFlows()`, fail without |
| `node:sqlite` (used by undici's cache store in pi's CLI bundle) | pass | pass | pass |
| `node:worker_threads`, `node:zlib`, `node:crypto`, `node:vm`, `node:readline`, `node:tls`, `node:dns`, `node:diagnostics_channel`, `node:async_hooks` (AsyncLocalStorage) | pass | pass | pass |
| `node:child_process` spawn, detached, kill of the process group | pass | pass | pass |
| `node:net` Unix socket, `node:http` server, `fetch`, `undici` | pass | pass | pass |
| `fs.watch`, signal handlers | pass | pass | pass |
| pi-tui `darwin-platform.node` (N-API): load and list functions | pass | pass | pass |
| `node-pty`: spawn `sh -c "echo pty-ok; exit 3"` | pass | **fail**: no output, exits by SIGHUP, and leaves its `spawn-helper` process running (3 found after the tests, stopped by process id) | **fail** (same) |

`node-pty` does not matter for the runtime. It matters only if the terminal moved into a Bun process, which no plan proposes (a Rust host would use a Rust PTY library). Its `spawn-helper` had lost its execute bit in this checkout (`-rw-r--r--`); that was fixed in the copy before testing and is not a Bun issue.

#### 5. Other programs that need Node today

**[measured]** start-up only, each with an empty home folder. Nothing signed in.

| Program | How pi-gui runs it today **[sourced]** | Under Bun 1.5.0 |
|---|---|---|
| Chrome DevTools MCP 1.15.0 | Electron binary with `ELECTRON_RUN_AS_NODE=1` (`apps/desktop/electron/mcp/bundled-mcp-servers.ts`) | MCP `initialize` + `tools/list` over stdio: 33 tools, same as Node. Launching Chrome and driving a page was not tested |
| openspec CLI 2.3.0 | Electron binary with `ELECTRON_RUN_AS_NODE=1` (`apps/desktop/electron/bundled-tools.ts`) | `--version`, `list --specs`, and `validate --specs --json` on this repository (153 of 153 specs pass), same as Node |
| Claude bridge (pi-claude-bridge 0.13.4) | A pi extension loaded by path from `node_modules/pi-claude-bridge/src/index.ts` (`packages/pi-sdk-driver/src/bundled-claude-bridge.ts`). It runs the native `claude` executable from `@anthropic-ai/claude-agent-sdk-darwin-arm64` (324 MB, not Node) | Loads and registers the `claude-bridge` provider and 8 event handlers under Node, `bun run`, and inside a Bun executable when given its path on disk. In the runtime executable, `bundledClaudeBridge()` fails ("Cannot find module 'pi-claude-bridge/package.json'"), because it resolves the package through `import.meta.resolve`. Fix: ship the bridge folder as a resource and pass its path. A real Claude turn was not tested (needs sign-in) |
| backlog.md 1.57.4 | Its own native executable | Not Node, not affected |
| `pi mcp` CLI (`packages/pi-sdk-driver/src/mcp-cli.ts`) | Spawns `process.execPath` on pi's `bundle/cli.js` | Under `bun run`, `process.execPath` is Bun, which can run that file **[assumption, not run]**. In an executable, `process.execPath` is the runtime executable itself, so this breaks unless pi's CLI ships as a file and the call sets `BUN_BE_BUN=1` **[assumption, not run]** |

So with Bun, **no separate Node is needed** for these programs: Bun runs both Node scripts (Chrome DevTools MCP, openspec), and the bridge runs a native `claude`. The host would ship one `bun` binary (139 MB, 68 MB zipped) to run them, or keep Electron's `ELECTRON_RUN_AS_NODE` while Electron stays.

#### 6. Linux arm64

**[measured]** In a `node:26-bookworm` container (Debian 12, glibc, Node 26.15.1) on OrbStack, Linux 7.0 aarch64. OrbStack was stopped. I started it for this test and stopped it after, when no container was running (log: `bun/orb.log`). Bun `bun-linux-aarch64.zip` 1.5.0, SHA-256 matched `SHASUMS256.txt`. The Linux executable was built inside the container (`linux-test.sh`, `linux-features.sh`).

- The whole-turn test passed for Node, `bun run` and the Bun executable (161 MB), with the same checks as on macOS.
- `features.mjs`: codemode, image resize, OAuth flow loading and all Node built-ins passed on all three. The two `.node` tests failed on all three, Node included, because the copy has only macOS builds of those addons. They say nothing about Bun.
- Not tested: Linux x64, musl (Alpine), Windows, and a desktop Linux session.

#### 7. Crash isolation

**[measured]** Two threads, each in its own Bun runtime process. One process was killed with SIGKILL 300 ms after it was ready. The host saw `exit code=null signal=SIGKILL`, that thread's start failed, and the other thread finished its turn normally. This is the same process isolation as with Node: it comes from separate OS processes, not from the engine.

One difference showed up at shutdown on Linux: a Bun runtime closed its IPC channel before the host saw it exit, and a host `ping` then threw `ERR_IPC_CHANNEL_CLOSED`, which crashed the spike host. A guard on `send` fixed it. Electron's `postMessage` does not throw, so the real host code has no such guard today. A Rust host would handle a closed pipe anyway.

### Numbers: Node, Bun, Bun executable

**[measured]** Taken under heavy load: 1-minute load average median 122, range 56 to 248, on 10 cores, while other helpers ran. Absolute times are pessimistic and noisy. Memory is more stable. 6 trials, the order of the three runtimes rotated every trial (node-bun-exe, bun-exe-node, exe-node-bun). 54 runs, none failed or empty. Raw data: `measure/results-20261231-135420.jsonl`.

Setup: the runtime process is pi-gui's real runtime bundle with the JSON codec wrapper. "Node" is the official Node 26.15.1 binary (not Homebrew). "Bun" is `bun runtime-wrapper.cjs` (Bun 1.5.0). "Exe" is the compiled `pi-gui-runtime` with the fixes from section 3. RSS from `ps`. `phys_footprint` from macOS `footprint`: the dirty memory the process really costs, including compressed pages. It is the better number on macOS.

Median (min to max):

| | Node 26.15.1 | `bun run` | Bun executable |
|---|---|---|---|
| Start to `ready`, one process alone (ms) | 1,224 (743 to 3,009) | 960 (706 to 3,363) | **327** (260 to 581) |
| Idle after `ready`: RSS / footprint (MB) | 210 / 167 | 139 / 64 | 122 / 69 |
| One thread after one turn with 4 tool calls: RSS / footprint (MB) | 227 / 182 | 177 / 107 | **148 / 89** |
| Start to `ready` inside the host, one thread (ms) | 761 (674 to 826) | 816 (676 to 1,394) | 279 (264 to 842) |
| Five threads, five runtime processes, same session content, sum: RSS / footprint (MB) | 1,133 / 905 | 884 / 498 | **720 / 417** |
| Start to `ready` when five start at once (ms, n=30) | 1,453 (1,211 to 3,412) | 1,518 (1,117 to 2,894) | 432 (279 to 1,868) |

Per runtime process after a turn, Bun saves about 75 MB of footprint (41 %) and the executable about 93 MB (51 %). Over five processes: 905 -> 498 -> 417 MB.

"Same session loaded" here means each of the five processes ran the same scripted turn in its own new thread, so each holds one session with the same content. It is not one session file opened five times.

These Node numbers are higher than the earlier section's 101 MB, because that figure was pi's import alone. This runtime also loads pi-gui's driver, chord, the lifecycle and the built-in extensions. The live pi-gui showed a median of 86 MB RSS per utility process, but those processes run inside Electron and macOS compresses memory under pressure, so they are not comparable. Electron's utility process was not measured here.

Controls (6 runs each, load 44 to 51 and 220 to 232) **[measured]**, raw data in `measure/results-bundle-control.txt` and `measure/results-bytecode-control.txt`:

- **One JavaScript file for Node** (the same runtime bundled by Bun's bundler for `target: node`): start to ready 546 ms median (516 to 837), but RSS 301 MB and footprint 254 MB, because everything is evaluated at start. The same file under `bun`: 629 ms, footprint 86 MB. So most of the start-up gain comes from loading one file instead of thousands, and Node can get much of it too. The memory gain comes from the engine (JavaScriptCore instead of V8).
- **Executable with `--bytecode`**: start to ready 198 ms median (88 to 2,707; the first run was slow) against 326 ms for the plain executable in the same runs. Footprint about 57 MB idle. 180.5 MB on disk. It also passed the whole-turn test.

Sizes **[measured]**:

| File | Size | Compressed |
|---|---|---|
| `bun` 1.5.0 macOS arm64 | 138.7 MB | 67.9 MB (official zip) |
| `node` 26.15.1 macOS arm64, official, self-contained | 147.7 MB | 30.8 MB (official tar.xz, whole archive) |
| Runtime as one file for Node (needs `node` too) | 16.7 MB | not measured |
| `pi-gui-runtime` Bun executable, macOS arm64 | 155.8 MB | 72.1 MB zip -9, 48.6 MB xz -6 |
| Same with `--bytecode` | 180.5 MB | not measured |
| `pi-gui-runtime` Bun executable, Linux arm64 | 160.7 MB | not measured |

So the Bun executable is about the same size as shipping Node plus the runtime code. The runtime executable can also run plain Node scripts with `BUN_BE_BUN=1` **[measured]**: openspec `validate` (153 of 153) and Chrome DevTools MCP start-up (33 tools) both worked through it. One executable can then replace both Node and a separate Bun.

To repeat all measurements: `"~/Library/Application Support/pi/scratch/pi-gui/task-442-1-rust-fe-b8df56/bun/measure/run-all.sh" 6` (about 5 minutes; it prints the table data and writes a new `results-*.jsonl`). It needs the built executable (`cd bun/repo/cexe && ../../bin/bun build-exe.ts runtime-entry.cjs ../../exe/pi-gui-runtime`) and the host bundle (`bun/host-bun/build.sh`).

### Upgrade and support risk

Crash isolation is unchanged: one OS process per thread family, tested in section 7. Bun does not share anything between processes.

Risks, most important first:

1. **Nobody upstream tests our combination.** pi's tests run on Node. pi's Bun executable is built with Bun 1.4.4 and only smoke-tested (`--help`, `--version`, one codemode script) **[sourced]**. pi-gui would run pi's SDK, its own driver and the user's extensions inside its own Bun executable. That path is tested only by us. pi ships about 2 releases a week (earlier section), Bun 16 stable releases in 2026, 7 since July **[sourced]** (GitHub releases API, read 2026-12-31). Each pi or Bun upgrade needs our own Bun test run before release.
2. **pi's Bun-executable branches apply to our executable too**, because pi detects `$bunfs` in its own module URL. This tied us to pi's private build layout: the codemode worker must sit at `src/extensions/codemode/worker.ts`, the QuickJS path is set through a function pi does not export, OAuth flows need `registerBunOAuthFlows()`, and pi's `package.json` must sit next to the executable. Our setup entry must copy whatever pi's own `src/bun/runtime-setup.ts` does. When pi adds a step there, our executable silently lacks it until a test catches it (codemode and OAuth both failed silently at first, section 3).
3. **More private seams.** pi-sdk-driver already reaches into pi's private files by computed path (3 files, section 3). In an executable these must become build-time imports of pi's internal file paths. A pi release that moves those files breaks the build (better than breaking at run time, but still upkeep). The clean fix is to ask pi to export `AuthStorage`, the MCP runtime and the codemode/wasm setup.
4. **Node compatibility gaps in Bun [measured]:** no `advanced` (structured clone) IPC with a Node parent, a different channel-close order at shutdown, `node-pty` broken. pi itself also works around Bun bugs (empty `process.env` in Linux sandboxes, https://github.com/oven-sh/bun/issues/27802). Each Bun release can fix or add such gaps.
5. **User extensions.** In the executable, extensions resolve pi's packages only through pi's fixed list of embedded modules (`typebox`, `@earendil-works/pi-*`, `@mariozechner/*`), with `tryNative: false`. Anything else must be in the extension's own `node_modules`. That held for every extension tested, including pi-gui's chord-based desktop extension examples (`examples/desktop-extensions/{trace,usage,test-runs}` loaded with the same tools and handlers as under Node; their views were not exercised). Under Node today the same rule applies, so this is not new **[sourced]** (`loader.js` `getAliases()`), but an extension that happens to rely on a package found in pi-gui's own `node_modules` would break.
6. **Shipping.** The executable is ad-hoc signed by Bun (`codesign -dv` shows `Identifier=a.out`) **[measured]**. For release it needs a Developer ID signature with JIT entitlements (`allow-jit`, `allow-unsigned-executable-memory`, and others), per Bun's guide **[sourced]** (https://github.com/oven-sh/bun/blob/bun-v1.5.0/docs/guides/runtime/codesign-macos-executable.mdx, read 2026-12-31). Not tried. Bun statically links JavaScriptCore and WebKit parts under LGPL-2, which asks that users can relink **[sourced]** (Bun `LICENSE.md` at `bun-v1.5.0`). Node has no such clause. This needs a licence check before shipping.

### Effort (elapsed time for AI agents)

**[assumption]** based on the work in this spike, which took about 2 hours from download to a passing whole-turn test in all three modes.

| Step | Elapsed |
|---|---|
| JSON-safe codec for protocol v1, both ends (needed by a Rust host anyway) | 0.5 day |
| Runtime under `bun run`, behind a switch, with the channel guard, plus a CI job that runs the runtime end-to-end tests under Bun | 1 to 2 days |
| Compiled executable: build script, static imports in pi-sdk-driver (or upstream exports in pi), setup entry, resource layout (pi `package.json`, Claude bridge folder, lifecycle resources), a fix for `pi mcp` (in process, or `BUN_BE_BUN=1`), `BUN_BE_BUN=1` launchers for openspec and Chrome DevTools MCP | 3 to 5 days |
| Signing, notarization, Linux x64/arm64 and Windows builds and CI tests | 2 to 4 days |
| **Total** | **about 1.5 to 2.5 weeks** |

What more agents cannot shorten:

- A real-use soak of 2 to 4 weeks: long-running runtimes, memory growth over hours, real providers, every OAuth sign-in (needs a human), MCP servers, the Claude bridge.
- Upkeep: a Bun test run on every pi release (about 2 a week) and every Bun upgrade, and watching pi's `src/bun/` for changes. About 0.5 to 1 day a month **[assumption]**.
- Apple notarization turnaround and testing on real Windows machines.

### What I did not test

- Windows, Linux x64, musl (Alpine).
- Real provider calls over TLS, OAuth sign-in (only loading the flow modules), a real Claude bridge turn.
- pi's MCP client inside a Bun runtime. My test setup did not connect the server under Node either (0 MCP tools after 8 s, `repo/spike-bun/mcp-client.mjs`), so there is no result. Chrome DevTools MCP itself was tested only as a server under Bun (start-up and tool list), not launching Chrome.
- Compaction, fork, tree navigation, pause/resume, steering and queueing under Bun. Only whole turns with tool calls and streaming ran.
- Long runs, memory growth, many sessions per process.
- Electron's utility process as the Node baseline (the baseline here is plain Node 26.15.1).
- Signing and notarizing the executable.
- Other pi versions than 1.12.0, and Bun 1.4.4 (pi's pinned version).

### Verdict

**Works, with limits.** pi, pi-gui's driver and runtime entry, the lifecycle, TypeScript user extensions and extensions with their own npm dependencies all ran a whole turn with tool calls under `bun run` and inside one compiled executable, on macOS arm64 and Linux arm64 **[measured]**. The limits: the channel must be JSON (a Rust host needs that anyway), and a compiled executable needs about 5 targeted fixes that tie it to pi's private Bun build layout.

**Is it worth it?** The gain is real: about 41 % (Bun) to 51 % (executable) less memory per runtime process, and a 3 to 4 times faster start for the executable (0.3 s against 0.8 to 1.2 s). With about 15 runtime processes, that is roughly 1.1 to 1.4 GB less footprint **[assumption, per-process delta times 15]**. The cost is a second runtime that pi does not test the way we use it, plus upkeep on every pi and Bun release. Suggested order: do the JSON codec (needed by the Rust host anyway), add a CI job that runs the runtime tests under Bun, and decide on the executable after a soak. Compare it with the cheaper Node options from the earlier section (more sessions per process, one bundled file for faster start).

### Files (in the scratch folder `bun/`)

- `env.sh`: keeps Bun's cache and install folders in this folder. `bin/bun`: Bun 1.5.0. `dl/`: downloads and checksums.
- `host-bun/host.ts`, `build.sh`, `run.sh node|bun|exe`: whole-turn test with the real `DesktopAppStore`. `wire-codec.cjs`, `runtime-wrapper.cjs`: JSON codec on both ends.
- `repo/cexe/build-exe.ts`, `bun-setup.mjs`, `runtime-entry.cjs`, `src/extensions/codemode/worker.ts`: the compiled runtime and its fixes. `build-bundle.ts`: the one-file Node control.
- `repo/spike-bun/`: `features.mjs` (built-ins, codemode, images, OAuth, native), `ext-load.mjs` and `ext-paths.mjs` (extensions), `sdk-multi.mjs`, `pty.mjs`, `mcp-client.mjs`.
- `fixtures/extensions/`: the test extensions. `linux-test.sh`, `linux-features.sh`: the Linux runs.
- `measure/run-all.sh`, `ready.mjs`, `summarize.mjs`, `results-*.jsonl`: measurements. `runs/`: logs of every run.


---

# Section: Window

## User interface: Electron, Tauri or native Rust

Labels: **[measured]** = run by this study, with command and numbers; **[sourced]** = read in a file (path) or web page (URL, read 2026-12-31); **[assumption]** = not checked.

Machine for every measurement: Apple M1 Max, 10 cores, 64 GB, macOS 27.0.1 (26A434), built-in 120 Hz display. Repository commit ac903c3f7. The machine was very busy for most of the study: load average 30 to 870 on 10 cores (other helpers built Rust and ran tests). Every absolute time below is **taken under load** and is good only for comparing variants that ran in alternating order in the same batch.

**The display was asleep and the screen locked for the whole study.** So no paint-dependent number (typing latency, scroll smoothness, start to first painted frame) is reported here. Section 2.4 explains why such numbers would be wrong and gives the one command that measures them with the screen on.

### Summary

- **Recommendation: stay on Electron for the UI.** If the host moves to Rust, the React renderer can stay and talk to it over the existing narrow `window.piApp` bridge. Tauri is the fallback if bundle size or memory becomes a requirement. A native Rust UI is not worth it now.
- The lag the user felt came from app design, not from Electron or JavaScript as such. The biggest cause (30 MB of state in every IPC reply, deep-copied by the renderer) is fixed. The rest is either fixed or would come back in any rewrite that keeps the same data flow (section 3).
- Tauri keeps about 95 percent of the renderer [assumption, from the change list in section 1], cuts the shell from 250 MB to about 7 MB and spike memory from 280 MB to 164 MB [measured]. But pi still needs Node (141 MB binary), the Playwright suite cannot drive WKWebView, the lag probe loses its renderer half, and users on macOS before Safari 27 get an older engine.
- A native Rust UI (GPUI was the best candidate) would draw the spike in 41 MB [measured], but it means rewriting 44k lines of TSX and 12.6k lines of CSS, rebuilding 241 end-to-end spec files, and redoing accessibility and IME work. Extension views still need a web view. Elapsed time is weeks, not days (section 5).

### 1. What the renderer needs from its shell

All [sourced] from `apps/desktop/electron/preload.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/src` and `apps/desktop/package.json` at ac903c3f7, unless marked.

| Need | Today (Electron) | In Tauri (WKWebView) | In a native Rust UI |
| --- | --- | --- | --- |
| Bridge API | `window.piApp` via `contextBridge`, about 204 members in a 907-line preload: 170 `ipcRenderer.invoke`, 6 `send`, 10 `on` (state, selected transcript, theme, app commands, extension UI, clipboard image, notification permission, workspace picked, composer flush) | Same shape over `invoke` and events. Works [measured, 1.2] | No bridge. The UI calls the host in process, or over a socket when the host is a separate process |
| Payload size | State replies about 1.8 MB each on the user's real data (TASK-281.40). Pushes are deltas since TASK-275; a streaming frame's patch is 694 bytes (docs/streaming-cost.md) | Same cost as Electron [measured, 1.2] | No copy if the host is in the same process |
| Custom protocols | 4 privileged schemes: extension views (fetch + CORS), tool images, local images, workspace icons | `register_uri_scheme_protocol` works, including in a sandboxed iframe [measured, 1.2] | Images load directly; extension views still need a web view |
| Extension views | `<iframe sandbox="allow-scripts">` on the extension scheme, a CSP with a nonce, then a `MessageChannel` port posted into the frame (`src/features/extensions/extension-view-panel.tsx`, `electron/extensions/extension-view-owner.ts`) | Works [measured, 1.2] | Needs a child web view (wry) inside the native window and a new message bridge. Third-party extension UI is HTML, so a native UI cannot drop the web engine |
| Terminal | xterm.js 6 in the renderer, node-pty in main (`electron/platform/terminal-service.ts`) | xterm.js runs in WebKit [assumption]. node-pty moves to the Node sidecar, or is replaced by Rust `portable-pty` | Needs a terminal widget. Zed has one on GPUI (alacritty_terminal) [sourced: zed source tree]; not a reusable crate [assumption] |
| Markdown, code, diagrams | react-markdown + remark-gfm, shiki 4.4.3, mermaid 12.4.1 | Unchanged | Rewrite the drawing. pi-remote-core already parses markdown into blocks (pulldown-cmark), highlights with syntect/two-face and renders Mermaid with merman (`crates/pi-remote-core/Cargo.toml`, `src/markdown.rs`, `src/diagram.rs`) |
| Drag and drop | Files: HTML5 drop plus `webUtils.getPathForFile` (Electron only). Reorder: @dnd-kit (pointer events) | Tauri's own drag-drop handler is on by default (`dragDropEnabled`) and reports file paths and a position in a `DragDropEvent` [sourced: v2.tauri.app/reference/config]. A WebKit `File` carries no path, so `webUtils.getPathForFile` has no direct replacement; drop targets must match the event position to the element [assumption]. @dnd-kit unaffected [assumption]. Not tested: a drop needs a human or the screen on | Each widget library has its own drop API; reorder is hand-built |
| Window chrome | Custom title bar with `-webkit-app-region` in 6 files, vibrancy, transparency | `-webkit-app-region` not supported [measured, 1.1]; Tauri uses `data-tauri-drag-region` and an overlay title bar [sourced: Tauri docs] | Native |
| Notifications | Electron `Notification` in main (`electron/platform/notification-manager.ts`) | tauri-plugin-notification [sourced: Tauri plugin list] | Native bindings [assumption] |
| Multi-window | Several main windows (`tests/core/multi-window.spec.ts`) and a modal sign-in window | Supported | Supported by GPUI, egui, Iced [sourced: crate docs] |
| Chromium-only APIs | `long-animation-frame` and `longtask` (lag probe), `requestIdleCallback` (fallback exists in `src/ui/syntax-highlight.ts`), `webUtils` | Missing [measured, 1.1]. The lag probe's renderer half must be redone | Not applicable |
| Keychain | `safeStorage` for provider API keys and the phone pairing identity | Needs a keychain crate in Rust | Same |

#### 1.1 WebKit feature probe [measured]

Same page (`ui/web`, mode `probe`) in the Electron spike (Electron 37.10.3, Chrome 138) and the Tauri spike (Tauri 2.13, system WKWebView, macOS 27.0.1). Raw: `ui/results/probe-electron.json`, `ui/results/probe-tauri.json`.

| Feature | Used by pi-gui | Electron | WKWebView, macOS 27.0.1 |
| --- | --- | --- | --- |
| `field-sizing: content` | `src/styles/main.css` (2 places) | yes | yes |
| CSS anchor positioning | `src/styles/sidebar.css` | yes | yes |
| `content-visibility`, `:has()`, Custom Highlight API, popover | yes | yes | yes |
| `-webkit-app-region` | 6 files | yes | **no** |
| `requestIdleCallback` | yes, with fallback | yes | **no** |
| PerformanceObserver `long-animation-frame`, `longtask` | lag probe | yes | **no** |
| clipboard read/write, scrollend, MessageChannel, WebAssembly | yes | yes | yes |

WKWebView is the system WebKit, so the engine depends on the user's macOS and Safari version. caniuse marks CSS anchor positioning as partial in Safari 26 and full only from Safari 27 [sourced: github.com/Fyrd/caniuse features-json/css-anchor-positioning.json]. The app sets no `minimumSystemVersion` (`apps/desktop/electron-builder.yml`), so today it runs wherever Electron 37 runs. Tauri forces a choice: a newer minimum macOS, or CSS fallbacks and a WebKit test lane per supported version.

#### 1.2 Riskiest WKWebView assumptions, tested [measured]

Commands: `python3 ui/tools/run.py <tauri|electron> <frame|ipc> 1 -- <binary>`; page code `ui/web/src/risk.ts`, hosts `ui/tauri-spike/src/main.rs`, `ui/electron-spike/main.cjs`. Runs at 13:25 to 13:27, display asleep (these tests use no animation frames).

**Extension view pattern.** A sandboxed iframe (`sandbox="allow-scripts"`) loads `piext://conn-abc123/` from a custom scheme. The response carries the same kind of CSP as the real app (`script-src 'nonce-...' piext://<host>; connect-src 'none'; sandbox allow-scripts`) and loads a script from the scheme. The parent posts a `MessageChannel` port with target `"*"`; the frame answers through the port. Result in both Electron and Tauri: frame loaded, script ran, origin `null` (opaque, as intended), port round trip worked. **Not a blocker.**

**State payload cost.** A 1.87 MB JSON state (231 workspaces, 861 threads, shaped like the real one) and a 531-byte delta, pulled by `invoke` (reply) and pushed by the host (Electron `webContents.send`, Tauri `emit`). The page touches the result so decoding is paid. 3 runs per shell, alternating, load 178 to 242. Values: median of the per-run medians, with the range of per-run medians.

| Case | Electron 37 | Tauri 2.13 |
| --- | --- | --- |
| Pull 1.87 MB (15 per run) | 8.9 ms (8.8 - 8.9) | 8 ms (8 - 10) |
| Push 1.87 MB (10 per run) | 14 ms (14 - 16) | 12 ms (10 - 13) |
| Pull 531 B (30 per run) | 0.3 ms | 1 ms or less (WebKit rounds `performance.now()` to 1 ms) |
| Push 531 B (30 per run) | 0 to 1 ms | 0 to 1 ms |

Tauri's IPC is as fast as Electron's for this app's payloads. It does not remove the cost of sending big state across a process boundary either: that cost is a design matter (section 3).

#### 1.3 How much UI logic the Rust crates already hold [sourced]

| Crate | Lines (without tests) | What it holds |
| --- | --- | --- |
| pi-client-core | 7,171 | Client state shared by desktop and phone: transcript patches, drafts, composer, outgoing messages, picker, thread list and tree, cards, marks, merge queue, usage, viewport |
| pi-client-wasm | 3,951 | wasm-bindgen wrapper the desktop renderer loads through `apps/desktop/contracts/client-core.ts` (681 lines); used by 26 renderer files (App, sidebar, timeline, composer, markdown, model selector, merge queue) |
| pi-remote-core | 13,181 | Crux core for iOS: view model, markdown blocks, syntect highlighting, merman Mermaid |
| pi-remote-protocol / pi-remote-node | 2,746 / 1,732 | Phone protocol; napi addon in desktop main |

The renderer is 43,955 lines of TypeScript/TSX in 234 files plus 12,648 lines of CSS. The Rust client core holds state rules (what to show, patches, drafts), not layout, styling or interaction. By line count that is roughly a fifth of the UI's logic [assumption: 11k Rust vs 44k TS, not a like-for-like count]. For a native UI this is the part that carries over; for Electron and Tauri it already runs in the renderer as WebAssembly.

### 2. Measurements

#### 2.1 What the spikes hold

Every spike shows the same content (`ui/content/content.json`, made by `ui/content/gen.mjs`): a sidebar of 400 threads, a transcript of 200 messages (195 KB of markdown with headings, lists, tables and TypeScript code blocks), a reply that streams 12 characters every 30 ms, and a text composer.

- **Electron spike** and **Tauri spike** load the same React 19 page (`ui/web`): react-markdown 10, remark-gfm 4, shiki 4.4.3 (the renderer's versions), `content-visibility: auto` on messages, no virtual list.
- **GPUI spike**: gpui 0.3.0 with gpui-kit 1.2.0 (`TextView::markdown`, tree-sitter highlighting, `Textarea`), virtual `list` for the transcript, `uniform_list` for the sidebar.
- **egui spike**: egui/eframe 0.38.1 with egui_commonmark 0.27 (syntect highlighting), `show_rows` sidebar, transcript not virtualized.
- Iced was not built (only a stub folder): two native spikes were enough, and Iced 0.14 has no AccessKit dependency [sourced: crates.io dependency list], which rules it out for now.

**The spikes hold far less than the real app.** No thread switching, no tool cards, no diff panel, no terminal, no settings, no extension views, no real state, no runtime process. Treat spike numbers as the cost of the shell and the text stack, and read them next to the real app's own numbers.

#### 2.2 Binary and bundle size [measured]

| Item | Size |
| --- | --- |
| Real pi-gui.app (packaged, commit e303e066) | 853 MB: Electron Framework 247 MB, app.asar 413 MB (node_modules 380 MB, of which mermaid 124 MB; renderer bundle 17 MB), app.asar.unpacked 52 MB |
| Electron spike: Electron.app + page | 250 MB + 1.5 MB |
| Tauri spike binary (page embedded) | 6.8 MB (2.6 MB gzipped) |
| GPUI spike binary (fonts, icons, tree-sitter grammar) | 23.3 MB (8.9 MB gzipped) |
| egui spike binary | 8.5 MB (3.9 MB gzipped) |
| Node.js 26.15.1 LTS darwin-arm64 binary | 140.8 MB (`ui/nodebin`) |

Leaving Electron does not remove Node while pi stays TypeScript: Electron is the Node runtime today. A Tauri or native app with a Node sidecar would ship about 141 MB of Node plus the runtime's node_modules. The size gain is about 250 MB minus 141 MB, unless the host moves off Node (other helpers' part).

#### 2.3 Memory [measured, display asleep]

`python3 ui/tools/measure_all.py --rounds 3 --modes mem --allow-asleep`. Footprint (what Activity Monitor calls Memory) summed over all processes of the app, including WKWebView's WebContent, GPU and Networking services, 10 s after start while the reply streams. 3 runs each, alternating order, load 30 to 55. Summary file `ui/results/summary-b20261231-133548.md`.

| Variant | Footprint, median (range) | Processes |
| --- | --- | --- |
| Electron spike | 280 MB (276 - 307) | 4 (main 41, renderer 125 - 153, GPU 97, utility 14) |
| Tauri spike | 164 MB (164 - 176) | 4 (app 27, WebContent 116, GPU 15, Networking 6); the 176 MB run also counted an 8 MB WebContent process that most likely belonged to another app (WKWebView services are children of launchd, so they are matched by start time; `ui/tools/procmem.c` now only matches services started within 6 s of the app) |
| egui spike | 135 MB (135 - 137) | 1 |
| GPUI spike | 41 MB (41 - 42) | 1 |
| **Real pi-gui, empty data folder**, 20 s after start, no thread open | 424 MB (420 - 425), 3 runs, load 38 - 78 | 5: main 179, renderer 104, two utilities 69 and 13, GPU 53 (no runtime process yet). A fourth run (load 58) wrongly counted two foreign WebKit processes; without them it was 437 MB |
| **Real pi-gui, user's real use** | renderer 1.8 to 3.6 GB, main 2.3 to 2.5 GB [sourced: TASK-281.39 notes, 2026-12-15, before the fix in 64d05be5] | |

Caveat: with the display asleep the compositors may hold fewer GPU surfaces, so these may read low; the screen-on command re-measures them. The real app's big numbers come from holding many copies of a large state (section 3), which a shell change does not fix.

#### 2.4 Typing, scrolling, start to first painted frame: NOT measured yet

**Why nothing is reported.** On this run macOS reported the display asleep (`CGDisplayIsAsleep` true, `CGDisplayIsActive` false) and the session locked (`ui/tools/dispstate`). There was no active display, so a CVDisplayLink could not even be created (`ui/tools/vsync` printed `vsync_hz none`). Under that state each stack behaved differently [measured, 13:27 to 13:28]:

- GPUI: no frames after the first one (scroll test: 0 frame intervals in 4 s).
- WKWebView (Tauri): `requestAnimationFrame` never fired; type and scroll tests timed out with no result.
- Electron: Chromium fell back to a synthetic 120 Hz begin-frame timer (480 frames at 8.3 ms with nothing on screen).
- egui: ran without vsync at about 200 frames per second (4.8 ms intervals).

So with the display asleep, frame and typing numbers measure four different fallbacks, not painting. The earlier helper's egui typing result (p50 2.3 ms) and its empty GPUI and Tauri results are artifacts of this state and are discarded.

**Command to run with the screen on and unlocked** (it refuses to run otherwise, and records the display state in every result):

```
python3 "~/Library/Application Support/pi/scratch/pi-gui/task-442-1-rust-fe-b8df56/ui/tools/measure_all.py" --rounds 5
```

It runs Electron, Tauri, GPUI and egui spikes in rotated order, each in modes start, type, scroll and mem, then the real packaged app once per round, and writes `ui/results/summary-<batch>.md` with runs, runs without data, median, spread and load. Duration: about 3 minutes per round, so about 15 to 20 minutes for 5 rounds (from a 1-round dry run with the display asleep that took 342 s, of which about 210 s were Tauri tests waiting for frames that never came; load 35 to 58). Windows appear at the lower right, always on top, without taking focus; the user should not type into them. Measured quantities:

- start: process spawn to the first frame after the content is laid out (web: two animation frames after first effect; GPUI: first next-frame callback; egui: second frame).
- type: 150 synthetic keys 80 to 140 ms apart into the composer while the reply streams; time from the key's due time to the next frame after the frame that drew it. Timer lateness is reported apart.
- scroll: 4 s of scrolling up 20 px per frame through the transcript; frame intervals, share over 12.5 ms (a missed 120 Hz frame) and over 25 ms.
- The end points differ slightly by stack (web: a task after the animation frame; GPUI: next-frame callback; egui: start of the following frame). Compare within one frame (8.3 ms at 120 Hz), not finer.
- real app: startup milestones from its own lag probe (app-ready, window-shown, first-state, first-paint) and memory, empty data folder, background test mode.

#### 2.5 The real app's own numbers

| Measure | Value | Label |
| --- | --- | --- |
| Start, empty data folder, background mode: app-ready / first-state / first-paint | 1.24 s / 1.47 s / 1.68 s after spawn (3 runs, spread under 0.07 s, load 38 - 78; a fourth run at load 58: 2.05 / 2.48 / 2.77 s). Display asleep, so first-paint is not a real paint | measured, `ui/tools/real_app.py`, `ui/results/summary-b20261231-133135.md` |
| First launch of a fresh copy | app-ready 6.6 s (1 run, load 130; includes the first launch of an 853 MB bundle) | measured, not a typical start |
| Typing while threads stream, user's real setup, before the fix | slow keydowns (100 ms or more): 142, median 1.5 s; slow hovers 74, median 460 ms | sourced: TASK-281.39 notes |
| Same, after commit 64d05be5, automated on a copy of the user's data | 0 slow keydowns out of 150 | sourced: TASK-281 final summary |
| Streaming cost per frame, desktop | patch build 0.007 ms, apply 0.014 ms, 694 bytes | sourced: docs/streaming-cost.md |
| Scroll smoothness of the real app | not measured | |

### 3. Causes of lag: Electron or JavaScript, app design, or fixed

Sources: docs/streaming-cost.md, TASK-246, TASK-275, TASK-276, TASK-279, TASK-281 and its subtasks (`~/Projects/pi-gui/backlog/tasks` and `backlog/archive/tasks`) [all sourced].

| Cause | Size when measured | Kind | State |
| --- | --- | --- | --- |
| Full app state (with about 30 MB of orchestration children) in the reply of 74 preload calls, serialized by main, decoded and deep-copied by `contextBridge` | 85% of slow key and hover time (TASK-281.39) | Design. Electron's `contextBridge` copy made it worse, but any process boundary pays to copy 30 MB | Fixed by 64d05be5 (children out of replies). Replies still carry 1.8 MB: about 6 ms in main, about 20 ms in the renderer (TASK-281.40); user chose not to fix further |
| Renderer re-handled and re-rendered the full state on every push | render:app 6.8 -> 17.9 ms per push, typing median 552 -> 576 ms (TASK-246) | Design (React re-render strategy) | Fixed by TASK-275: delta pushes, memoized sidebar and timeline; state-push time 88 -> 4.8 s/h |
| Full-state `structuredClone` in about 20 store methods; invoke reply encoding | about 45% and 18% of main's busy time (TASK-281.41 spike) | Design | Reduced by TASK-281.5 (shared unchanged children, one clone was about 130 ms); tagging still open (TASK-281.41, archived In Progress) |
| Electron main is the browser process: every key and mouse event passes through it, so a main stall delays input even when the renderer is free | 26% of slow-hover time (TASK-281.41) | **Electron.** In Tauri or a native UI the UI thread is the app's own; host work elsewhere does not block input | Mitigated by moving work out of main (TASK-147: max main stall 12.2 -> 1.4 s) |
| Sync work on main: UI-state persistence 45 ms per write (TASK-279), title generation 40 - 95 ms per new thread (TASK-281.24/.34), backlog listing about 135 ms (TASK-230), turn changes about 140 ms (TASK-277), PNG decode up to 1.9 s (TASK-198) | | Design (blocking work on the relay process). Would survive a rewrite that keeps one coordinating thread | 279 and 281.24 fixed; others open or archived |
| Event volume after TASK-147: sessionUpdated 23k -> 137k per hour | (TASK-246) | Design | Fixed by TASK-281.2 (coalesced deltas) |
| GC in main | gc:minor 15 s per 83 min, 5% of hover time (TASK-281.39) | **JavaScript** | Small; would go away in Rust |
| Memory: renderer 1.8 - 3.6 GB, main 2.3 - 2.5 GB | (TASK-281.39) | Mostly design (many full copies of a large state), partly JS object overhead [assumption] | Partly fixed with the copies above |
| First open of a thread waits about 0.5 s for a new runtime process | (TASK-281.1, archived To Do) | Design (process model) | Open |
| Streaming a reply | 0.02 ms per frame on desktop (docs/streaming-cost.md) | Not a cause | |

Conclusion: of the measured lag, the share that is truly Electron or JavaScript is small (main as input router for hovers, GC). Everything large was app design, and the large items are fixed in Electron. A rewrite would keep or re-create any design cause it copies: a separate host process that ships big state to the UI pays the same serialization in Tauri (section 1.2) and in a native UI with an out-of-process host.

### 4. Testing

Today [sourced, `apps/desktop/tests`]: 507 spec files. core 241 specs (81k lines), unit 228 (55k), production 20, live 9, perf 3, native 3; helpers 8.3k lines. 102 files call `electronApp.evaluate` (code in Electron main), 124 use `page.evaluate`, 268 use Playwright locators; the renderer has 308 distinct `data-testid` values. Playwright's `_electron` launcher drives the real app.

| Approach | What happens to the suite | UI automation available on macOS |
| --- | --- | --- |
| Electron | Unchanged | Playwright `_electron` (in use) |
| Tauri | Playwright cannot attach to WKWebView. Locator-based tests can be kept only by running the renderer in a browser (Playwright Chromium or WebKit) against the real host over a socket, which tests a different engine than users get; the 102 files that evaluate in Electron main must move to host test hooks. A full port means re-hosting the helpers and touching most of the 241 core specs | WebdriverIO `@wdio/tauri-service` with an embedded WebDriver plugin works on macOS; tauri-driver works only on Windows and Linux; CrabNebula's driver needs a paid key on macOS [sourced: v2.tauri.app/develop/tests/webdriver, read 2026-12-31]. Not tested here |
| Native Rust | Every end-to-end spec is rewritten; locators by `data-testid` become element ids or accessibility labels. unit specs of TS code go with the code | GPUI: gpui-kit's in-process test API (`#[gpui_kit::test]`, headless windows, clicks, keys, scroll) and a driver that operates the real app's windows over stdin or a socket without taking focus, with screenshots [sourced: gpui-kit-1.2.0 `src/driver.rs`, `TESTING.md`; driver screenshot used in this study]. Its own docs say OS IME, accessibility actions, clipboard and pixels need separate evidence. egui: `egui_kittest`, AccessKit-based [sourced: crates.io 0.38.1]. Black-box: macOS Accessibility API through AccessKit [assumption: not tried] |

### 5. Per approach

Effort basis (from the brief, git history on jk, last 30 days): PR #56 4,787 lines in 2.2 h; #50 3,871 in 3.6 h; #41 5,612 in 18.5 h; #49 7,735 in 44 h. So one pull request of about 3,000 to 6,000 lines takes 2 to 44 h, median about 11 h, done by AI agents. Three run at once by default. Times below are elapsed time with agents doing the work.

#### Stay on Electron

- Effort: none for the shell. If the host moves to Rust (other helpers), the renderer keeps `window.piApp`; preload forwards to the new host instead of Electron main. That is one bridge pull request [assumption].
- Risks: Electron upgrades every few months; 250 MB shell; main process as input router (keep it thin).
- Accessibility and IME: Chromium's, mature [assumption: no audit done].
- Renderer reused: 100%. Tests reused: 100%.

#### Tauri with the current React renderer

Work split (pull requests of 3,000 to 6,000 lines):

| Step | PRs | Waits on |
| --- | --- | --- |
| Bridge: a `window.piApp` adapter over invoke and events (or a socket straight to the Node host), generated from the desktop contracts | 1 - 2 | nothing |
| Window chrome (drag regions in 6 files, overlay title bar, vibrancy), multi-window, modal sign-in, menus, notifications, keychain | 1 - 2 | bridge |
| 4 custom schemes and extension views | 1 | bridge |
| Terminal (node-pty in the sidecar or portable-pty), file drop paths, clipboard image paste | 1 | bridge |
| WebKit fixes: CSS fallbacks for older Safari, lag probe renderer half, requestIdleCallback | 1 | nothing |
| Packaging: Node sidecar, signing, notarization, updater | 1 | bridge |
| Test harness: drive the renderer in a browser against the real host, move 102 main-evaluating files to host hooks, add a WebdriverIO smoke lane for real WKWebView | 4 - 6 | bridge, chrome |

About 10 to 14 pull requests, in 4 to 5 waves of up to three. Elapsed: about 2 to 7 days (4 to 5 waves of 11 h median each, longer if a wave hits the 44 h end).

Not shortened by more agents: the user's decision on the minimum macOS; real-use soak to catch WebKit-only bugs (at least a week of daily use [assumption]); Tauri upstream fixes; Apple signing setup; later upkeep of two test lanes (browser and WKWebView).

- Risks: engine varies with macOS version; Playwright not available on the real engine; drag-and-drop of files changes model; lag probe loses Event Timing detail; Node still needed.
- Accessibility and IME: WebKit's, mature [assumption].
- Renderer reused: about 95% [assumption, from the change list above]. Tests reused: locator logic mostly, harness rewritten.
- Gains: shell 250 -> 7 MB, spike memory 280 -> 164 MB [measured]; IPC speed unchanged [measured]; main no longer routes input.

#### Native Rust UI (GPUI; egui as the simpler fallback)

Candidates [sourced: crates.io API, 2026-12-31; crate sources]: GPUI 0.3.0 (Zed's; AccessKit module in the crate; macOS `NSTextInputClient` for IME) with gpui-kit 1.2.0 (markdown, inputs, virtual lists, test driver); egui 0.38.1 (immediate mode, AccessKit on by default in eframe); Iced 0.14 (no AccessKit); Slint 1.19 (AccessKit via winit backend; declarative markup, own licence terms [assumption]); Dioxus 0.7 desktop is a web view (wry), not native; Blitz (Dioxus native renderer) 0.2 is early.

Why GPUI over egui: GPUI's retained, virtualized lists fit a long transcript and a large sidebar; egui re-lays out what it shows every frame, and the spike's non-virtual transcript already uses 135 MB. egui is quicker to write but further from the product's look.

Work split:

| Step | PRs | Waits on |
| --- | --- | --- |
| App shell, theme and design system, state wiring to pi-client-core and the host | 3 - 4 | nothing (sequential) |
| Transcript: streaming markdown, code highlighting, Mermaid via pi-remote-core models, tool and decision cards, images | 4 - 6 | shell |
| Sidebar (tree, drag reorder, menus), composer (slash menu, attachments, picker), header actions | 4 - 6 | shell |
| Settings (providers, models, MCP, endpoints and more), backlog view, scheduled tasks, merge queue, task summary, tree modal | 5 - 8 | shell |
| Workbench: diff panel, file viewer, terminal widget | 3 - 5 | shell |
| Extension views: embedded wry web view plus message bridge | 1 - 2 | shell |
| Accessibility labels and keyboard paths, IME, i18n | 2 - 3 | most UI |
| Tests: rebuild the 241 core end-to-end specs with the gpui-kit test API and driver | 10 - 15 | matching UI |

About 32 to 49 pull requests (the 56k lines of TSX and CSS are about 10 to 14 PRs of code alone, and Rust UI code is rarely shorter [assumption]). The shell steps run first (3 to 4 waves), then up to three at a time. Elapsed: about 2 to 4 weeks (12 to 17 waves at 11 h median), more if many land near 44 h.

Not shortened by more agents: the user's many look-and-feel decisions (every screen is redrawn); human checks of IME (CJK input) and VoiceOver; real-use soak of a new UI (several weeks [assumption]); GPUI is pre-1.0 and its API changes between releases (gpui 0.3.0 did not build on rustc 1.95 and needed 1.97 or newer; the spike hit renamed APIs) [measured by the earlier helper, its build logs in `ui/gpui-spike`]; later upkeep of a custom component set.

- Risks: no web engine for extension views without embedding one; feature parity across 43 OpenSpec capabilities; AccessKit support in GPUI is new [assumption on maturity]; smaller ecosystem for terminal, diff and rich text.
- Accessibility: AccessKit on macOS in GPUI and egui [sourced], quality not tested. IME: GPUI implements macOS `NSTextInputClient` (marked text) [sourced: gpui_platform_macos-0.3.0 `src/window.rs`], not tested; egui via winit [assumption].
- Renderer reused: 0% of TSX/CSS. Reused: pi-client-core (7k lines) and pi-remote-core's markdown, highlighting and Mermaid models.
- Gains: 41 MB vs 280 MB spike memory, 23 MB binary [measured]; no GC; no IPC copy if the host runs in process.

#### Recommendation

Stay on Electron for the UI. The measured lag was app design and is largely fixed; a new shell would not have prevented it, and a native rewrite costs weeks of elapsed time plus a full test rebuild for gains (memory, size) the user has not asked for. Keep the renderer behind its current bridge so the host can change underneath it. Revisit Tauri only if bundle size or memory becomes a stated requirement, after deciding the minimum macOS; revisit GPUI only when it reaches 1.0 and if the whole app moves to Rust.

### Not tested or not known

- All paint-dependent numbers (section 2.4): need the screen on.
- IME and VoiceOver in any spike; file drag and drop in Tauri; Tauri WebdriverIO on macOS; real app scroll smoothness.
- Older macOS versions in WKWebView (only macOS 27.0.1 probed).
- The real app's runtime process and threads with real providers (no credentials used).
- Effort numbers are estimates from four past pull requests, not from a trial port.


---

# Section: ChatGPT and Claude plans

## OpenAI and Claude subscription plans (criterion #4)

Author: research helper for TASK-442.1. Written 2026-12-31. All web pages below were read on 2026-12-31 between 12:40 and 12:50 EET. Local copies of every page are in `plans/pages/` in the task scratch folder. That folder is deleted with the worktree.

Labels used in this section:

- **[sourced]** - an official page (URL, page date, read date) or a file in this repository or in `node_modules` of the primary checkout.
- **[community]** - a GitHub issue or third-party README. Secondary evidence only.
- **[assumption]** - my reading or inference. Not verified.

This section is not legal advice. It states what the terms say, and where they are silent or unclear. I did not sign in anywhere, ran no sign-in flow, read no tokens and spent no plan usage. I made no performance measurements, so no load average applies to any number here. (For the record, the load average on the machine was 147 to 279 for the 1 minute value during the work, from other helpers.)

### 1. Short answer

1. **The programming language does not matter to the terms.** The terms attach to the sign-in path and to the client identity a request presents, not to whether the caller is TypeScript or Rust. A Rust rewrite changes effort, not permission. [assumption, based on the texts quoted below, none of which mention a language]
2. **OpenAI now has an official, documented program for exactly our case.** "Sign in with ChatGPT" with "ChatGPT plan usage" lets an open-source, locally hosted app use the user's ChatGPT plan through the public Responses API. OpenAI's own partner page lists **Pi** and **OpenCode** as "Open-source integrations". This path is plain OAuth plus HTTP and is easy in any language. It is the lowest-risk plan path of all options. pi-gui does not use it today: the `thread-billing` spec forbids it until its billing is proven (TASK-470.14). [sourced]
3. **Claude has no official third-party plan program.** Anthropic's Claude Code legal page says third-party developers may not offer Claude.ai login in their own apps or route requests through Pro/Max credentials on behalf of their users. It has one carve-out: an end user may sign in to the **unmodified Claude Code binary** with their own plan, also where a product hosts Claude Code. The bundled claude-bridge (and OpenCode's "Claude Agent") uses that carve-out. [sourced]
4. **pi's built-in "Claude Pro/Max" sign-in is the path the terms name as not permitted.** pi-ai uses Claude Code's own OAuth client ID and impersonates Claude Code on every request (user agent `claude-cli/2.1.322`, `x-app: cli`, the system prompt line "You are Claude Code, Anthropic's official CLI for Claude.", Claude Code tool names; the code calls it "Stealth mode"). [sourced: pi-ai 1.12.0 source] **TASK-470 plans to retire the bridge and move every Claude plan thread onto this path.** That moves pi-gui from the lowest-risk Claude path to the highest-risk one. The study lead should flag this to the user.
5. **Lowest terms risk per maker:** OpenAI - Sign in with ChatGPT (official open-source program), or the Codex app-server with OpenAI's own sign-in. Claude - the user's own, unmodified `claude` binary, signed in by the user through Anthropic's flow. Even this Claude path is not clean: the Agent SDK page says "Unless previously approved", which points to asking Anthropic for written approval before shipping it to other people.

### 2. What pi-gui does today

Four plan paths exist in the code today. The task text says "Today Claude plans go through the bundled claude-bridge". That is incomplete: pi's built-in Anthropic plan sign-in also runs Claude plan threads today, and the `thread-billing` spec already treats `anthropic` with billing `plan` as a supported path.

| Path | Provider id | How sign-in works | Where requests go | Billing proof |
| --- | --- | --- | --- | --- |
| Claude bridge | `claude-bridge` | The user runs `claude auth login` in Claude Code. pi-gui only checks `claude auth status`. pi-gui never sees the token. | pi-claude-bridge 0.13.4 drives the user's installed `claude` binary through `@anthropic-ai/claude-agent-sdk` 0.3.321. The native binary is not packaged. | TASK-48: moved every role here so Claude usage "counts against the plan". |
| pi built-in Anthropic | `anthropic` (OAuth) | pi-ai opens `https://claude.ai/oauth/authorize` with Claude Code's client ID (`9d1c250a-...`, stored base64 in the code), scopes including `user:sessions:claude_code`, loopback callback or "Copy code login (headless)". pi stores the access and refresh token in `auth.json`. | Direct to the Anthropic Messages API, posing as Claude Code: `user-agent: claude-cli/2.1.322`, `x-app: cli`, betas `claude-code-20250219,oauth-2025-04-20`, Claude Code system prompt line and tool names. | TASK-470.1, 2026-12-24 and 2026-12-27, pi 1.8.0: `claude-haiku-4-5` reported plan billing. |
| pi built-in ChatGPT Plus/Pro | `openai-codex` | pi-ai uses the Codex CLI's OAuth client ID `app_EMoamEEZ73f0CkXaXp7hrann` on `auth.openai.com`, loopback port 1455, or device code. | `https://chatgpt.com/backend-api` (the Codex backend), with `originator: pi`. It does not fake the Codex user agent. | TASK-470.1: `gpt-6-luna` reported plan billing. |
| pi built-in "Sign in with ChatGPT" | `openai` (OAuth) | pi-ai uses OpenAI's official dynamic registration: `client_id=dynamic_agent_client`, `agent_name_hint=Pi`, `ext_agent_host_id=urn:uuid:<pi device id>`, scopes `... resource.invoke chatgpt.tokens.use.direct`. | `https://api.openai.com/v1` Responses API. | Unproven (TASK-470.14). The `thread-billing` spec says "No request SHALL use an OAuth sign-in for `openai`". |

Sources [sourced]:
- `openspec/specs/bundled-claude-bridge/spec.md`, `openspec/specs/thread-billing/spec.md`, `openspec/specs/response-billing/spec.md` (worktree).
- `~/Projects/pi-gui/node_modules/@earendil-works/pi-ai/dist/auth/oauth/anthropic.js`, `openai-codex.js`, `openai-chatgpt.js`, and `dist/api/anthropic-messages.js` lines 49-50 ("Stealth mode: Mimic Claude Code's tool naming exactly", `claudeCodeVersion = "2.1.322"`), 923-938 (headers), 1055-1060 (system prompt). pi-ai 1.12.0, MIT.
- `packages/pi-sdk-driver/src/runtime-supervisor.ts` lines 211-229: pi-gui passes `getDeviceId` but no `agentName`, so OpenAI's consent screen and usage page would name the app "Pi", not pi-gui. That conflicts with the "one product identity" requirement and with OpenAI's rule to send "your app's actual name".
- `node_modules/pi-claude-bridge/README.md` and `src/`; `patches/pi-claude-bridge@0.13.4.patch` patches the bridge, not Claude Code.
- Backlog: TASK-470 (and .1, .4, .11, .14), TASK-48 (archive).
- pi-gui is public on GitHub under the MIT licence (`gh repo view`: PUBLIC, MIT). This matters for OpenAI's open-source track.

### 3. What the vendors say

#### 3.1 Anthropic

**Claude Code "Legal and compliance"**, https://code.claude.com/docs/en/legal-and-compliance - no page date shown; read 2026-12-31. [sourced]

> "Free, Pro, Max, and Ultra users" are under the Consumer Terms of Service.

> "Advertised usage limits for Pro, Max, and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK."

> "OAuth authentication is intended exclusively for purchasers of Claude Free, Pro, Max, Ultra, Team, and Enterprise subscription plans and is designed to support ordinary use of Claude Code and other native Anthropic applications."

> "Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication through Claude Console or a supported cloud provider. Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. Moreover, developers may not collect, store, or intermediate Claude.ai credentials or session tokens - sign-in to a Claude account must complete through Anthropic's own flow."

(The page uses a long dash before "sign-in"; it is written here as a hyphen.)

> "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code as described under *Can customers offer Claude Code in their products?* above."

> "Unless we've mutually agreed otherwise, preinstalling or running Claude Code in your products or services (e.g. in hosted sandboxes or other agent infrastructure) requires agreeing to our Commercial Terms of Service and complying with the conditions below: The Claude Code binary must not be modified. [...] customers may not remove, disable, or restrict any authentication method built into it [...] Customers may not pay for, resell, or intermediate Claude usage on their end users' behalf. Each end user must authenticate with their own Anthropic API key, Claude subscription plan credentials, or 3P inference provider credential"

> "You can accurately say, in plain text, that your product has Claude Code preinstalled or that it runs Claude Code. But you can't use the Claude Code or Anthropic names or logos as part of your own product, feature, or company name"

> "Anthropic reserves the right to take measures to enforce these restrictions and may do so without prior notice."

**Agent SDK overview**, https://code.claude.com/docs/en/agent-sdk/overview - no date; read 2026-12-31. [sourced]

> "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK. Use the API key authentication methods described in the Quickstart instead."

The SDK is "programmable in Python and TypeScript". There is no official Rust SDK. (The crates.io crate `claude-agent-sdk` points at `github.com/anthropics/claude-agent-sdk-rust`, which returns 404; its owner is a private user. It is not official.) [sourced: crates.io and GitHub API, 2026-12-31]

**Help Center, "Use the Claude Agent SDK with your Claude plan"**, https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan - dated October 30, 2026; read 2026-12-31. [sourced]

> "Update October 7, 2026: [...] Nothing changes for your plan: when you're signed in with your Claude plan, the Claude Agent SDK and claude -p still draw from your subscription limits."

> "Update June 15, 2026: We've paused the previously-announced changes to Claude Agent SDK usage. For now, nothing has changed: Claude Agent SDK, claude -p, and third-party app usage still draw from your subscription limits."

I could not read the original announcement that was paused (the Wayback Machine refused my requests with HTTP 429). The bridge README says Anthropic "announced and then unannounced a billing change for Agent SDK tools like this one". [community]

**Consumer Terms**, https://www.anthropic.com/legal/consumer-terms - "Effective Oct 8, 2025"; read 2026-12-31. [sourced]

> "You may not share your Account login information, Anthropic API key, or Account credentials with anyone else or make your Account available to anyone else."

> "Except when you are accessing our Services via an Anthropic API Key or where we otherwise explicitly permit it, to access the Services through automated or non-human means, whether through a bot, script, or otherwise."

**Claude Code Authentication**, https://code.claude.com/docs/en/authentication - no date; read 2026-12-31. [sourced] Relevant for headless use:

> "For CI pipelines, scripts, or other environments where interactive browser login isn't available, generate a one-year OAuth token with `claude setup-token`" [...] "This token authenticates with your Claude subscription and requires a Pro, Max, Ultra, Team, or Enterprise plan. It can't establish Remote Control sessions"

> "If your browser shows a login code instead of redirecting back after you sign in, paste it into the terminal"

> "Renewing early matters most for sessions that run unattended. A Remote Control session that outlives the login disconnects until you sign in again."

**Remote Control**, https://code.claude.com/docs/en/remote-control - no date; read 2026-12-31. [sourced] Anthropic's own "server mode" that you control from the phone: "available on Pro, Max, Ultra, Team, and Enterprise plans. API keys are not supported." It shows "a QR code for quick access from your phone".

**Commercial Terms**, effective Jun 17, 2025, and **Usage Policy**, effective Dec 8, 2026, read 2026-12-31 [sourced]: Commercial Terms allow API customers to "power products and services Customer makes available to its own customers and end users". The Usage Policy says nothing about sign-in or plans. It requires agents to follow the policy.

#### 3.2 OpenAI

**Terms of Use (rest of world)**, https://openai.com/policies/row-terms-of-use/ - "Effective: January 1, 2026"; the Europe version at https://openai.com/policies/terms-of-use/ (served to this machine) says "Updated: January 16, 2026"; both read 2026-12-31. [sourced]

> "You may not share your account credentials or make your account available to anyone else"

> You may not "Automatically or programmatically extract data or Output" and may not "Interfere with or disrupt our Services, including circumvent any rate limits or restrictions or bypass any protective measures or safety mitigations we put on our Services."

The terms do not mention third-party apps, plan sign-in in other apps, or servers. [sourced, by absence]

**"Sign in with ChatGPT" user page**, https://learn.chatgpt.com/docs/sign-in-with-chatgpt - no date; read 2026-12-31. [sourced]

> "In supported apps, eligible ChatGPT Go, Plus, Pro, and Business subscribers can also choose to use their ChatGPT plan for AI requests."

> "App usage counts toward your existing plan limits. Connecting an app does not add a new allowance, and the app may have its own fees."

The partner list has a group "Open-source integrations": OpenClaw, OpenCode, **Pi**, T3.

**Help Center, "Using your ChatGPT plan in other apps and sites"**, https://help.openai.com/en/articles/20001542 - "Updated: 2 days ago" (about 2026-12-29); read 2026-12-31. [sourced]

> "Supported open-source tools remain available to all ChatGPT users."

> "An app limit is a cap - not a separate pool of usage."

**Developer docs, "Sign in with ChatGPT"**, https://developers.openai.com/siwc/llms-full.txt (Quickstart, Overview, Registration and sign-in, Self-hosted VMs, Token reference, Codex app-server, Preview limitations) - no date; read 2026-12-31. [sourced]

> "For open-source developers: Let users run AI workloads in your tools with their ChatGPT plan, without requiring them to provide an API key. The open-source sign-in flow registers your client and issues OAuth credentials for eligible Responses API requests, without a client secret or partner API key."

> "Sign in with ChatGPT is currently available to selected commercial partners through a limited trial. ChatGPT plan usage is available to all open-source partners and selected private clients."

> "These docs explain ChatGPT plan usage for open-source and locally hosted apps. If you're interested in offering it in a paid or remotely hosted app, complete the interest form."

> "set `agent_name_hint` to your app's actual name, used consistently across installations"

> "For ChatGPT Plus users, the five-hour usage limit is shared across all apps where they use their ChatGPT plan, including private and open-source clients. [...] The five-hour usage limit does not apply for Pro users."

> "ChatGPT plan usage errors stop inference. OpenAI does not silently switch the request to another billing path."

Self-hosted VMs: "A `127.0.0.1` callback reaches the computer running the browser, not the remote VM. Complete OAuth locally [...] Transfer the selected registration's protected credential file to the tool's documented VM path over a secure channel such as SSH. [...] Let the VM own later refreshes." And: "Host-specific usage attribution and revocation of ChatGPT plan access for transferred sessions are not yet available."

Tokens: "Access tokens are valid for one hour" and "Refresh tokens are valid for 30 days. Each successful refresh returns a replacement refresh token with a fresh 30-day lifetime."

Preview limits: the plan route needs `store: false` and `stream: true` and rejects hosted tools, including "Responses `tool_search`". [This matters for pi-gui: its own `tool_search` is a client-side tool, so it is a normal function call, but a configuration that emits the hosted Responses tool fails. assumption]

**Codex authentication**, https://developers.openai.com/codex/auth (served from https://learn.chatgpt.com/docs/auth) - no date; read 2026-12-31. [sourced]

> "When you sign in with an API key, Codex uses standard API pricing instead of included ChatGPT plan credits."

> "Use API key authentication for programmatic Codex CLI workflows, such as CI/CD jobs."

Headless: "prefer device code authentication (beta) [...] Enable device code login in your ChatGPT security settings", or copy `~/.codex/auth.json`, or forward port 1455 over SSH. The CI/CD guide (https://learn.chatgpt.com/docs/auth/ci-cd-auth) says "The right way to authenticate automation is with an API key" and keeps a ChatGPT sign-in for "trusted private automation", "Do not use this workflow for public or open-source repositories."

**Codex app-server**, https://learn.chatgpt.com/docs/app-server - no date; read 2026-12-31. [sourced]

> "Use it when you want a deep integration inside your own product: authentication, conversation history, approvals, and streamed agent events."

Login types: `apiKey`, `chatgpt` (browser), `chatgptDeviceCode`, and experimental `chatgptAuthTokens` for "host apps that already own the user's ChatGPT auth lifecycle". The SIWC docs also show app-server running on a SIWC token through `env_key`.

**Codex licence**: Apache License 2.0 (https://raw.githubusercontent.com/openai/codex/main/LICENSE, read 2026-12-31). The CLI, SDK and app-server are open source; the IDE extension and Codex cloud are not (https://learn.chatgpt.com/docs/open-source). [sourced]

#### 3.3 OpenCode (for the "build on opencode" option)

https://opencode.ai/docs/providers/ - no date; read 2026-12-31. [sourced]

> ChatGPT: "Connect OpenAI, then choose Sign in with ChatGPT or one of the legacy Codex sign-in methods. Usage counts against your plan"

> Claude Agent: "Use your Claude plan or another Claude Code login. Claude Agent runs Claude Code on your machine, so install Claude Code 2.1.248 or later and sign in first."

OpenCode no longer offers a direct Claude Pro/Max OAuth sign-in in its docs. I found GitHub issues from March 2026 where OpenCode's direct Claude OAuth broke (anomalyco/opencode #18362, #18329) and community plugins that "emulate Claude Code's exact request format". [community] I did not find an official statement of why OpenCode dropped direct Claude OAuth.

### 4. Option by option

"Possible" = it works technically today. "Permitted" = what the terms text says. "Enforced" = what is checked in practice today.

#### 4.1 Claude Pro/Max

| Option | Sign-in | How usage counts | Possible | Permitted for a distributed third-party app | Enforced today |
| --- | --- | --- | --- | --- | --- |
| **pi built-in `anthropic` OAuth** (pi as today; the TASK-470 target; also what a Rust core would copy) | pi opens claude.ai OAuth with Claude Code's client ID, stores the tokens itself | Plan limits, then extra usage, read from `anthropic-ratelimit-unified-*` headers | Yes. Measured by TASK-470.1 in Dec 2026 on pi 1.8.0 (not by me). | **No, as written.** The legal page says Anthropic "does not permit third-party developers to offer Claude.ai login into their own applications", and "developers may not collect, store, or intermediate Claude.ai credentials or session tokens". OAuth is for "Claude Code and other native Anthropic applications". The requests also claim to be Claude Code, which they are not. | Partly and changing. Server-side checks reject or re-bill requests that do not look like a current Claude Code: "Claude Code 2.1.280 does not support this model; version 2.1.290 or newer is required" (pi #11989, Nov 2026; same pattern #8981, Sep 2026); "You're out of extra usage" until a Claude Code billing marker was added (pi #6421, Jul 2026); "billed as metered API usage" (pi #6979, Jul 2026). [community] pi-ai 1.12.0 has no billing marker, yet TASK-470.1 saw plan billing in Dec 2026, so the checks are not constant. Anthropic "may do so without prior notice". |
| **Claude bridge / Agent SDK over the user's `claude`** (pi as today; OpenCode's "Claude Agent"; "vendor tools") | The user signs in to Claude Code with `claude auth login`; the app never handles the token | Plan limits, the same pool as Claude Code (Help Center, Oct 30, 2026) | Yes, in production in pi-gui today. | **Unclear, leaning yes.** For: the carve-out for "an end user [...] signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code", and the Help Center line that "third-party app usage still draw[s] from your subscription limits". Conditions: binary unmodified, no auth method removed, each user signs in with their own credentials, the maker agrees to the Commercial Terms, no "Claude Code" in the product name. Against: the Agent SDK page says "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK". The bridge does not offer the login, but it does offer the plan's rate limits inside pi-gui. | Not enforced against it as far as I found. Anthropic paused a planned billing change for this kind of use on June 15, 2026, which shows the policy can change. |
| **Own Rust core** | Either copy row 1 (impersonation) or spawn the user's `claude` as in row 2 | Same as the row it copies | Yes for both. No official Rust SDK; Rust must speak Claude Code's `--input-format/--output-format stream-json` protocol itself or keep the bridge in a Node runtime process. | Same as the row it copies. Rust changes nothing. | Same as the row it copies. Copying row 1 also means chasing every Claude Code version floor and marker yourself, without pi-ai's maintainers. |
| **API key** (any option) | Console API key | Per token on the user's API account | Yes | Yes. Commercial Terms allow powering products for end users. | n/a |

#### 4.2 ChatGPT Plus/Pro (and Go, Business)

| Option | Sign-in | How usage counts | Possible | Permitted for a distributed third-party app | Enforced today |
| --- | --- | --- | --- | --- | --- |
| **Sign in with ChatGPT, plan usage** (pi's `openai` OAuth; OpenCode's "Sign in with ChatGPT"; easy in a Rust core) | Official OAuth with PKCE and dynamic client registration (`dynamic_agent_client`), consent screen with "Use your ChatGPT plan", loopback `127.0.0.1` callback | The plan's Codex allowance; Plus has a 5-hour limit shared across all apps; per-app weekly cap set by the user; credits only if the user allows | Yes (pi-ai 1.12.0 implements it). Plan billing not yet proven in pi-gui (TASK-470.14). | **Yes, for open-source and locally hosted apps.** "ChatGPT plan usage is available to all open-source partners". Pi and OpenCode are listed. Paid or remotely hosted apps must apply through the interest form. Rules: send the app's actual name, a stable host ID per host, store tokens safely. | Yes, by design: consent scope `chatgpt.tokens.use.direct`, per-app caps, explicit error codes such as `subscription_sharing_usage_limit_exceeded`. Low risk of surprise. |
| **Codex CLI OAuth client reused** (pi's `openai-codex` "ChatGPT Plus/Pro", the path pi-gui uses today; OpenCode's "legacy Codex sign-in") | OAuth with the Codex CLI's client ID; device code available | Codex plan allowance, `x-codex-*` headers | Yes. Measured by TASK-470.1 (not by me). | **Silent.** I found no OpenAI text that allows or forbids another app using the Codex CLI's client ID. OpenAI lists Pi as an open-source integration, but the documented integration is Sign in with ChatGPT, not this one. The CI/CD guide warns against using a ChatGPT sign-in for "public or open-source repositories" automation. | No enforcement found. pi sends `originator: pi`, so OpenAI can tell it apart. OpenCode calls this path "legacy". [assumption: it may be phased out in favour of Sign in with ChatGPT] |
| **Codex app-server / Codex CLI as the engine** ("vendor tools") | App-server's own `chatgpt` or `chatgptDeviceCode` login, or a Sign in with ChatGPT token passed in `env_key` | Codex plan allowance | Yes. App-server is a Rust binary, Apache-2.0. | **Yes.** OpenAI documents app-server for "deep integration inside your own product: authentication [...]". With a Sign in with ChatGPT token, the same open-source rules as row 1 apply. Using it makes OpenAI's agent loop the engine, which weakens the "opinionated harness" requirement. | Same as row 1 when used with a SIWC token. |
| **API key** | Platform API key | Per token on the user's API account | Yes | Yes | n/a |

### 5. Headless server controlled from the phone

The epic TASK-563 wants a host that runs threads and workers on a Linux or macOS server, controlled from the phone through the existing relay. The relay forwards end-to-end encrypted Noise frames and "stores nothing" (`openspec/specs/relay/spec.md`, `desktop-remote-bridge/spec.md`). [sourced]

#### 5.1 Sign-in methods that work with no browser on the server

| Path | Methods with no browser on the server | Token life |
| --- | --- | --- |
| Claude via `claude` binary | `claude auth login` over SSH: it prints a URL, the user signs in on any device and pastes the code back. Or `claude setup-token` on any machine with a browser, then `CLAUDE_CODE_OAUTH_TOKEN` on the server. On Linux the login lives in `~/.claude/.credentials.json`. | `setup-token`: one year. A normal login has end dates shown by `claude auth status --text`; "Using Claude Code doesn't extend the login." |
| Claude via pi built-in OAuth | "Copy code login (headless)" in pi-ai: the user opens the URL anywhere and pastes `code#state`. | Refresh token, pi refreshes. |
| ChatGPT via Sign in with ChatGPT | No device code. Either paste the final `127.0.0.1` redirect URL by hand (pi-ai supports this), or sign in on the desktop and transfer the credential file to the server, then the server refreshes. OpenAI's "Self-hosted VMs" page documents the second way. | Access 1 hour, refresh 30 days rolling. |
| ChatGPT via Codex client (`openai-codex`) or Codex CLI | Device code (beta, must be switched on in ChatGPT security settings), copy `~/.codex/auth.json`, or SSH port forward of 1455. | Codex refreshes when `last_refresh` is older than about 8 days. |
| API keys | Paste the key. | Until revoked. |

Phone-only sign-in: for every OAuth path above, the user can open the sign-in URL in the phone's browser and copy back a code or a redirect URL. For the Sign in with ChatGPT path the phone browser cannot load `127.0.0.1:1455`, but the failed address still holds the code, so copy and paste works. [assumption: not tested, I ran no sign-in] For Claude, an app that carries the code from the phone into the server is close to "intermediate Claude.ai credentials". The relay cannot read the frames, but the pi-gui app on both ends does handle the code. The lowest-risk Claude method on a server is that the user runs Claude Code's own command (`claude auth login` or `claude setup-token`) in a terminal on the server. [assumption]

The best headless flow for ChatGPT is the one OpenAI documents: sign in on the desktop, then send the credential file to the server over a secure channel. pi-gui's own relay is end-to-end encrypted, so it qualifies as "a secure channel such as SSH" in spirit. [assumption] The server must keep its own host ID and must not reuse the laptop's.

#### 5.2 What the terms say about servers and unattended runs

- **Anthropic.** Nothing forbids a server owned and used by the plan holder. Anthropic documents unattended plan use itself: `setup-token` "for CI pipelines, scripts", background sessions, and Remote Control in "server mode" from the phone. Limits: plan limits "assume ordinary, individual usage of Claude Code and the Agent SDK"; the Consumer Terms forbid "automated or non-human means" except via an API key "or where we otherwise explicitly permit it". Claude Code's docs are such an explicit permission for Claude Code itself. They are not one for third-party clients. Whether many parallel workers running all night is "ordinary, individual usage" is not defined. [sourced; the reading is an assumption]
- **OpenAI.** Self-hosted VMs are a documented case of the open-source plan program. The Codex docs prefer API keys for automation and say not to put a ChatGPT sign-in into automation for public or open-source repositories. The Terms forbid sharing the account, so a server must serve only the plan holder. [sourced]
- **Both.** The account may not be shared. A server that several people control from their phones on one plan breaks both vendors' terms. [sourced]

### 6. What a Rust rewrite changes

- **Terms: nothing.** Each vendor's text is about who signs in, through whose flow, with which client identity, and for whom. No text mentions a language or runtime. [sourced by absence]
- **Effort: the plan layer must be rebuilt or kept in Node.** Today pi-ai (MIT) carries about 1,200 lines of OAuth code and about 3,150 lines of Anthropic and OpenAI request code; the bridge adds 5,459 lines of TypeScript (`wc -l`, primary checkout, 2026-12-31). [sourced]
- **OpenAI in Rust is easy and clean.** Sign in with ChatGPT is standard OAuth 2.0 with PKCE plus the public Responses API over SSE. Codex app-server is itself Rust and Apache-2.0.
- **Claude in Rust is hard if done within the terms.** The only clean path is to drive the user's own `claude` binary. There is no official Rust SDK, so a Rust host must either speak Claude Code's stream-json protocol directly (a protocol owned by Anthropic and changed often) or keep the bridge in a Node runtime process. The shortcut, copying pi-ai's Claude Code impersonation into Rust, is the path the terms name as not permitted, and it needs constant updates.
- **Product identity.** On the OpenAI path, a Rust core can send its own product name as `agent_name_hint` and `clientInfo.name`. On the Claude path, the product may say it "runs Claude Code" in plain text, but may not use "Claude Code" in its name.

#### Effort for the plan sign-in layer only

Unit: engineer-weeks of one developer working with coding agents, the way this repository is built. Basis: the line counts above, and the size of TASK-470 (19 subtasks for the TypeScript move to built-in sign-ins). These are rough ranges, not measured.

| Option | Claude plan | ChatGPT plan | Notes |
| --- | --- | --- | --- |
| Stay on pi (TypeScript) | 0 (bridge exists) | 1 to 2 (finish TASK-470.14, pass `agentName`, make SIWC the "OpenAI - Plan" path) | Low effort. Means changing TASK-470's direction for Claude. |
| On OpenCode | 0.5 to 1 (wire its Claude Agent) | 0.5 to 1 | Check that OpenCode lets the host set the app name sent to OpenAI. Not checked. |
| Own Rust core, Claude via `claude` stream-json | 3 to 8 (rebuild the bridge's session sync, tools and limits handling) | 1 to 3 | Or keep the bridge in a Node process: 0.5 to 1 for the IPC. |
| Own Rust core, Claude via copied impersonation | 1 to 3, plus ongoing upkeep | 1 to 3 | Not recommended: highest terms risk. |
| Vendor engines (Agent SDK, app-server) | 0 to 1 | 1 to 2 | Cheapest, but the vendor's agent loop runs the work. |

### 7. Ranking by terms risk

1. **API keys for both makers.** Clearly allowed. Not a plan, so it does not meet the requirement alone.
2. **ChatGPT plan through Sign in with ChatGPT** (directly or through Codex app-server). An official program for open-source, locally hosted apps; Pi and OpenCode are listed. Keep pi-gui open source and free, or apply through OpenAI's interest form.
3. **ChatGPT plan through the Codex CLI's client ID** (`openai-codex`, today's pi-gui default). Works and is measured; the terms say nothing about it. Medium-low risk; likely to be called "legacy".
4. **Claude plan through the user's unmodified `claude` binary** (today's bridge, OpenCode's Claude Agent). Covered by the explicit end-user carve-out, but the Agent SDK note says "Unless previously approved". Medium risk. A written approval from Anthropic would remove the doubt.
5. **Claude plan through pi's built-in OAuth** (TASK-470's target), or the same thing copied into Rust. Named in the legal page as not permitted; partly enforced on the server; enforcement can change "without prior notice"; the risk falls on the user's own account. High risk.

### 8. What I could not find out or did not test

- I ran no sign-in flow and sent no model request. All billing facts come from TASK-470.1 (Dec 2026, pi 1.8.0), not from me. I did not check whether pi-ai 1.12.0's Anthropic path still bills to the plan.
- Whether Sign in with ChatGPT bills a pi-gui request to the plan (TASK-470.14) is still open.
- Whether OpenAI regards pi-gui, a product built on pi, as covered by "Pi" in its open-source list, or as its own client that should send its own name. The docs say each app sends its own name; there is no list to join for open-source apps.
- The text of Anthropic's paused 2026 Agent SDK billing change (Wayback Machine blocked my requests).
- Whether Anthropic has ever acted against an account for using a third-party client with plan OAuth. I found only request-level rejections reported in community issues.
- Whether "ordinary, individual usage" covers many parallel workers on a server. Neither vendor defines it.
- Whether OpenCode lets an embedding host set the app name sent to OpenAI, and why OpenCode dropped direct Claude OAuth.
- No page date is shown on the Claude Code docs, the Codex docs or the Sign in with ChatGPT developer docs. I give the read date only.

### 9. Recommendations for the report

1. Treat the plan question as independent of the Rust decision. Neither TypeScript nor Rust changes what the terms allow.
2. For ChatGPT plans, move to Sign in with ChatGPT as the main plan path, send pi-gui's own product name as `agent_name_hint`, and give each host (desktop, server) its own host ID. Keep `openai-codex` only as a fallback.
3. For Claude plans, keep the path through the user's own `claude` binary, signed in by the user. Before shipping it widely, ask Anthropic for written approval (the Agent SDK note says "Unless previously approved"; the legal page lists a sales contact). Reconsider TASK-470's plan to retire the bridge in favour of pi's built-in Claude Pro/Max sign-in: by the published text that is the higher-risk path. This is a decision for the user.
4. In a Rust host, keep Claude in a Node runtime process (the bridge) at first, and do Sign in with ChatGPT natively in Rust.
5. On a headless server, sign Claude in with Claude Code's own commands on the server, and move ChatGPT credentials from the desktop over the encrypted relay. One server serves one plan holder.


---

# Section: Lifecycle

## The lifecycle as a moddable core (criterion #10)

Author: research helper "lifecycle", 2026-12-31. Repository state: worktree `task-442-1-rust-fe-b8df56`, HEAD `ac903c3f7`.

Tags used below:
- [measured]: I ran it. Machine, versions and command are given.
- [source]: a file path in the repository, or a URL with the date I read it (all URLs read 2026-12-31).
- [assumption]: my judgement or an estimate, not proven.

### 1. Answer in short

- **Make two contracts swappable, and only two: the task tracker and the code host (PRs and CI).** Both talk to an outside system that other teams already chose (Backlog.md, GitHub Issues, Jira; GitHub, GitLab). Both have real second implementations with the features the lifecycle needs.
- **Keep everything else a fixed opinion:** the stages, the gates, the roles, the change contract format (OpenSpec with one check per scenario), worker orchestration, edit guards, notifications and the card rules. These are the product. The code shows they are woven through the host, the renderer, the phone protocol and the Rust client core, and 777 scenarios assume them.
- **Users swap implementations under a fixed lifecycle. They do not design their own stages, gates or roles.** They do get settings: model and effort per role (already asked for in TASK-181), the existing "Ask me / Lead decides" decision policy, the check waiver and the Freeform opt-out.
- **There is a real need today for one step: a tracker seam.** Backlog.md 2.0 (released December 2026) removed its MCP server. The lifecycle depends on that server. I tested it: the current Backlog.md 2.1.1 breaks three things pi-gui uses (section 3). pi-gui is safe only because it pins Backlog.md 1.57.4. The fix is the same work as the first contract: pi-gui owns the tracker tools its agents see, and Backlog.md becomes one adapter behind them.
- **Do not build a general plugin system now**, not before the Rust rewrite, not with it. The lifecycle changes too fast: 429 commits in 26 days. Freezing interfaces now would freeze the wrong ones.
- **Do the formal lifecycle-to-host protocol as part of the headless host work (TASK-563).** A headless or Rust host must implement the same seams anyway. Write them down once, as a versioned, language-neutral message protocol. Contracts then come almost for free.

### 2. What exists today

#### 2.1 Size and shape [source]

| Part | Where | Size (non-test lines) |
| --- | --- | --- |
| Lifecycle plugin: tools, guards, gates, cards | `plugins/lifecycle/extensions/lifecycle.ts` | 2,957 |
| Lifecycle helpers | `plugins/lifecycle/src/*.ts` (33 files) | about 4,400 |
| Role prompts | `plugins/lifecycle/prompts/*.md` (15 files) | 433 |
| Role table | `plugins/lifecycle/roles.json` | 12 |
| Plugin total (src, extensions, prompts, bin, roles) | `plugins/lifecycle` | 8,058 |
| Plugin tests | `plugins/lifecycle/test` (58 files) | 16,189 |
| Epic workflows | `apps/desktop/electron/workflows` | 2,057 |
| Merge queue | `apps/desktop/electron/merge-queue` | 972 |
| Pull requests | `apps/desktop/electron/pull-requests` | 511 |
| Backlog reader for the host | `apps/desktop/electron/platform/backlog` | 407 |

Specs [source: `openspec/specs`]: 36 of the 153 capabilities are about the lifecycle (task-stages, design-gate, build-gate, review-gate, role-models, role-instructions, epic-workflow, merge-queue, user-questions, lead-decisions, backlog-*, task-*, and others). They hold 441 of 1,441 requirements and 777 of 2,424 scenarios.

Churn [source: `git log -- plugins/lifecycle`]: the plugin was added on 2026-12-05. It has had 429 commits since. `extensions/lifecycle.ts` alone had 229 commits, `prompts/lead.md` 82, `src/gates.ts` 29. Only `src/stages.ts` is stable (2 commits).

#### 2.2 Corrections to the task text

- `bin/check-specs.mjs` no longer exists. It is now `plugins/lifecycle/bin/check.mjs`, which runs one named test. [source]
- The task says these contracts are "hard-wired in plugins/lifecycle". That is only half true. **Epic workflows, the merge queue, worker thread creation, card routing to the workflow thread and the phone, and the backlog viewer live in the host** (Electron main): `apps/desktop/electron/workflows`, `merge-queue`, `orchestration`, `platform/backlog`, `remote/phone-questions.ts`. [source]
- `src/notifications.ts` is 11 lines. It only mutes worker threads. Notification delivery lives in the host (`platform/thread-notifier.ts`). [source]
- "Backlog.md through its MCP server" is true for the pinned version 1.57.4 (`apps/desktop/bundled-tools/package.json`). Upstream removed that server in Backlog.md 2.0 (section 3). [source]

#### 2.3 The lifecycle and the host are one system today

The lifecycle runs as a pi extension inside each runtime process. Its host half runs in Electron main. The real contract between them is spread over six channels [source]:

1. **15 string events on pi's event bus**, some with a reply callback inside the payload. Examples: `pi-gui:decision-policy`, `pi-gui:merge-queue-join`, `pi-gui:task-done`, `pi-gui:shared-mcp-server`, `pi-gui:pull-requests`, `pi-gui:parent-command`. They are declared in `apps/desktop/electron/orchestration/orchestration-runtime.ts`.
2. **Two slash commands** that the host runs inside the lead: `/lifecycle-merge-check` and `/lifecycle-merge-queue-left` (`extensions/lifecycle.ts`).
3. **The task state file** `.pi-gui/bundled-plugins/lifecycle/state.json`. The host watches and reads it directly (`workbench/task-state-watcher.ts`, `main.ts`, `workflows/app-store-workflows.ts`, `merge-queue` through `taskOf`).
4. **The thread title format** `[Stage] TASK-77: name`. The sidebar and the phone parse it back (`apps/desktop/contracts/stage-title.ts`).
5. **28 direct TypeScript imports from 22 host and renderer files into plugin internals.** Examples: `parseBrief` and `roles.json` in `orchestration/thread-default.ts`, `readState` in `main.ts`, `checksArgs` and `readPr` in `merge-queue/merge-queue-owner.ts`, `DESIGN_APPROVAL_TITLE_PREFIX` in the renderer's `workflow-board.tsx`.
6. **Card option conventions** passed through `ctx.ui.select` and `confirm`: `decisionType`, `quickAnswer`, `tabs`, `askUser`, `onAgentAnswer`, which `packages/pi-sdk-driver/src/session-supervisor.ts` understands.

The host also has three typed seams that are already close to contracts: `OrchestrationRuntimeBridge` (`orchestration/orchestration-runtime.ts`), `WorkflowRuntimeBridge` (`workflows/workflow-runtime.ts`) and `MergeQueueHost` with its `GhRunner` (`merge-queue/merge-queue-owner.ts`).

What this means: a "moddable core" first needs channels 1 to 6 written down as one interface. That is the same work a headless host (TASK-563) needs. Swapping implementations is a small step after that, not before.

### 3. A measured reason for a tracker seam today

[measured] Machine: MacBookPro, Apple T6000 (M1 Pro/Max class), macOS Darwin 27.0.0 arm64. Node v26.4.0. Backlog.md 1.57.4 and 2.1.1 from npm (darwin-arm64 binaries), installed in the scratch folder. One run each. These were functional checks, not timings, so the load average (437 / 474 / 426 at 12:47) does not affect the result. Commands were: `backlog init demo --defaults --integration-mode none`, `backlog task create`, `backlog task list --json`, `backlog task view 1 --json`, `backlog config get statuses`, and an MCP `initialize` request piped into `backlog mcp start`. Each ran in a new git repository with its own HOME.

| What pi-gui uses | Where | 1.57.4 (pinned) | 2.1.1 (current upstream) |
| --- | --- | --- | --- |
| `backlog mcp start`, the tools `mcp__backlog__task_view` and `task_edit`, and the prompts that tell agents to use `task_create` and others | `extensions/lifecycle.ts` `registerBacklog`, `src/backlog.ts` `finishBacklogTask`, `prompts/backlog.md` | Works: answers `initialize` | **Exits 1**: "The Backlog.md MCP server is no longer supported. Agents now use the backlog CLI" |
| `backlog init ... --integration-mode none` | `src/backlog.ts` `setUpBacklog` (the `backlog_init` tool) | Works | **Fails**: "unknown option '--integration-mode'" |
| `task list --json` and `task view --json`, which must have `schemaVersion` 1 | `platform/backlog/backlog-cli.ts`, `contracts/backlog.ts` `BACKLOG_SCHEMA_VERSION = 1`. The backlog viewer and the epic workflow planner use it. | schemaVersion 1 | **schemaVersion 3**: the app would reject it |

[source] The upstream note says: "Backlog.md 2.0 removes the Model Context Protocol (MCP) server ... The old `backlog mcp start` command now prints a removal notice and exits." (https://raw.githubusercontent.com/MrLesk/Backlog.md/main/MIGRATING-TO-2.0.md). npm shows 2.1.1 published 2026-12-27 (https://registry.npmjs.org/backlog.md).

Two more facts point the same way [source]:
- The tracker already has two separate paths. The lifecycle and the agents use the MCP tools. The host (backlog viewer, epic planner) runs the CLI with `--json`. Each needs its own fix for 2.x.
- The ID format exists in three slightly different regexes: `plugins/lifecycle/src/roles.ts` (`/^[A-Za-z]+-\d+(\.\d+)*$/`), `apps/desktop/contracts/backlog.ts` (`/^[A-Za-z][A-Za-z0-9]*-\d+(\.\d+)*$/`) and `apps/desktop/contracts/stage-title.ts`. TASK-328 (In Progress) already asks for a pi-gui-owned tool to change a task's parent, because Backlog.md has none.

Nothing breaks for the user today, because of the pin. It breaks the day pi-gui upgrades Backlog.md, or when a user's own `backlog` on PATH is 2.x and the bundled tools are missing (`bundled-tools.ts` falls back to PATH).

### 4. Each candidate contract

| Candidate | Hard-wired today in | Second real implementation? | Verdict |
| --- | --- | --- | --- |
| Task tracker | `src/backlog.ts`, `extensions/lifecycle.ts` (`registerBacklog`, `backlog_init`, the backlog card in `set_stage`), `prompts/backlog.md`, `lead-backlog.md`, `out-of-scope.md`, `src/roles.ts` (`parseBacklogTask`), host `platform/backlog/*`, `workflows/*` (`loadBacklog`), `contracts/backlog.ts`, `contracts/stage-title.ts` | Yes. GitHub Issues has sub-issues, blocked-by dependencies and ordering. Jira and Linear have hosted MCP servers. | **Swappable. Build the seam first.** |
| Code host, PRs, CI | `src/gates.ts` (`pushedState`, `reviewEntry`, `monitorEntry`, `merged`, `closable`, all through `gh pr view`), `src/push-guard.ts`, `src/merge-ready.ts` (GitHub GraphQL for required checks), host `merge-queue/*`, `pull-requests/pull-request-owner.ts`, prompts (`gh pr create --draft`, `gh pr ready`, `gh pr merge --match-head-commit`) | Plausible: GitLab has draft merge requests, pipelines and merge by SHA. No user has asked for it (backlog search for GitLab, Bitbucket, Gitea found only prior-art notes in TASK-143). | **Swappable later.** Put the gh calls behind one internal interface now (cheap). Write a second adapter only when a user needs it. |
| Change contract format | `src/spec.ts` (parses OpenSpec delta specs and the `## Scenario checks` section of `tasks.md`), `src/gates.ts` (`openspec validate --strict`), `src/design-changes.ts`, `src/amend.ts`, `src/gate-agent.ts` checklists, the 7 bundled `openspec-*` skills, `prompts/always.md` rule 2 | Other formats exist (Gherkin, spec-kit style). But the product's rule "every scenario has a command that fails when the behaviour is wrong" is a pi-gui addition on top of OpenSpec. It is the core of the build, review and monitor gates. | **Fixed opinion.** Keep it in one module for internal clarity. Do not offer it to users. |
| Stages and gates | `src/stages.ts`, `src/gates.ts`, `set_stage` in `extensions/lifecycle.ts`; outside the plugin: `contracts/stage-title.ts` (labels), `crates/pi-client-core/src/thread_marks.rs` (`is_finished_stage`), `merge-queue-owner.ts` (`stage === "monitor"`), `workflows/task-progress-owner.ts`, `workflows/workflow-scheduler.ts` (`done`, `closed`), `contracts/lead-decisions.ts` (decision types tied to stages) | Jira proves configurable workflows can be built. Nothing in this repository needs them. | **Fixed opinion.** Reject user-defined stages. |
| Roles, prompts, models, efforts | `src/roles.ts` (`ROLES` constant), `roles.json`, `prompts/*.md`, `src/workers.ts` (one thread per role), `src/guard.ts` (edit rights per role); host: `orchestration/thread-default.ts` imports `roles.json`, `contracts/task-threads.ts` copies the labels, `turn-gate/turn-gate.ts` copies `parseBrief` | Different models per role: yes, and requested (TASK-181, TASK-470.9). A different set of roles: no evidence of need. | **Role set and prompts fixed. Model and effort per role are user settings**, not a contract. |
| Worker orchestration | Host: `workflows/*` (dependency graph, concurrency 3), `merge-queue/*`, `orchestration/*` (child threads, silence watch); plugin: `src/workers.ts`, `create_child_thread` guard | Where workers run (this Mac or a server) will have a second implementation through TASK-563. That is host placement, not lifecycle policy. | **Fixed opinion.** Placement belongs to the host design (criterion #11), not to a lifecycle plugin. |
| Edit guards, notifications, questions | `src/guard.ts`, `src/push-guard.ts`, host `extensions/git-force-guard.ts`, `src/notifications.ts`, `src/ask.ts`, `src/decisions.ts`, `ask_user` tool, host card routing (`workflows/app-store-workflows.ts`, `remote/phone-questions.ts`) | Guards are safety rules: one correct version. Cards already have two surfaces, desktop and phone, through the remote protocol. | **Fixed opinion.** The surface (desktop, phone, maybe chat later) is a host concern. The decision policy is already a user setting. |

#### 4.1 Why the stages, gates and roles stay fixed

- **They are the product.** Requirement 1 of the target product is "an opinionated harness: the app decides how agents work". [source: task text]
- **They cross every layer.** Stage names appear in the host, the renderer contracts, the Rust client core and the phone's protocol (section 4 table). Decision types such as `understanding`, `design`, `merge` and `done` are tied to stages and shown as rows in Settings. The lead prompt is organised by stage (`prompts/lead.md`, 185 lines). [source]
- **Testing cost.** 777 scenarios describe this one lifecycle. Every user-defined stage graph would be a new, untested product. [assumption: no way to test arbitrary graphs with the current Playwright and node tests]
- **Jira shows the price.** Jira lets admins define statuses and transitions with conditions, validators and post functions, grouped in workflow schemes per project and work type. [source: https://support.atlassian.com/jira-cloud-administration/docs/work-with-issue-workflows/ and https://support.atlassian.com/jira-cloud-administration/docs/configure-advanced-issue-workflows/]. That flexibility needs an administrator and gives up a shared process. pi-gui's value is the shared process. [assumption]
- **There is already an opt-out.** A Freeform thread runs without the lifecycle (`src/freeform.ts`). Users who want another process can use it.

What could later become configurable without breaking the spine [assumption]: extra script checks added to a gate (for example "run my lint before pr"). The repository's own rules already do this through `AGENTS.md`. There is no evidence this needs a contract.

### 5. Interfaces for the two swappable contracts

Both are written as message protocols with JSON Schema, not as TypeScript classes. That keeps them language-neutral (section 8). The TypeScript below is shorthand for the schema.

#### 5.1 Task tracker, contract `tracker/1`

Data model:

```ts
type ItemId = string; // native form: "TASK-77", "owner/repo#123", "PROJ-42"

interface TrackerItem {
  id: ItemId;
  title: string;
  status: "todo" | "in_progress" | "done" | "dropped"; // the lifecycle's view
  nativeStatus: string;                                 // the tracker's own word, shown as is
  description?: string;
  acceptanceCriteria: { text: string; checked: boolean }[];
  parent?: ItemId;
  dependencies: ItemId[];   // "waits on"
  ordinal?: number;         // order inside a parent, used by epic workflows
  labels: string[];
  url?: string;
  updatedAt?: string;
}

interface TrackerCapabilities {
  parent: boolean;
  changeParent: boolean;     // Backlog.md 1.57.4: false (TASK-328)
  dependencies: boolean;
  ordinal: boolean;
  acceptanceCriteria: "structured" | "checklist" | "none";
  localFiles: boolean;       // files in the repository, committed by the tracker
  idPattern: string;         // one regex, replaces the three copies
}
```

Operations (host to adapter): `initialize {project} -> {capabilities, displayName}`, `detect -> ready | absent | needs-sign-in`, `setUp` (optional), `list {filter}`, `get {id}`, `create {draft}`, `update {id, patch}` (status, notesAppend, finalSummary, parent, dependencies), `search {query}`, `watch` (optional).

Events (adapter to host): `tracker/changed {project}`. The host turns it into the existing backlog view refresh.

Lifecycle uses, all inside pi-gui, never by the agent:
- `set_stage` with `backlog_task`: validate the ID with `idPattern`, then `get`.
- Entering done: `update` with status done and a final summary, or a note when the task is closed. This replaces `finishBacklogTask`.
- `propose_epic_plan`: `list {parent}` for subtasks, dependencies and ordinal. This replaces `WorkflowRuntimeBridge.loadBacklog`.

Tools shown to agents (owned by pi-gui, the same names for every tracker, so prompts do not change): `task_list`, `task_view`, `task_create`, `task_edit`, `task_search`, plus `task_set_parent` when `changeParent` is true. The adapter adds one short guide text (for example how to write acceptance criteria), shown in the backlog prompt section. These keep today's names, so `prompts/backlog.md` and `lead.md` stay nearly as they are.

Errors: `{kind, message, retryable}` with `kind` one of `not-set-up`, `needs-sign-in`, `not-found`, `unsupported` (capability missing), `conflict` (changed meanwhile), `unavailable` (CLI missing, network), `schema` (tool printed something unexpected). These are the four `BacklogErrorKind` values that exist today in `contracts/backlog.ts`, plus three.

Rule: a missing capability degrades in a known way, never silently. Example: with `ordinal: false`, epic workflows order subtasks by ID and the plan card says so.

#### 5.2 Code host, contract `codehost/1`

```ts
interface ChangeRequest {
  number: number; url: string;
  state: "open" | "merged" | "closed";
  draft: boolean; base: string; headSha: string;
}
// ChecksOutcome is the existing type in plugins/lifecycle/src/merge-ready.ts:
// result passed | failed | pending, failed[], total, done, missing[], unfinished[]
```

Operations: `detect {repo} -> {repository, defaultBase} | needs-sign-in`, `changeRequestFor {branch}`, `checks {number}` (required checks only), `baseTip {base}`, `merge {number, matchHeadSha}` (merge commit only, the repository's rule 7), `setDraft {number, draft}`.

Events: `codehost/changed {repository, number}` (optional; polling stays the default, as in the merge queue today).

Agent tools: none at first. The prompts keep shell commands, and the adapter supplies a small text block with its commands (`gh pr create --draft` or `glab mr create --draft`). Merging stays a host action that the merge queue triggers. [assumption: moving merge into a pi-gui tool is safer, but that is a separate decision]

Errors: as for the tracker, plus `checks-unreadable`, which gates already treat as "not passed" (`src/gates.ts`).

### 6. One plugin manifest and a worked example

#### 6.1 Manifest

A product-level manifest. It never mentions pi, and Settings shows `displayName` under "Task tracker".

```json
{
  "id": "github-issues",
  "displayName": "GitHub Issues",
  "version": "0.1.0",
  "implements": { "tracker": "1" },
  "requires": { "commands": ["gh"], "signIn": "github" },
  "contributes": {
    "guide": "./guide.md",
    "skills": [],
    "mcpServers": []
  },
  "entry": { "kind": "process", "command": ["node", "./dist/server.js"], "protocol": "pi-gui-contract/1" }
}
```

The built-in Backlog.md adapter has the same manifest with `"entry": { "kind": "builtin" }` and `"requires": { "commands": ["backlog"] }`.

Choice per project, committed so every clone agrees [assumption: file name to be decided]:

```json
// .pi-gui/project.json
{ "tracker": "github-issues", "codeHost": "github" }
```

Without the file, pi-gui detects: `backlog/config.yml` present means Backlog.md, as `hasBacklog` does today.

#### 6.2 Worked example: GitHub Issues next to Backlog.md

| Operation | Backlog.md adapter | GitHub Issues adapter |
| --- | --- | --- |
| ID | `TASK-77`, `TASK-87.1` | `owner/repo#123` (`#123` inside the repository) |
| Status | Configured statuses, last one means done (`backlog config get statuses`) | open or closed with a reason (completed, not planned). "In progress" needs a label or a Projects field: a mapping the user sets once |
| Acceptance criteria | Structured AC list | Task-list checkboxes in the body (`checklist`) |
| Parent and subtasks | `parent_task_id`; changing it is missing in 1.57.4 | Sub-issues: get, add, remove, reprioritise (github-mcp-server `issue_read` `get_sub_issues`, `sub_issue_write`) |
| Dependencies | `dependencies` field | Issue dependencies, "blocked by" and "blocking" (GitHub docs, available on Free, Pro, Team and Enterprise Cloud) |
| Order inside a parent | `ordinal` | Sub-issue order (`after_id` or `before_id`) |
| Done at the end of a task | `task edit --status Done --final-summary` | Close as completed with a comment linking the PR |
| Change events | File watcher on `backlog/` (exists in `backlog-owner.ts`) | Polling, or none |
| Files in the repository | Yes, committed in the primary checkout | No |

Sources for the GitHub column: https://raw.githubusercontent.com/github/github-mcp-server/main/README.md and https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-issue-dependencies.

What has to change in the host for this to work [source]: the three ID regexes become one `idPattern` from the active adapter. `contracts/stage-title.ts` parses `[Stage] <ID>: title` with a Backlog-style ID, so a title with `owner/repo#123` would not show its badge. The sidebar's "backlog task" chip and the phone protocol carry the ID as a string and need no schema change. [assumption for the phone: I did not trace every Rust use]

An epic workflow over GitHub Issues fits: it needs a parent, subtasks, "waits on" edges and an order, and GitHub has all four. [source: as above; not tested end to end]

### 7. How the user configures it, and one product identity

Recommendation: **swap implementations under a fixed lifecycle.**

| What | Who sets it | Where |
| --- | --- | --- |
| Task tracker (Backlog.md, GitHub Issues, ...) | User, per project | Project settings; detected by default |
| Code host (GitHub first) | Detected from the remote | Project settings |
| Model and effort per role | User, app-wide, maybe per project | Settings (TASK-181) |
| Who decides each decision type | User, per thread (exists) | "Ask me / Lead decides" |
| Skip local tests | User, per task (exists) | `waive_checks` card |
| No lifecycle | User, per thread (exists) | Freeform |
| Stages, gates, roles, prompts, change format, guards | The product | Not configurable |

One product identity holds when these rules hold [assumption, drawn from the prior art below]:
- An adapter supplies data and actions. It never adds stages, roles, cards, tools with new names, or UI. The host draws everything, as VS Code draws every contribution point itself.
- Settings speaks in product words: "Task tracker: GitHub Issues". Never "pi extension" or "MCP server". This is already the rule for the lifecycle itself (`openspec/specs/bundled-lifecycle`: one row "Task lifecycle" under "Built-in tools").
- Agents see the same tool names whatever the tracker. Only the guide text differs.
- The built-in adapters (Backlog.md, GitHub) ship inside the app. Third-party adapters are a later decision, if ever.

### 8. Prior art: what to copy and what to avoid

| System | What it does (source) | Copy | Avoid |
| --- | --- | --- | --- |
| VS Code contribution points | "a set of JSON declarations that you make in the contributes field of the package.json"; an extension "becomes activated when the Activation Event happens" (https://code.visualstudio.com/api/references/contribution-points, https://code.visualstudio.com/api/references/activation-events) | A declarative manifest the host reads without running code. The host draws all UI. Lazy start. | The very wide surface: dozens of contribution points, each one a compatibility promise forever. |
| Backstage backend | Plugins offer "extension points"; "modules" installed next to the plugin implement them; "it is however often better to export multiple extension points with few methods, rather than few extension points with many methods" (https://backstage.io/docs/backend-system/architecture/extension-points) | The lifecycle owns its two extension points. Adapters are modules. Keep each interface narrow. | Extension points for everything. |
| Terraform providers | Core talks to providers over RPC; providers "are executed as a separate process"; "a versioned interface", major versions 5 and 6 (https://developer.hashicorp.com/terraform/plugin/how-terraform-works, https://developer.hashicorp.com/terraform/plugin/terraform-plugin-protocol) | Version the protocol from day one. Run third-party code out of process. | A registry and distribution system before anyone needs it. |
| Jira workflows | Statuses and transitions; triggers, conditions, validators, post functions; workflow schemes (Atlassian links in section 4.1) | The words help inside the code: a gate is a condition plus validators; leaving a stage has post actions. | Letting users build their own workflows. That is the opposite of an opinionated harness. |
| LSP | "Not every language server can support all features ... LSP therefore provides 'capabilities'"; "Clients should ignore server capabilities they don't understand" (https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/) | Capability negotiation at start, as in `TrackerCapabilities`. Known degradation when a capability is missing. | |
| MCP | Version and capability negotiation at start; "takes some inspiration from the Language Server Protocol"; tools may declare an `outputSchema`; "clients MUST consider tool annotations to be untrusted unless they come from trusted servers" (https://modelcontextprotocol.io/specification/2025-06-18, .../basic/lifecycle, .../server/tools) | MCP could carry the contract: an adapter is an MCP server with a fixed, pi-gui-defined tool set and output schemas. pi-gui already runs an MCP hub. | Treating some tool's own agent interface as the contract. Backlog.md just removed its MCP server, and the GitHub server renames and merges tools (`issue_read`, `issue_write`). pi-gui must own the contract and adapt to the tool. |

### 9. Timing, language, effort, risks

#### 9.1 Before, with or without a Rust rewrite

- **Tracker seam: now, in TypeScript, independent of Rust.** It is needed either way (section 3). It removes a duplicate path (MCP tools in the plugin, CLI in the host). If the host later moves to Rust, it calls the same contract.
- **Lifecycle-to-host protocol: with the host work (TASK-563), whichever language that host uses.** The six channels in section 2.3 are what a headless host must provide. Write them once as versioned JSON messages. The repository already does this for the phone: `crates/pi-remote-protocol` generates TypeScript types (`generated/pi-remote-protocol.ts`). The same pattern fits.
- **Code host seam: with the protocol work**, as an internal interface with one GitHub adapter. The merge queue already has `MergeQueueHost` and `GhRunner`, so it is half done.
- **A general plugin system (third-party adapters, loading, trust, a settings UI): not now, and not as part of the rewrite.** Revisit when a user needs a second tracker or code host. [assumption: no such request exists; backlog search found none]

#### 9.2 Can it be language-neutral?

Yes, if the contract is a message protocol (JSON-RPC or an MCP tool profile, with JSON Schema), not a TypeScript interface. Built-in adapters can still run in process: in TypeScript today, and in Rust or in a Node side process later. Only third-party adapters need a separate process. The lifecycle logic itself (gates, prompts, guards) is not language-neutral today. It is a pi extension that runs inside pi's runtime process and uses pi's hooks (`tool_call`, `before_agent_start`, `context`). Whatever host is chosen, as long as pi stays the agent runtime, that part stays TypeScript. [source: `extensions/lifecycle.ts`, `docs/architecture.md`]

#### 9.3 Effort

Unit: **agent-team days**. One agent-team day is one calendar day of this repository's normal way of working: agent threads under the lifecycle write the code, and the one user approves the cards. Basis from git history [source]:
- The merge queue's first commit (`168eba5af`, 2026-12-26) added 2,264 lines in 28 files. Its PR #261 merged the same day. Two review rounds and follow-ups ran over 2026-12-26 to 2026-12-28.
- The epic workflow's first commit (`85fca0140`, 2026-12-09) added 789 lines. Work on `workflows/` continued on 11 days up to 2026-12-21.
- The whole plugin (8,058 lines plus 16,189 test lines) grew in 26 days.

I found no basis for human engineer time in this repository. [assumption: a human team would need several times longer; I give no number]

| Step | Scope | Estimate |
| --- | --- | --- |
| Tracker seam with the Backlog.md adapter | One `tracker/1` contract; pi-gui-owned `task_*` tools; Backlog.md CLI adapter that reads schemaVersion 1 and 3; drop `backlog mcp start`; fix `setUpBacklog` for 2.x; one `idPattern`; move `finishBacklogTask` and the epic planner onto it; update specs backlog-setup, backlog-task-close, backlog-task-link, backlog-viewer, project-backlog, sidebar-backlog-task, parts of epic-workflow | 3 to 6 |
| GitHub Issues adapter | Status mapping set up once, sub-issues, dependencies, ID in titles and sidebar, sign-in through `gh` | 4 to 8 more |
| Code host seam, GitHub only | Put the `gh` calls in `gates.ts`, `push-guard.ts`, `merge-ready.ts`, `merge-queue/*`, `pull-request-owner.ts` behind `codehost/1` | 4 to 8 |
| GitLab adapter | Draft MRs, pipelines as required checks, merge by SHA, merge queue update steps | 10 to 20 more, only on demand |
| Written lifecycle-to-host protocol | Replace channels 1 to 6 with one versioned message set; remove the 28 cross-imports | 5 to 10, shared with TASK-563 |
| General plugin system | Manifest loading, versioning, trust, settings UI, conformance test kit | 20 to 40, not recommended now |

All estimates are [assumption], scaled from the history above.

#### 9.4 Risks

- **Freezing too early.** 429 plugin commits in 26 days. A public contract now would slow every lifecycle change. Mitigation: keep contracts internal and versioned. Publish nothing to third parties.
- **Lowest common denominator.** GitHub Issues has no structured acceptance criteria. Jira workflows differ per company. Mitigation: capabilities with known degradation, and the lifecycle keeps its own state in `state.json`, not in the tracker.
- **Test matrix.** Each adapter needs a conformance suite (the same scenarios run against each adapter), and tests against live services cost sign-ins. Mitigation: one recorded-fixture suite per contract; live tests only on demand.
- **Prompt drift.** Prompts name tools and commands. Mitigation: stable pi-gui tool names, plus adapter guide text only.
- **Security.** A third-party adapter runs with the user's credentials and sees task text. MCP itself says annotations from untrusted servers must not be trusted. Mitigation: built-in adapters only, until there is a review and trust model.
- **Identity.** Each adapter adds Settings text and error messages. Mitigation: the rules in section 7.

#### 9.5 Smallest first step with a real need today

**Make pi-gui own the tracker tools its agents use, with Backlog.md behind a `tracker/1` adapter that works with both 1.x and 2.x.** The need is concrete: the current upstream Backlog.md breaks pi-gui's MCP registration, `backlog_init`, the backlog viewer and the epic planner (measured, section 3), and TASK-328 already needs a tool Backlog.md lacks. It proves the contract shape with no second tracker. After it, a GitHub Issues adapter is an add-on, not a redesign.

There is no comparable need today for the code host, stages, roles or orchestration contracts.

### 10. What I could not find out or did not test

- I did not build or run pi-gui. All code claims come from reading the source at HEAD `ac903c3f7`.
- I did not test the GitHub Issues mapping end to end. I did not check whether `gh` covers sub-issues and dependencies without the REST or GraphQL API. The docs page mentions "Managing issue dependencies with GitHub CLI", but I did not try it.
- I did not check whether Backlog.md 2.x CLI output (schemaVersion 3) has every field the host's parser needs. I only saw that the version differs, so the current parser rejects it.
- I did not check whether `backlog agent-instructions` (the 2.x replacement for MCP guidance) suits pi-gui's prompts.
- Linear's workflow docs render in the browser, so I could not read them with curl. I make no claim about Linear.
- I did not trace every use of the backlog ID and stage label in the iOS app and the Rust crates. I found `is_finished_stage` in `crates/pi-client-core/src/thread_marks.rs` and role labels in tests of `pi-remote-core`.
- The effort numbers come from this repository's history with agent threads. They do not transfer to a human team.
- I did not ask the user whether they want a second tracker or code host. The backlog shows no such request. TASK-244 mentions "Jira/other issue keys" only as linked tickets to show.

### Sources

Repository files (worktree `task-442-1-rust-fe-b8df56`, HEAD `ac903c3f7`): `plugins/lifecycle/**`, `apps/desktop/electron/{workflows,merge-queue,pull-requests,orchestration,platform/backlog,workbench/task-state-watcher.ts,bundled-tools.ts,extensions/lifecycle-builtin.ts}`, `apps/desktop/contracts/{backlog.ts,stage-title.ts,task-threads.ts,lead-decisions.ts}`, `apps/desktop/bundled-tools/package.json`, `crates/pi-client-core/src/thread_marks.rs`, `openspec/specs/*`, `docs/architecture.md`, backlog tasks TASK-181, TASK-328, TASK-470.9, TASK-244, TASK-143.

URLs, all read 2026-12-31:
- https://raw.githubusercontent.com/MrLesk/Backlog.md/main/MIGRATING-TO-2.0.md
- https://registry.npmjs.org/backlog.md
- https://raw.githubusercontent.com/github/github-mcp-server/main/README.md
- https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-issue-dependencies
- https://www.atlassian.com/platform/remote-mcp-server
- https://code.visualstudio.com/api/references/contribution-points
- https://code.visualstudio.com/api/references/activation-events
- https://backstage.io/docs/backend-system/architecture/extension-points
- https://developer.hashicorp.com/terraform/plugin/how-terraform-works
- https://developer.hashicorp.com/terraform/plugin/terraform-plugin-protocol
- https://support.atlassian.com/jira-cloud-administration/docs/work-with-issue-workflows/
- https://support.atlassian.com/jira-cloud-administration/docs/configure-advanced-issue-workflows/
- https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/
- https://modelcontextprotocol.io/specification/2025-06-18
- https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle
- https://modelcontextprotocol.io/specification/2025-06-18/server/tools

Spike files: `spike-backlog/` and `src/` (downloaded pages) in this helper's scratch folder.
