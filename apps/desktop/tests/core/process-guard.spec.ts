import { mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { makeUserDataDir } from "../helpers/electron-app";
import {
  connectToApp,
  delay,
  desktopDir,
  expectGone,
  isAlive,
  killAll,
  macosLaunchEnv,
  makeScriptApp,
  openBundle,
  readPid,
  requestQuit,
  shellQuote,
  watchdogPid,
} from "../helpers/macos-app-launch";

test.skip(process.platform !== "darwin", "macOS coalitions only");

test("the terminal that started pi-gui and its other processes keep running", async () => {
  test.setTimeout(120_000);
  const electronPath = createRequire(__filename)("electron") as string;

  for (const ending of ["quit", "kill"] as const) {
    const dir = await mkdtemp(join(tmpdir(), "pi-gui-terminal-"));
    const userDataDir = await makeUserDataDir();
    const pids: number[] = [];
    try {
      const file = (name: string) => shellQuote(join(dir, name));
      const terminal = await makeScriptApp(
        dir,
        "Stand-in Terminal",
        `#!/bin/sh
echo $$ > ${file("shell.pid")}
sleep 600 & echo $! > ${file("before.pid")}
${shellQuote(electronPath)} ${shellQuote(desktopDir)} --remote-debugging-port=0 >/dev/null 2>&1 &
echo $! > ${file("app.pid")}
sleep 599 & echo $! > ${file("after.pid")}
wait
`,
      );
      await openBundle(terminal, [], await macosLaunchEnv(userDataDir));
      const bystanders: number[] = [];
      for (const name of ["shell", "before", "after"]) {
        bystanders.push(await readPid(join(dir, `${name}.pid`)));
      }
      pids.push(...bystanders, await readPid(join(dir, "app.pid")));
      const { mainPid } = await connectToApp(userDataDir);
      pids.push(mainPid);

      if (ending === "quit") await requestQuit(mainPid);
      else process.kill(mainPid, "SIGKILL");
      await expectGone([mainPid], 20_000);
      await delay(4_000);

      expect(bystanders.filter(isAlive), `${ending}: shell and sleeps`).toEqual(bystanders);
      expect(await watchdogPid(mainPid), `${ending}: watchdog`).toBeUndefined();
    } finally {
      killAll(pids);
    }
  }
});
