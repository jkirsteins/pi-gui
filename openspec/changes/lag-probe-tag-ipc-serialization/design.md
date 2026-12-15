## Context

The main probe (`apps/desktop/electron/diagnostics/lag-probe-core.ts`) finds blocks with a 50 ms timer. A block's untagged time is its delay minus the self time of the sections in its tick window. Today `wrapIpcRegistrar` times the synchronous part of each `ipcMain.handle` handler as `ipc:<channel>`. Work that runs after the handler's first `await`, and work that Electron does around the handler, is untagged.

In the TASK-281.39 real-use recording, main was busy about 31% of a 60 s native sample while the user typed. About 38% of that busy time was in V8 `ValueSerializer` and about 26% in `ValueDeserializer`. None of it was tagged. This change finds out where that time comes from, and tags what it can.

## Spikes

All spikes ran on this machine (10 cores, macOS, load average 36 to 41 from other agents) with Electron 37.10.3, the version the app uses. The spike apps lived in `/tmp/t281-41-spike`, never in this worktree. Electron came from the cached `electron-v37.10.3-darwin-arm64.zip`.

### S1. Where the serializer time sits in the real-use sample

`~/Downloads/lag-results/task-281-39-real-use/main.sample.txt` is a macOS `sample` of main at 1 ms. Electron Framework is stripped, so the names are wrong, but the offsets inside each function are exact. The spike app uses the same Electron build. I ran each IPC path alone in the spike app under `sample`, and matched the call chain offsets.

| Call chain (leaf first)                                                                      | What it is in the spike                         | Real-use samples (main thread) |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------ |
| `ValueDeserializer::ReadValue +276` <- `node::worker::Message::Deserialize +1200`            | `structuredClone` in JS, decode half            | 2993                           |
| `ValueSerializer::WriteValue +232` <- `node::worker::Message::Serialize +260`                | `structuredClone` in JS, encode half            | 2157                           |
| `ValueSerializer::WriteValue +232` <- `xDestroy +41144` <- `+40888` <- `+11940`              | invoke reply encode (`_replyChannel.sendReply`) | 2117                           |
| `ValueSerializer::WriteValue +232` <- `xDestroy +41144` <- `+40888` <- `~AsyncWrap +476272`  | `webContents.send` encode                       | 2                              |
| `ValueDeserializer::ReadValue +276` <- `xDestroy +41988` <- `+41816` <- `~AsyncWrap +265256` | utility process message decode                  | 5                              |
| `ValueDeserializer::ReadValue +276` <- `xDestroy +41988` <- `+41816` <- `GetNodeId +98984`   | renderer -> main message decode                 | 0                              |

Main was busy for about 11,500 of the 37,220 samples. So:

- `structuredClone` in our code: 5150 samples, about 45% of busy time.
- Invoke reply encode: 2117 samples, about 18% of busy time.
- `webContents.send` encode: 0%. The `state.push` section already covers it.
- Decode of incoming messages: 5 samples from runtime processes (0.04%), 0 from the renderer.

So the "26% ValueDeserializer" of TASK-281.39 is the decode half of `structuredClone`. It is not decoding of incoming IPC.

These shares come from the TASK-281.39 sample. It was recorded before commit 64d05be5, which drops orchestration child records from IPC replies. On current jk these costs are much smaller. TASK-281.40 measured current jk on a read-only copy of the user's data (231 workspaces, 861 threads, 1.8 MB of state): about 4 ms per full-state reply for the clone and about 2 ms for the encode. No reply caused a renderer block of 50 ms or more (TASK-281.40 notes, `~/Downloads/lag-results/task-281-40-measure/`). The tags are still the right scope: they let the TASK-281.43 re-measure see these costs, whatever their size.

The clone that matters is `copyStateSharingChildren` (`apps/desktop/electron/application/app-store-utils.ts`). It deep-copies the whole app state except the orchestration children. About 20 async store methods return it after an `await`, among them `updateComposerDraft`, `selectSessionFast`, `getState` and `refreshStateNow`. No section covers it. The other `structuredClone` calls in main copy small parts (`workspaces`, a template).

