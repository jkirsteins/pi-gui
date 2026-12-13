import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type OrchestrationChildThread,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import {
  copyStateSharingChildren,
  orchestrationStateView,
} from "../../electron/application/app-store-utils";

const appStoreSource = readFileSync(
  join(__dirname, "../../electron/application/app-store.ts"),
  "utf8",
);

function makeChild(index: number, evidenceCount = 0, evidenceBytes = 0): OrchestrationChildThread {
  return {
    id: `child-${index}`,
    parentWorkspaceId: "ws-1",
    parentSessionId: "parent-1",
    childWorkspaceId: "ws-1",
    childSessionId: `child-session-${index}`,
    title: `Child ${index}`,
    goal: `Goal ${index}`,
    status: "completed",
    latestTranscript: "",
    transcript: [],
    evidence: Array.from({ length: evidenceCount }, (_, evidenceIndex) => ({
      id: `evidence-${index}-${evidenceIndex}`,
      kind: "note",
      title: `Evidence ${evidenceIndex}`,
      body: "x".repeat(evidenceBytes),
    })),
  } as unknown as OrchestrationChildThread;
}

function stateWith(children: readonly OrchestrationChildThread[]): DesktopAppState {
  return { ...createEmptyDesktopAppState(), orchestrationChildren: children };
}

test("the orchestration state view shares the children", () => {
  const state = stateWith([makeChild(1), makeChild(2), makeChild(3)]);
  const view = orchestrationStateView(state);
  expect(view.orchestrationChildren).toBe(state.orchestrationChildren);
  state.orchestrationChildren.forEach((child, index) => {
    expect(view.orchestrationChildren[index]).toBe(child);
  });
  expect(appStoreSource).toMatch(
    /orchestrationState:\s*\(\)\s*=>\s*orchestrationStateView\(this\.state\)/,
  );
  expect(appStoreSource).not.toContain("structuredClone(this.state.orchestrationChildren)");
});

test("the view takes under 2 ms with 270 real-size children", () => {
  const children = Array.from({ length: 270 }, (_, index) => makeChild(index, 20, 2700));
  expect(JSON.stringify(children).length).toBeGreaterThanOrEqual(14_000_000);
  const state = stateWith(children);
  const times: number[] = [];
  for (let run = 0; run < 7; run += 1) {
    const start = performance.now();
    orchestrationStateView(state);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  expect(times[3]).toBeLessThan(2);
});

test("a whole-state copy shares the children and copies the rest", () => {
  const workspace = {
    id: "ws-1",
    name: "One",
    path: "/tmp/one",
    sessions: [],
  } as unknown as WorkspaceRecord;
  const state: DesktopAppState = {
    ...stateWith([makeChild(1), makeChild(2), makeChild(3)]),
    workspaces: [workspace],
  };
  const copy = copyStateSharingChildren(state);
  expect(copy.orchestrationChildren).toBe(state.orchestrationChildren);
  state.orchestrationChildren.forEach((child, index) => {
    expect(copy.orchestrationChildren[index]).toBe(child);
  });
  expect(copy.workspaces).not.toBe(state.workspaces);
  expect(copy.workspaces).toEqual(state.workspaces);
  expect(appStoreSource).not.toMatch(/structuredClone\(\s*this\.state\s*\)/);
  expect(appStoreSource).toContain("copyStateSharingChildren(this.state)");
});
