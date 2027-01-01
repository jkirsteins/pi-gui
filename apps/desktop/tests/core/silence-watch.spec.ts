import { mkdtemp, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  getDesktopState,
  getSelectedTranscript,
  runSilenceChecks,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { readOptionalLog } from "../helpers/notification-events";
import {
  blockingCommand,
  childOf,
  childRef,
  createChild,
  endsWithToolResult,
  firstUser,
  makeLifecycleTaskWorktree,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
} from "../helpers/stop-work-rig";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";

const HELPER = "STUCK_HELPER";

function reply(request: ScriptedChatRequest) {
  if (!firstUser(request).includes(HELPER)) {
    const checked = userMessages(request).some((message) => message.includes("[Silence check]"));
    return { text: checked ? "Looked at the helper" : "Lead reply" };
  }
  return endsWithToolResult(request)
    ? { text: "Helper done" }
    : { tool: "bash", args: { command: blockingCommand(firstUser(request).split("GATE=")[1]!) } };
}

test("a worker stuck in a command is reported in the running app", async () => {
  test.setTimeout(180_000);
  const gate = await mkdtemp(join(tmpdir(), "pi-silence-"));
  const release = () => writeFile(join(gate, "release"), "");
  const notificationLogPath = join(gate, "notifications.jsonl");
  const project = (await makeLifecycleTaskWorktree("silence-watch")).replace(/-task$/, "");
  const rig = await startStopWorkRig({
    workspacePath: project,
    reply,
    envOverrides: { PI_APP_NOTIFICATION_LOG_PATH: notificationLogPath },
  });
  const { window } = rig;
  try {
    await waitForWorkspaceByPath(window, project);
    await startThreadFromSurface(window, { environment: "worktree", prompt: "Ship it" });
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(1, { timeout: 60_000 });
    const lead = await selectedRef(window);
    const row = window.locator(`.session-row[data-session-id="${lead.sessionId}"]`).first();
    const created = await createChild(rig.harness, lead, `${HELPER} GATE=${gate}`);
    const child = await childOf(window, lead, String(created.details?.childSessionId));
    await expect.poll(() => existsSync(join(gate, "started")), { timeout: 30_000 }).toBe(true);
    await row.click();
    await window.getByTestId("composer").fill("half a thought");
    await createNamedThread(window, "Other thread");

    const last = await runSilenceChecks(rig.harness, Date.now(), 150);

    await expect(row).toHaveAttribute("data-sidebar-indicator", "stalled");
    const stalled = (await readOptionalLog(notificationLogPath))
      .split("\n")
      .filter((line) => line.includes("Task stalled"));
    expect(stalled).toHaveLength(1);

    await row.click();
    await expect(window.getByTestId("composer")).toHaveValue("half a thought");
    const items = async () =>
      ((await getSelectedTranscript(window))?.transcript ?? []).map((item) => JSON.stringify(item));
    const reported = async () => (await items()).filter((item) => item.includes("[Silence check]"));
    await expect.poll(async () => (await reported()).length).toBe(2);
    for (const message of await reported()) {
      expect(message).toContain(child.childSessionId);
      expect(message).toContain("last wrote");
    }
    await expect
      .poll(async () => (await items()).some((item) => item.includes("Looked at the helper")))
      .toBe(true);

    await release();
    await expect
      .poll(async () => (await sessionOf(window, childRef(child)))?.status, { timeout: 30_000 })
      .toBe("idle");
    await expect
      .poll(async () =>
        (await getDesktopState(window)).orchestrationChildren.some((entry) => entry.noticeDue),
      )
      .toBe(false);
    await runSilenceChecks(rig.harness, last + 60_000, 0);
    await expect(row).not.toHaveAttribute("data-sidebar-indicator", "stalled");
  } finally {
    await release().catch(() => undefined);
    await rig.close();
  }
});