### S2. Invoke reply encode can be timed directly

Electron 37 bundles `lib/browser/ipc-dispatch.ts` in its framework. I read it from the binary. The `-ipc-invoke` listener does:

```js
const handler = ipcMain._invokeHandlers.get(channel);
try {
  result = await Promise.resolve(handler(event, ...args));
  event._replyChannel.sendReply({ result });
} catch (error) {
  event._replyChannel.sendReply({ error: error.toString() });
}
```

`sendReply` encodes the reply synchronously. Our `ipcMain.handle` wrapper gets the same `event`. So it can replace `event._replyChannel.sendReply` on that one event with a function that calls the original inside a section. Measured in the spike, with payloads of items shaped as in the e2e test:

| Items   | Serialized size | `sendReply` time | `v8.serialize` of the same value |
| ------- | --------------- | ---------------- | -------------------------------- |
| 20,000  | 2.9 MB          | 17 ms            | 11 ms                            |
| 80,000  | 11.8 MB         | 68 ms            | 48 ms                            |
| 200,000 | 29.8 MB         | 147 ms           | 136 ms                           |

- The renderer received the same value. A thrown error still reached the renderer as `Error invoking remote method 'pi-gui:ping': Error: lag probe test error`. `pi-gui:ping` was the spike app's own channel; the app's ping channel is `app:ping`.
- With a 50 ms tick and a 400,000-item reply (3 runs), the block was 227 to 237 ms, and the encode section covered 241 to 272 ms of it (the window clips it). Untagged time in that block was about 0. A 100,000-item reply (57 to 92 ms of encode) made no block in 2 of 3 runs, because the tick fell inside it. So the e2e test checks blocks with the large payload, and checks the size relation with summary totals.
- `event._replyChannel.sendReply` is an own property of the reply channel, a native function. `String(sendReply)` is `function sendReply() { [native code] }`. The probe-off scenario uses this.
- Overhead: 5000 small invokes, 3 rounds. Main thread CPU per invoke was 25 to 33 us without the wrapper and 25 to 26 us with it, so the difference is within noise. The wrapped `sendReply` itself took about 4 us per call, the native encode included. The wrapper adds one section call per invoke. At the probe's measured cost of about 300 ns per section, that is far under the 1% budget.

This uses `_replyChannel`, a private Electron field. If an Electron upgrade renames or removes it, the wrapper skips the event (see Decisions), so IPC keeps working. The e2e scenario "Invoke reply encoding is timed by channel" then fails. That test is what catches the break.

### S3. Incoming message decode has no hook

- Renderer -> main: Electron decodes `-ipc-invoke` and `-ipc-message` arguments in native code, then emits on the session. The first JS that runs gets the decoded arguments. In the spike, a 30 MB `send` stalled main for 201 ms before the session `emit` ran. A 30 MB `invoke` stalled it for 205 ms before the handler ran.
- Runtime process -> main: the utility process `message` event also gets an already decoded value. A 30 MB message stalled main for 133 ms.
- Two ways to estimate decode time exist. Both were rejected:
  - Gap attribution, a span from the probe's last JS activity to the listener start. It takes in idle time of up to one tick (50 ms) per message, and other native work such as input event forwarding. It would also inflate the summary totals.
  - Re-encoding the arguments with `v8.serialize` and timing that. It is about as costly as the decode it estimates, so the probe would double the stall it reports.
- In real use the decode is about 0% of main's busy time (S1), because the renderer and the runtimes send small messages. Decided with the user: decode is not tagged.

## Decisions

### Reply encode section

In `wrapIpcRegistrar` (`lag-probe-core.ts`), the `handle` wrapper first wraps the event's reply, then runs the handler as today:

