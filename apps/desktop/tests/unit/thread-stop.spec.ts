import { expect, test } from "@playwright/test";
import {
  isTopLevel,
  subThreadKeys,
  type PauseTopology,
} from "../../electron/thread-pause/pause-tree";
import { stopTree } from "../../electron/thread-pause/tree-stop";

const ref = (sessionId: string) => ({ workspaceId: "ws", sessionId });
const key = (sessionId: string) => `ws:${sessionId}`;
const link = (parent: string, child: string) => ({
  parentWorkspaceId: "ws",
  parentSessionId: parent,
  childWorkspaceId: "ws",
  childSessionId: child,
});

const topology: PauseTopology = {
  childLinks: [link("L1", "D"), link("D", "G"), link("A", "C"), link("X", "Y")],
  workflows: [
    {
      workspaceId: "ws",
      sessionId: "W",
      nodes: [{ lead: ref("L1") }, { lead: ref("L2") }, {}],
    },
  ],
};

test("sub-thread marks follow the top-level rule", () => {
  const keys = subThreadKeys({
    childLinks: [link("L1", "D"), link("D", "G"), link("A", "C")],
    workflows: topology.workflows,
  });
  expect([...keys].sort()).toEqual(["L1", "L2", "D", "G", "C"].map(key).sort());
  const marked = { childLinks: topology.childLinks.slice(0, 3), workflows: topology.workflows };
  for (const id of ["W", "L1", "L2", "D", "G", "A", "C", "X"]) {
    expect(keys.has(key(id)), id).toBe(!isTopLevel(marked, ref(id)));
  }
});

test("a stop on a workflow thread covers its leads and their workers, and a sub-thread's stop is refused", async () => {
  const calls: string[] = [];
  const host = {
    topology: () => topology,
    stopTop: async (r: { sessionId: string }) => void calls.push(`top:${r.sessionId}`),
    stopBelow: async (r: { sessionId: string }) => void calls.push(`below:${r.sessionId}`),
  };
  expect(await stopTree(host, ref("W"))).toBe("stopped");
  expect(calls.filter((c) => c.startsWith("top:"))).toEqual(["top:W"]);
  expect(calls.filter((c) => c.startsWith("below:")).sort()).toEqual(
    ["below:L1", "below:L2", "below:D", "below:G"].sort(),
  );
  expect(calls).toHaveLength(5);

  calls.length = 0;
  for (const id of ["L1", "D", "G"]) expect(await stopTree(host, ref(id))).toBe("refused");
  expect(calls).toEqual([]);
});
