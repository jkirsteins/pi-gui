import { spawn } from "node:child_process";
import { expect, test } from "@playwright/test";
import {
  inspectProcesses,
  parseProcessList,
  signalProcess,
} from "../../electron/runtime/process-inspection";

test("ps output is read as pid, process group and start time", () => {
  expect(
    parseProcessList(
      "  101   101 Tue Dec  8 17:06:08 2026\n 2002   101 Tue Dec  8 17:06:09 2026\n\n",
    ),
  ).toEqual([
    { pid: 101, pgid: 101, startTime: "Tue Dec  8 17:06:08 2026" },
    { pid: 2002, pgid: 101, startTime: "Tue Dec  8 17:06:09 2026" },
  ]);
});

test("a whole process group is listed and ended, background members included", async () => {
  test.skip(process.platform === "win32", "Windows has no process groups");
  // A shell that leaves a background sleep behind, in its own group like pi's shell tool.
  const shell = spawn("/bin/sh", ["-c", "sleep 300 & echo $!; wait"], {
    detached: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const sleepPid = await new Promise<number>((resolve) =>
    shell.stdout.once("data", (chunk: Buffer) => resolve(Number(String(chunk).trim()))),
  );
  const listed = await inspectProcesses();
  const self = listed.find((entry) => entry.pid === process.pid);
  expect(self?.startTime).toBeTruthy();
  expect(listed.find((entry) => entry.pid === sleepPid)?.pgid).toBe(shell.pid);
  signalProcess({ pgid: shell.pid! });
  await expect
    .poll(async () => (await inspectProcesses()).some((entry) => entry.pgid === shell.pid))
    .toBe(false);
  // Signalling a group that is gone is not an error.
  signalProcess({ pgid: shell.pid! });
});
