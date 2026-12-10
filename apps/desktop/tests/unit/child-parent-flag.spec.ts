import { expect, test } from "@playwright/test";
import type { CreateSessionOptions } from "@pi-gui/session-driver";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";
import { flagsForOpening } from "../../electron/orchestration/child-parent-flag";

const LIFECYCLE = "pi-gui-lifecycle";

test("a created child thread gets the parent session flag", async () => {
  for (const enabled of [true, false]) {
    const seen: (CreateSessionOptions | undefined)[] = [];
    const never = (): never => {
      throw new Error("not reached");
    };
    const host = {
      driver: {
        createSession: async (_workspace: unknown, options?: CreateSessionOptions) => {
          seen.push(options);
          throw new Error("stop after create");
        },
        cancelCurrentRun: never,
      },
      initialize: async () => {},
      orchestrationState: () => ({ workspaces: [], orchestrationChildren: [] }),
      orchestrationChildren: () => [],
      sessionFromState: () => ({ title: "parent", status: "idle", updatedAt: "x" }),
      workspaceRefFromState: () => ({ workspaceId: "ws", path: "/tmp", displayName: "ws" }),
      buildCreateSessionOptions: async () => undefined,
      isBuiltinExtensionEnabled: (name: string) => enabled && name === LIFECYCLE,
    };
    const owner = createOrchestrationOwner(host as never);
    await owner
      .createChildThreadToolResult(
        { workspaceId: "ws", sessionId: "parent-1" },
        { prompt: "Role: implementer | Task: t", toolCallId: "call-1" },
      )
      .catch(() => undefined);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.extensionFlagValues).toEqual(
      enabled ? { "pi-gui-parent-session": "parent-1" } : undefined,
    );
  }
});

test("reopened sessions get the parent flag only when they are children and the lifecycle is on", () => {
  const children = [{ childWorkspaceId: "ws", childSessionId: "kid", parentSessionId: "mom" }];
  const on = (name: string) => name === LIFECYCLE;
  const off = () => false;
  const kid = { workspaceId: "ws", sessionId: "kid" };
  const other = { workspaceId: "ws", sessionId: "task" };
  expect(flagsForOpening(kid, { plan: true }, children, on, () => undefined)).toEqual({
    plan: true,
    "pi-gui-parent-session": "mom",
  });
  expect(flagsForOpening(other, { plan: true }, children, on, () => undefined)).toEqual({
    plan: true,
  });
  expect(flagsForOpening(other, undefined, children, on, () => undefined)).toBeUndefined();
  expect(flagsForOpening(kid, { plan: true }, children, off, () => undefined)).toEqual({
    plan: true,
  });
});
