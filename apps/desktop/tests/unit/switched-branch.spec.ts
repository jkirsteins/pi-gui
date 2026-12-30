import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import {
  appendUserMessage,
  applySwitchedBranch,
  timelineFromDriverTranscript,
} from "../../electron/conversation/app-store-timeline";

// The extension's notice goes into the event queue before the switch. Holding its delivery holds
// the branch report behind it, so the report arrives after the message is sent.
const EXTENSION = `export default function (pi) {
  pi.registerCommand("back", {
    handler: async (_args, ctx) => ctx.navigateTree(globalThis.switchedBranchTarget),
  });
  pi.on("session_before_tree", (_event, ctx) => ctx.ui.notify("hold", "info"));
}`;

const answer = (text: string) => ({
  role: "assistant" as const,
  content: [{ type: "text" as const, text }],
  api: "openai-completions" as const,
  provider: "fixture",
  model: "fixture",
  usage: {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
  stopReason: "stop" as const,
  timestamp: Date.now(),
});

for (const kind of ["the user's own switch", "an extension's switch"] as const) {
  test(`a message sent after ${kind} stays when the branch arrives late`, async () => {
    const { PiSdkDriver } = await import("@pi-gui/pi-sdk-driver");
    const { createAgentSessionRuntimeWithNpmFallback } =
      await import("../../../../packages/pi-sdk-driver/dist/npm-package-fallback.js");
    const root = await mkdtemp(join(tmpdir(), "pi-gui-switched-branch-"));
    const agentDir = join(root, "agent");
    const cwd = join(root, "workspace");
    await mkdir(join(agentDir, "extensions"), { recursive: true });
    await mkdir(cwd);
    await writeFile(join(agentDir, "extensions", "back.js"), EXTENSION);
    await writeFile(join(agentDir, "auth.json"), "{}");
    await writeFile(
      join(agentDir, "settings.json"),
      JSON.stringify({ packages: [], cacheWarming: "off" }),
    );
    const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;
    let runtime!: AgentSessionRuntime;
    const driver = new PiSdkDriver({
      agentDir,
      catalogFilePath: join(root, "catalogs.json"),
      createAgentSessionRuntimeImpl: async (options) => {
        runtime = await createAgentSessionRuntimeWithNpmFallback(options);
        return runtime;
      },
    });
    let ref: SessionRef | undefined;
    let release: () => void = () => undefined;
    try {
      ref = (
        await driver.createSession({ workspaceId: "switched", path: cwd, displayName: "Switched" })
      ).ref;
      const manager = runtime.session.sessionManager;
      const answers = ["one", "two"].map((text) => {
        manager.appendMessage({ role: "user", content: text, timestamp: Date.now() });
        return manager.appendMessage(answer(`answer ${text}`));
      });
      (globalThis as Record<string, unknown>).switchedBranchTarget = answers[0];

      const rows = new Map<string, readonly TranscriptMessage[]>();
      const key = `${ref.workspaceId}:${ref.sessionId}`;
      const shown = () =>
        [...rows.values()]
          .flat()
          .flatMap((row) => (row.kind === "message" ? [row.text] : [row.kind]));
      const reload = async () => {
        rows.clear();
        applySwitchedBranch(
          rows,
          ref!,
          timelineFromDriverTranscript(await driver.getTranscript(ref!), new Map()),
          new Date().toISOString(),
        );
      };
      await reload();
      expect(shown(), key).toEqual(["one", "answer one", "two", "answer two"]);

      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let arrived: () => void = () => undefined;
      const branch = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      driver.subscribe(ref, async (event: SessionDriverEvent) => {
        if (event.type === "hostUiRequest") await held;
        if (event.type !== "sessionUpdated" || !event.transcript) return;
        applySwitchedBranch(
          rows,
          ref!,
          timelineFromDriverTranscript(event.transcript, new Map()),
          event.switchedAt!,
        );
        arrived();
      });

      if (kind === "the user's own switch") {
        await driver.navigateSessionTree(ref, answers[0]!);
        await reload();
      } else {
        await driver.sendUserMessage(ref, { text: "/back", extensionCommandOnly: true });
      }
      appendUserMessage(rows, ref, "sent after the switch");
      release();
      await branch;

      expect(shown()).toEqual(["one", "answer one", "sent after the switch"]);
    } finally {
      release();
      if (ref) await driver.closeSession(ref);
      if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    }
  });
}
