import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionUIDialogOptions } from "@earendil-works/pi-coding-agent";
import type { HostUiRequest, SessionDriverEvent } from "@pi-gui/session-driver";
import type { BuiltinExtension } from "../dist/builtin-extensions.js";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";

interface Seen {
  notes: string[];
  returnedBeforeNote: boolean;
  returned: (string | undefined)[];
  confirmed: boolean[];
}

function asker(seen: Seen): BuiltinExtension {
  return {
    name: "pi-gui-question-notes",
    displayName: "Question notes",
    description: "Asks choices with and without a note",
    factory: (pi: ExtensionAPI) => {
      pi.registerCommand("ask", {
        description: "Ask",
        handler: async (_args, ctx) => {
          let returned = false;
          const opts = {
            onNote: (note: string) => {
              if (returned) seen.returnedBeforeNote = true;
              seen.notes.push(note);
            },
          } as unknown as ExtensionUIDialogOptions;
          seen.returned.push(await ctx.ui.select("Which?", ["A", "B"], opts));
          returned = true;
          seen.returned.push(await ctx.ui.select("Which?", ["A", "B"]));
          seen.confirmed.push(await ctx.ui.confirm("Sure?", "Really"));
        },
      });
    },
  };
}

await test("a note reaches the extension before the answer", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-question-notes-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(workspacePath, { recursive: true });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });

  const seen: Seen = { notes: [], returnedBeforeNote: false, returned: [], confirmed: [] };
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(agentDir, "catalogs.json"),
    builtinExtensions: [asker(seen)],
  });
  const { ref } = await driver.createSession({ workspaceId: "notes", path: workspacePath });
  const requests: HostUiRequest[] = [];
  const unsubscribe = driver.subscribe(ref, (event: SessionDriverEvent) => {
    if (event.type === "hostUiRequest") requests.push(event.request);
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  const command = driver.sendUserMessage(ref, { text: "/ask", extensionCommandOnly: true });
  const next = async (index: number): Promise<HostUiRequest> => {
    const deadline = Date.now() + 5_000;
    while (requests.length <= index && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const request = requests[index];
    assert.ok(request, `question ${index} was asked`);
    return request;
  };
  const first = await next(0);
  await driver.respondToHostUiRequest(ref, { requestId: first.requestId, value: "B", note: "why" });
  const second = await next(1);
  await driver.respondToHostUiRequest(ref, {
    requestId: second.requestId,
    value: "A",
    note: "ignored",
  });
  const third = await next(2);
  await driver.respondToHostUiRequest(ref, { requestId: third.requestId, confirmed: true });
  await command;

  assert.equal(first.kind, "select");
  assert.equal(first.kind === "select" && first.takesNote, true);
  assert.equal(second.kind === "select" && second.takesNote, undefined);
  assert.equal(third.kind, "confirm");
  assert.equal("takesNote" in third, false);
  assert.deepEqual(seen.notes, ["why"]);
  assert.equal(seen.returnedBeforeNote, false);
  assert.deepEqual(seen.returned, ["B", "A"]);
  assert.deepEqual(seen.confirmed, [true]);
});
