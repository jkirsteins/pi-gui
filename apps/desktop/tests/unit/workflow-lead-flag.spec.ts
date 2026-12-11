import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  flagsForOpening,
  withoutWorkflowLeadFlag,
} from "../../electron/orchestration/child-parent-flag";
import { resolveExtensionFlags } from "../../electron/workspace/extension-flags";

const FLAG = "pi-gui-workflow-lead";
const LIFECYCLE = "pi-gui-lifecycle";

test("only a real workflow lead gets the workflow lead flag", () => {
  const runtime = {
    extensions: [{ enabled: true, flags: [FLAG], flagDetails: [{ name: FLAG, type: "string" }] }],
  } as unknown as RuntimeSnapshot;
  expect(resolveExtensionFlags({ [FLAG]: "wf-1" }, runtime)).toEqual({ chosen: {}, applied: {} });

  const saved = { [FLAG]: "wf-1", plan: true };
  expect(withoutWorkflowLeadFlag(saved)).toEqual({ plan: true });
  expect(withoutWorkflowLeadFlag({ [FLAG]: "wf-1" })).toBeUndefined();

  const lead = { workspaceId: "ws", sessionId: "lead" };
  const stranger = { workspaceId: "ws", sessionId: "stranger" };
  const workflowSessionOf = (ref: { sessionId: string }) =>
    ref.sessionId === "lead" ? "wf-1" : undefined;
  const on = (name: string) => name === LIFECYCLE;
  const off = () => false;

  const flagsOf = (ref: typeof lead, isOn: (name: string) => boolean): unknown =>
    flagsForOpening(ref, saved, [], isOn, workflowSessionOf)?.[FLAG];
  expect(flagsOf(stranger, on)).toBeUndefined();
  expect(flagsOf(lead, off)).toBeUndefined();
  expect(flagsOf(lead, on)).toBe("wf-1");
});
