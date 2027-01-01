import { expect, test } from "@playwright/test";
import type { CreateSessionOptions } from "@pi-gui/session-driver";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";

const saved = { provider: "anthropic", modelId: "claude-x" };

test("a child thread keeps the saved billing type only for the model it was saved for", async () => {
  for (const [settings, billing] of [
    [{ model: { provider: "openai", modelId: "claude-x" } }, undefined],
    [{ model: { provider: "anthropic", modelId: "claude-b" } }, undefined],
    [{ model: { ...saved } }, "api"],
    [{ effort: "high" as const }, "api"],
    [undefined, "api"],
  ] as const) {
    const seen: (CreateSessionOptions | undefined)[] = [];
    const host = {
      driver: {
        createSession: async (_workspace: unknown, options?: CreateSessionOptions) => {
          seen.push(options);
          throw new Error("stop after create");
        },
      },
      initialize: async () => {},
      orchestrationState: () => ({ workspaces: [], orchestrationChildren: [] }),
      orchestrationChildren: () => [],
      sessionFromState: () => ({ title: "parent", status: "idle", updatedAt: "x" }),
      workspaceRefFromState: () => ({ workspaceId: "ws", path: "/tmp", displayName: "ws" }),
      buildCreateSessionOptions: async () => ({ initialModel: saved, billing: "api" }),
      isBuiltinExtensionEnabled: () => false,
    };
    await createOrchestrationOwner(host as never)
      .createChildThreadToolResult(
        { workspaceId: "ws", sessionId: "parent-1" },
        { prompt: "look", toolCallId: "call-1", ...(settings ? { settings } : {}) },
      )
      .catch(() => undefined);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.billing).toBe(billing);
  }
});