```ts
registrar.handle = (channel, listener) =>
  handle(channel, (...args: unknown[]) => {
    timeReply(args[0], `ipc.encode:${channel}`, runner);
    return runner.section(
      `ipc:${channel}`,
      () => Reflect.apply(listener, undefined, args) as unknown,
    );
  });
```

```ts
/** Times Electron's encode of this invoke's reply, which runs after the handler's promise settles. */
function timeReply(event: unknown, tag: string, runner: LagSectionRunner): void {
  const reply = (event as { _replyChannel?: { sendReply?: unknown } } | null)?._replyChannel;
  const sendReply = reply?.sendReply;
  if (!reply || typeof sendReply !== "function") return;
  reply.sendReply = (value: unknown) =>
    runner.section(tag, () => Reflect.apply(sendReply, reply, [value]) as unknown);
}
```

- The guard is needed: unit tests call handlers with `{}` as the event, and a future Electron may drop the field. Without the field the reply is not timed, and nothing else changes.
- Electron calls `sendReply` in a later microtask, after the `ipc:<channel>` section has ended. So the two sections do not nest, and `ipc.encode:<channel>` self time is the encode alone.
- Error replies go through the same `sendReply`, so they are timed under the same tag.
- `wrapIpcRegistrar` runs only when the probe is on (`installLagProbeIpc` in `lag-probe-ipc.ts`). With the probe off, `ipcMain.handle` is Electron's own, and the reply channel is untouched.
- Tag count is bounded by the registered channels.

### State copy section

In `copyStateSharingChildren` (`app-store-utils.ts`), wrap the existing body in `section("state.copy", () => ...)`, with `section` from `../diagnostics/lag-probe-active`. `section` runs the function directly when the probe is off. Nothing else changes: not the copy, not its callers, not when it runs. `app-store-utils.ts` is used only in main, so the import adds nothing to other bundles.

### Report

`lag-report.ts` and `lag-compare.ts` list every tag by name and have no list of known tags. The new tags show up in the report and in the comparison with no change. Their existing tests cover this.

### Other work on jk

TASK-281.40 ended with no code change, so `copyStateSharingChildren` and its callers stay as they are. This change does not edit the callers or the handler return values in `register-desktop-ipc.ts`. The `state.copy` e2e check relies on `store.snapshot()` at window creation in `main.ts`, not on an IPC reply. The reply check uses `app:ping`. Before the pr stage, the implementer merges `jk` into the branch as routine and runs the checks again.

## Review bar

The checks prove:

- Through real Electron 37 IPC, the invoke reply encode is tagged `ipc.encode:<channel>`. The tagged time grows with payload size. In a block caused by a large reply, the tag holds at least half of the delay, so the time is no longer untagged.
- An error reply still reaches the renderer with its message, and its encode is timed under the same tag. A successful reply arrives whole.
- With the probe off, Electron's reply function is not replaced, and `copyStateSharingChildren` runs without a `state.copy` section.
- `copyStateSharingChildren` runs as `state.copy`, in the probe core and in the running app, and returns the same copy. The clone itself runs inside the section: the unit check gives the clone a known time on the fake clock and finds that time in `state.copy`.

Accepted risks, not checked:

- The exact tagged time against the true native cost. S2 measured it once against `v8.serialize`, and the e2e only checks that it grows with size.
- The probe-on overhead of the reply wrapper. S2 measured it once, and the existing report overhead line keeps showing it.
- Incoming message decode stays untagged (S3).
- Handlers registered on `webContents.ipc` instead of `ipcMain` are not wrapped. The app registers none.
- The TASK-281.43 re-measure and any fix of what the tags show.

## Risks

- The reply wrapper depends on Electron's private `event._replyChannel.sendReply`. An upgrade that changes it turns the tag off without breaking IPC. The e2e scenario then fails, which is the signal.
- The e2e test sends a 400,000-item reply (about 60 MB encoded). Main and the renderer each use a few hundred MB for a short time. The test drops the payload when it ends.
