import { expect, test } from "@playwright/test";
import { workingThreadRefs } from "../../electron/application/working-threads";

test("only running threads without an open dialog are working", () => {
  const workspaces = [
    {
      id: "ws",
      sessions: [
        { id: "A", status: "running" },
        { id: "B", status: "running" },
        { id: "C", status: "running" },
        { id: "D", status: "idle" },
        { id: "E", status: "idle" },
      ],
    },
  ];
  const dialogs: Record<string, unknown[]> = {
    "ws:B": [{ kind: "confirm", requestId: "b1", title: "Sure?", message: "m" }],
    "ws:C": [{ kind: "input", requestId: "c1", title: "Name?" }],
    "ws:D": [{ kind: "select", requestId: "d1", title: "Pick", options: ["x"] }],
  };
  expect(workingThreadRefs(workspaces, (key) => dialogs[key] ?? [])).toEqual([
    { workspaceId: "ws", sessionId: "A" },
  ]);
});
