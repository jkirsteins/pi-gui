import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createNamedThread, makeWorkspace } from "../helpers/electron-app";
import { endsWithToolResult, startStopWorkRig } from "../helpers/stop-work-rig";

function steppingCommand(dir: string): string {
  const a = JSON.stringify(join(dir, "a"));
  const b = JSON.stringify(join(dir, "b"));
  return `echo "step one"; while [ ! -f ${a} ]; do sleep 0.1; done; echo "step two"; while [ ! -f ${b} ]; do sleep 0.1; done`;
}

test("a running bash card shows its latest output line", async () => {
  test.setTimeout(120_000);
  const dir = await mkdtemp(join(tmpdir(), "pi-tool-progress-"));
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("tool-progress"),
    reply: (request) =>
      endsWithToolResult(request)
        ? { text: "Steps finished" }
        : { tool: "bash", args: { command: steppingCommand(dir) } },
  });
  try {
    await createNamedThread(rig.window, "Tool progress");
    await rig.window.getByTestId("composer").fill("run the steps");
    await rig.window.keyboard.press("Enter");

    const row = rig.window.locator(".timeline-tool").last();
    const progress = row.locator(".timeline-tool__detail--progress");
    await expect(progress).toHaveText("step one", { timeout: 30_000 });
    await expect(progress).toBeVisible();

    await writeFile(join(dir, "a"), "");
    await expect(progress).toHaveText("step two", { timeout: 30_000 });
    await expect(progress).toBeVisible();

    await writeFile(join(dir, "b"), "");
    await expect(
      rig.window.locator(".timeline-item--assistant .message__content").filter({
        hasText: "Steps finished",
      }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(row.locator(".timeline-tool__detail")).toHaveCount(0);
  } finally {
    await writeFile(join(dir, "a"), "").catch(() => undefined);
    await writeFile(join(dir, "b"), "").catch(() => undefined);
    await rig.close();
  }
});
