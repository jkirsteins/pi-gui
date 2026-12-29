---
id: TASK-552
title: >-
  A model picked while a thread is still reopening is silently put back to the
  old one
status: To Do
assignee: []
created_date: '2026-12-29T20:24:25Z'
updated_date: '2026-12-29T20:24:55Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/309
priority: medium
type: bug
ordinal: 768000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a thread is reopened, for example after a restart, jk puts its saved model back once the thread's extensions have loaded. A model picked while the thread is still reopening is overwritten by this, with no message.

Cause: commits f10dfa842 and fea32fed4 on jk. In packages/pi-sdk-driver/src/session-supervisor.ts, reopenRecordLocked puts the record in this.records before bindSessionRuntime, so ensureRecord hands it to a pick while the thread is still reopening. After binding, the put-back sees a model other than the saved one, sets the saved one again and records it. This can happen to any thread, not only to one with a late-registered provider.

Reproduced on 29 December 2026 at driver level, with a session_start handler that takes 1.5 seconds and a pick 0.3 seconds into openSession: the model is "new" right after the pick and "old" once the reopen ends, and the recorded changes are old, old, new, old. jk without PR #309 does the same. It is not yet known whether the app lets a user reach this, because the picker may not be usable while a thread reopens.

After PR #309 (TASK-423.9): the pick is recorded but the thread runs on the old model. The picker is then not on Default, so pi-gui does not change the model until the user picks again or chooses Default.

Idea, not tried: run the put-back only when chosenModelOf(session.sessionManager) is still empty or equal to the saved model.

The reproduction script is in the implementation notes.

Related tasks: TASK-423.9, TASK-470.12
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 It is known and noted here whether a user can pick a model in the app (desktop or phone) while a thread is reopening
- [ ] #2 A model picked while a thread is reopening is the model the thread runs on after the reopen ends
- [ ] #3 A reopened thread with no new pick still gets its saved model back, also from a late-registered provider
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduction script. Build the driver first, then run: env -u PI_GUI_PROCESS_ROLE node race.mjs <repository root>

```js
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dist = join(process.argv[2], "packages/pi-sdk-driver/dist");
const { PiSdkDriver } = await import(pathToFileURL(join(dist, "pi-sdk-driver.js")));
const { createAgentSessionRuntimeWithNpmFallback } = await import(pathToFileURL(join(dist, "npm-package-fallback.js")));

const root = await mkdtemp(join(tmpdir(), "race-"));
const agentDir = join(root, "agent");
const workspaceDir = join(root, "ws");
await mkdir(agentDir, { recursive: true });
await mkdir(join(workspaceDir, ".pi", "extensions"), { recursive: true });
await writeFile(join(agentDir, "auth.json"), "{}");
await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
const model = (id) => ({ id, name: id, reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 128000, maxTokens: 16384 });
await writeFile(join(workspaceDir, ".pi", "extensions", "p.ts"), `export default async function (pi) {
  pi.registerProvider("ext-id", { baseUrl: "http://127.0.0.1:9/x", apiKey: "CANARY", api: "openai-completions", models: ${JSON.stringify([model("old"), model("new")])} });
  pi.on("session_start", () => new Promise((done) => setTimeout(done, 1500)));
}
`);

let session;
const make = () => new PiSdkDriver({
  agentDir,
  catalogFilePath: join(root, "catalogs.json"),
  createAgentSessionRuntimeImpl: async (options) => {
    const runtime = await createAgentSessionRuntimeWithNpmFallback(options);
    session = runtime.session;
    return runtime;
  },
});
const before = make();
const { workspace } = await before.syncWorkspace(workspaceDir);
const created = await before.createSession(workspace, { initialModel: { provider: "ext-id", modelId: "old" } });
await before.closeSession(created.ref);

const after = make();
await after.syncWorkspace(workspaceDir);
session = undefined;
const opening = after.openSession(created.ref);
while (!session) await new Promise((done) => setTimeout(done, 10));
await new Promise((done) => setTimeout(done, 300));
const config = await after.setSessionModel(created.ref, { provider: "ext-id", modelId: "new" });
console.log("pick returned:", config?.modelId ?? "(void)", "| model right after the pick:", session.model.id);
await opening;
const branch = session.sessionManager.getBranch().filter((e) => e.type === "model_change").map((e) => e.modelId);
console.log("model after the reopen ends:", session.model.id, "| recorded changes:", branch.join(" -> "));
await after.closeSession(created.ref);
process.exit(0);

```
<!-- SECTION:NOTES:END -->
