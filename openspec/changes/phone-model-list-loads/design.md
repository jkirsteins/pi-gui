# Design

## Context

- The store keeps loaded models per workspace in `runtimeByWorkspace`. It fills an entry only when the desktop opens that workspace. A workspace is a project folder or a worktree.
- `PhoneView.receive` in `apps/desktop/electron/remote/phone-view.ts` answers `thread_model_options_request` and `new_thread_options_request` at once from the snapshot. With no entry, the answer has no `models`.
- The phone core asks once per open thread and once per chosen project. It keeps an answer with no models.
- `handlePhoneCommand` (`set_model`) and `handlePhoneStart` check a pick against the same snapshot entry. With no entry they refuse every model.

## Goals / Non-Goals

**Goals:** the phone gets the full list for a thread and for a new thread, and a pick from it is accepted.

**Non-Goals:** the default model, lifecycle role models, the look of the picker, and any change to the phone app or the protocol.

## Decisions

### Decision 1: The phone view loads the models when they are missing

`PhoneViewHost` gets one new member: `loadModels(workspaceId: string): Promise<void>`. In `main.ts` it is `(workspaceId) => store.loadWorkspaceRuntime(workspaceId)`. That store function already loads the entry, updates the state and emits. It does not change the selected thread.

`PhoneView` gets one private method, used by both request cases:

```ts
/** Loads the workspace's models first when the desktop has not loaded them yet. */
private answerModelOptions(
  build: () => Message | undefined,
  workspaceOf: () => string | undefined,
): void {
  const known = build();
  if (!known) return;
  const workspaceId = workspaceOf();
  if (!workspaceId || this.host.snapshot().runtimeByWorkspace[workspaceId]) {
    this.host.send(known);
    return;
  }
  this.answer(
    this.host
      .loadModels(workspaceId)
      .catch((error: unknown) => console.error("[phone] model load failed", error))
      .then(build),
  );
}
```

- `build` calls `threadModelOptionsMessage` or `newThreadOptionsMessage` with a fresh `this.host.snapshot()` each time.
- `workspaceOf` gives `findSessionByKey(snapshot, content.thread)?.ref.workspaceId` for a thread, and `content.project` for a new thread.
- An unknown thread or project gets no answer and no load, as today, because the first `build` returns nothing.
- Loaded models are sent at once, as today.

`answer` takes `Promise<Message | undefined>` and sends nothing for `undefined`. It already sends nothing after `dispose`, and it already catches errors. So a thread that is gone after the load gets no answer, and a closed connection gets no message.

Rejected: load all projects when the app starts. It slows the start for everybody. Rejected: a second ask from the phone. It needs an app release, and the desktop would still answer with no models.

### Decision 2: The checks of a pick do not change

After the answer, the entry stays in the state until the workspace is removed or the app quits. So `handlePhoneCommand` and `handlePhoneStart` find it and accept the pick.

### Decision 3: A late answer needs no guard on the desktop

The phone core stores an answer only for the thread that is open now, or for the project that is chosen now (`crates/pi-remote-core/src/app.rs`, the arms `Message::ThreadModelOptions` and `Message::NewThreadOptions`). It drops a late answer for another one.

### Decision 4: A load never publishes older data

Added in review round 1. The phone can start a load at any time, so two races in the shared load path matter more.

- `loadWorkspaceRuntime` serializes again when another refresh published while it waited. So it never puts back model settings that were just replaced.
- A load that was running when its workspace was removed fills neither the context cache of the driver nor `runtimeByWorkspace` of the store. Both compare a removal count per workspace id. The id comes from the path, so an existence check is not enough when the project is added again. No load starts while a removal runs.

A phone that asked just before the removal gets an answer without models if the project is added again before the load ends. The next ask loads them.

## Spike results

The spikes ran in a clone in the scratch folder, with the real Electron app, a local relay and the Rust test phone. The app showed project A. Projects B and C were not opened.

| Question | Result |
| --- | --- |
| Does the fault show on today's code? | Yes. Only A was loaded. Both answers had no `models`. `set_model` and `start_thread` were both refused with "This model is not enabled on the desktop." |
| Does Decision 1 fix it through the real store? | Yes. Both answers listed "scripted" and "scripted-two". Both picks got `ok` true. B's thread had "scripted-two" after it. A stayed selected. |
| How long does the first answer take? | 64 ms for the thread and 242 ms for the new thread. On today's code it was 71 ms and 207 ms. The test projects have no extra extensions, so a real project can take longer. |
| Does a failed load still answer? | Yes, with thinking levels and no models. No rejection was left unhandled. |
| Does a closed view stay silent when the load ends later? | Yes. |
| Do the existing phone tests still pass? | Yes. 120 passed. One test in `phone-uploads.spec.ts` ("phone files land in the thread's folder with safe, unique names...") failed once. It is flaky without this change too: 1 of 8 runs failed on today's code, and 0 of 8 with the change. |

## Review bar

The checks prove that:

- the running desktop app sends the full list for a thread and for a new thread of projects it has not opened, over the real bridge, and accepts a pick from it
- a failed load still gets an answer, and loaded models are not loaded again

The checks leave out, as accepted risks:

- the phone screens. No Swift or Rust code changes, and existing tests cover the picker with a full list.
- the user's own phone and settings. The test uses scripted models, not Fable or Opus 5.6.
- the time a load takes in a large project, and a load that never ends
- a connection that closes, or a thread that goes away, during a load. The spike checked the closed connection.
- a New thread sheet that stays open on the phone while the desktop app restarts; see Risks

## Risks / Trade-offs

- [The phone keeps the New thread list when the desktop app restarts with the sheet open. A pick from that old list is refused until the project's models are loaded.] -> Accepted. The phone shows the reason. To close the sheet and open it again asks for a new list, which loads the models.
- [A load that never ends gives the phone no answer.] -> Accepted. The phone then shows no picker, as today.
- [The open pull request #327 (TASK-470.7) adds `sendOptions` to the start host in `phone-view.ts`. It sends the New thread options again from the snapshot, so for a project that is not loaded it sends an empty list.] -> The merge of #327 and this change must make `sendOptions` call `answerModelOptions`. Until both are merged, nothing is needed.
