import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import type {
  ScriptRunOutputChunk,
  ScriptRunOutputSnapshot,
  ScriptRunRecord,
} from "../../contracts/project-runs";
import { PhoneRunWatch, type PhoneRunHost } from "../../electron/remote/phone-run-watch";
import { fakeClock } from "./phone-fake-host";

const running: ScriptRunRecord = {
  id: "run-a",
  workspaceId: "P1",
  folderPath: "/tmp/P1",
  scriptId: "root:dev",
  scriptName: "dev",
  argv: ["pnpm", "run", "dev"],
  startedAt: "2026-01-01T00:00:00.000Z",
  state: "running",
};

const serve: ScriptRunRecord = {
  ...running,
  id: "run-c",
  scriptId: "root:serve",
  scriptName: "serve",
  argv: ["pnpm", "run", "serve"],
};

type Output = Extract<Message, { type: "run_output" }>["content"];

test("a watched run's output reaches the phone once, paced and within the limit", async () => {
  const time = fakeClock();
  let state: DesktopAppState = { ...createEmptyDesktopAppState(), scriptRuns: [running, serve] };
  const stateListeners: ((next: DesktopAppState) => void)[] = [];
  const chunkListeners: ((chunk: ScriptRunOutputChunk) => void)[] = [];
  let release: ((snapshot: ScriptRunOutputSnapshot) => void) | undefined;
  const host: PhoneRunHost = {
    snapshot: () => state,
    subscribe: (listener) => {
      stateListeners.push(listener);
      return () => stateListeners.splice(stateListeners.indexOf(listener), 1);
    },
    runOutput: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
    subscribeToOutput: (listener) => {
      chunkListeners.push(listener);
      return () => chunkListeners.splice(chunkListeners.indexOf(listener), 1);
    },
  };
  const sent: { at: number; message: Message }[] = [];
  const watch = new PhoneRunWatch(
    host,
    (message) => sent.push({ at: time.at(), message }),
    time.clock,
  );
  const chunk = (runId: string, start: number, data: string) => {
    for (const listener of [...chunkListeners]) listener({ runId, start, data });
  };
  const outputs = () =>
    sent.map((entry) => ({
      at: entry.at,
      content: (entry.message as { content: Output }).content,
    }));
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  watch.watch("run-a");
  time.advanceTo(5);
  chunk("run-a", 0, "line 1\nline 2\n");
  chunk("run-b", 0, "other");
  time.advanceTo(10);
  release!({ runId: "run-a", text: "line 1\n", end: 7 });
  await settle();
  expect(sent).toHaveLength(1);
  expect(outputs()[0]).toEqual({
    at: 10,
    content: {
      run: "run-a",
      name: "dev",
      command: "pnpm run dev",
      state: "running",
      text: "line 1\n",
      replace: true,
    },
  });

  time.advanceTo(259);
  expect(sent).toHaveLength(1);
  time.advanceTo(260);
  expect(sent).toHaveLength(2);
  expect(outputs()[1]).toMatchObject({ at: 260, content: { text: "line 2\n", replace: false } });

  time.advanceTo(300);
  chunk("run-a", 14, "a");
  time.advanceTo(400);
  chunk("run-a", 15, "b");
  time.advanceTo(509);
  expect(sent).toHaveLength(2);
  time.advanceTo(510);
  expect(sent).toHaveLength(3);
  expect(outputs()[2]).toMatchObject({ at: 510, content: { text: "ab", replace: false } });

  time.advanceTo(600);
  chunk("run-a", 16, "\u001b".repeat(200000) + "END");
  time.advanceTo(759);
  expect(sent).toHaveLength(3);
  time.advanceTo(760);
  expect(sent).toHaveLength(4);
  expect(outputs()[3]!.at).toBe(760);
  expect(outputs()[3]!.content.replace).toBe(true);
  expect(outputs()[3]!.content.text.endsWith("END")).toBe(true);

  time.advanceTo(1100);
  state = {
    ...state,
    scriptRuns: [
      { ...running, state: "failed", exitCode: 3, endedAt: "2026-01-01T00:01:00.000Z" },
      serve,
    ],
  };
  for (const listener of [...stateListeners]) listener(state);
  time.advanceTo(1100);
  expect(sent).toHaveLength(5);
  expect(outputs()[4]).toMatchObject({
    at: 1100,
    content: { state: "failed", ended: "Exit code 3", text: "", replace: false },
  });

  time.advanceTo(1150);
  watch.watch("run-c");
  release!({ runId: "run-c", text: "c\n", end: 2 });
  await settle();
  time.advanceTo(1349);
  expect(sent).toHaveLength(5);
  time.advanceTo(1350);
  expect(sent).toHaveLength(6);
  expect(outputs()[5]).toMatchObject({
    at: 1350,
    content: { run: "run-c", text: "c\n", replace: true },
  });

  time.advanceTo(1400);
  watch.watch(undefined);
  time.advanceTo(1500);
  chunk("run-c", 2, "late");
  time.advanceTo(2000);
  expect(sent).toHaveLength(6);

  watch.watch("gone");
  expect(sent).toHaveLength(7);
  expect(sent[6]).toEqual({ at: 2000, message: { type: "run_missing", content: { run: "gone" } } });

  watch.watch("run-a");
  release!({ runId: "run-a", text: "again", end: 5 });
  await settle();
  expect(sent).toHaveLength(8);
  chunk("run-a", 5, "more");
  watch.dispose();
  time.advanceTo(3000);
  expect(sent).toHaveLength(8);
  expect(outputs().at(-1)!.content).toMatchObject({ text: "again", replace: true });

  for (const entry of sent) {
    expect(Buffer.byteLength(JSON.stringify(entry.message), "utf8")).toBeLessThanOrEqual(65519);
  }
});
