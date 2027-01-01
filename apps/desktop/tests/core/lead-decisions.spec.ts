import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import { selectedRef, startStopWorkRig, type StopWorkRig } from "../helpers/stop-work-rig";

const ASK = "ASK STORE";
const ASK_ANYWAY = "ASK STYLE";
const run = promisify(execFile);

async function makeProject(name: string): Promise<string> {
  const repo = await makeGitWorkspace(name);
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  return repo;
}

/** The lead asks "Which store?" and passes its own decision; every other message just gets "Lead ok". */
function reply(request: ScriptedChatRequest) {
  const asked = request.messages.some(
    (message) => message.role === "user" && message.content.includes(ASK),
  );
  if (asked) {
    return request.messages.some((message) => message.role === "tool")
      ? { text: "Asked." }
      : {
          tool: "ask_user",
          args: {
            question: "Which store?",
            context: "Both work.",
            options: ["Disk", "Memory"],
            lead_decisions: {
              understanding: {
                choice: "Disk",
                why: "The spec names disk.",
                cost: "None.",
                impact: "Data survives a restart.",
              },
            },
          },
        };
  }
  // The lead asks "Which art style?" against the setting, with its reason.
  if (
    request.messages.some(
      (message) => message.role === "user" && message.content.includes(ASK_ANYWAY),
    )
  ) {
    return request.messages.some((message) => message.role === "tool")
      ? { text: "Asked." }
      : {
          tool: "ask_user",
          args: {
            question: "Which art style?",
            context: "Four samples.",
            options: ["Line art", "Cartoon"],
            ask_reason: "The look is the user's taste.",
          },
        };
  }
  return { text: "Lead ok" };
}

async function openLeadDecisionsSettings(window: Page) {
  const surface = window.getByTestId("settings-surface");
  if (!(await surface.isVisible())) {
    await window.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(surface).toBeVisible();
  }
  await window.getByRole("button", { name: "Lead decisions", exact: true }).click();
  return surface;
}

async function closeSettings(window: Page) {
  await window.getByRole("button", { name: "Back to app" }).click();
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

async function openControl(window: Page) {
  const panel = window.getByTestId("thread-decisions-panel");
  if (!(await panel.isVisible())) await window.getByTestId("thread-decisions").click();
  await expect(panel).toBeVisible();
  return panel;
}

async function startLead(name: string): Promise<{ rig: StopWorkRig; project: string }> {
  const project = await makeProject(name);
  const rig = await startStopWorkRig({ workspacePath: project, reply });
  await waitForWorkspaceByPath(rig.window, project);
  await startThreadFromSurface(rig.window, { environment: "worktree", prompt: "Lead this task." });
  await expect(
    rig.window
      .locator(".timeline-item--assistant .message__content")
      .filter({ hasText: "Lead ok" }),
  ).toBeVisible({ timeout: 30_000 });
  return { rig, project };
}

test("settings set the project defaults and a thread pins and resets a type", async () => {
  test.setTimeout(180_000);
  const { rig, project } = await startLead("lead-decisions-settings");
  let current = rig;
  try {
    const { window } = current;
    const lead = await selectedRef(window);
    const settingsRow = (type: string) => window.getByTestId(`lead-decision-row-${type}`);
    const controlRow = (type: string) => window.getByTestId(`decision-row-${type}`);

    // "Other questions" is Lead decides in Settings; the thread follows it with no pin.
    await openLeadDecisionsSettings(window);
    await expect(window.locator('[data-testid^="lead-decision-row-"]')).toHaveCount(9);
    await expect(settingsRow("question").locator(".settings-row__title")).toHaveText(
      "Other questions",
    );
    await expect(settingsRow("subthread_card")).toHaveCount(0);
    await settingsRow("question").getByRole("button", { name: "Lead decides" }).click();
    await expect(settingsRow("question")).toHaveAttribute("data-value", "lead");
    await closeSettings(window);
    await openControl(window);
    await expect(controlRow("question")).toHaveAttribute("data-value", "lead");
    await expect(controlRow("question")).toHaveAttribute("data-pinned", "false");
    await expect(controlRow("done")).toHaveAttribute("data-value", "ask");

    // The thread pins "Done" to Lead decides; Settings then sets "Done" to Ask me.
    await controlRow("done").getByRole("button", { name: "Lead decides" }).click();
    await expect(controlRow("done")).toHaveAttribute("data-value", "lead");
    await expect(controlRow("done")).toHaveAttribute("data-pinned", "true");
    await window.keyboard.press("Escape");
    await openLeadDecisionsSettings(window);
    await settingsRow("done").getByRole("button", { name: "Ask me" }).click();
    await expect(settingsRow("done")).toHaveAttribute("data-value", "ask");
    await closeSettings(window);
    await openControl(window);
    await expect(controlRow("done")).toHaveAttribute("data-value", "lead");
    await expect(controlRow("done")).toHaveAttribute("data-pinned", "true");

    // After a restart the settings and the pin are still there.
    const userDataDir = current.userDataDir;
    await current.close();
    current = await startStopWorkRig({ workspacePath: project, reply, userDataDir });
    const restarted = current.window;
    await waitForWorkspaceByPath(restarted, project);
    await restarted.locator(`.session-row[data-session-id="${lead.sessionId}"]`).click();
    await expect.poll(async () => (await selectedRef(restarted)).sessionId).toBe(lead.sessionId);
    const state = await getDesktopState(restarted);
    expect(Object.values(state.leadDecisions.defaultsByWorkspace)).toEqual([
      { question: "lead", done: "ask" },
    ]);
    await openLeadDecisionsSettings(restarted);
    await expect(restarted.getByTestId("lead-decision-row-question")).toHaveAttribute(
      "data-value",
      "lead",
    );
    await expect(restarted.getByTestId("lead-decision-row-done")).toHaveAttribute(
      "data-value",
      "ask",
    );
    await closeSettings(restarted);
    await openControl(restarted);
    const doneRow = restarted.getByTestId("decision-row-done");
    await expect(doneRow).toHaveAttribute("data-value", "lead");
    await expect(doneRow).toHaveAttribute("data-pinned", "true");

    // Reset removes the pin and "Done" follows the project default, Ask me, again.
    await doneRow.getByTestId("decision-reset").click();
    await expect(doneRow).toHaveAttribute("data-value", "ask");
    await expect(doneRow).toHaveAttribute("data-pinned", "false");
  } finally {
    await current.close();
  }
});

const SUBTITLES = {
  question: "Every question that fits no other row here.",
  backlog: "Whether to file a backlog task, and what to do with findings outside the task.",
  understanding:
    "What you want: the lead's questions before a design, and whether its summary matches.",
  design: "Approving a design before the build, and changes to a running workflow's plan.",
  amendment: "Changes to an approved design during review.",
  worker_model:
    "Moving a worker, such as the reviewer, to another model, or starting a helper on a chosen model or effort.",
  waive_checks: "Running no more tests on this computer for a task. GitHub CI still runs them.",
  merge: "Approving a task's pull request for the merge queue.",
  done: "Marking a task done, or ending it without a merge.",
};

test("each decision type shows the same subtitle in Settings and in the Decisions control", async () => {
  test.setTimeout(180_000);
  const { rig } = await startLead("lead-decisions-subtitles");
  try {
    const { window } = rig;
    const expectSubtitles = async (prefix: string) => {
      await expect(window.locator(`[data-testid^="${prefix}-"]`)).toHaveCount(9);
      for (const [type, subtitle] of Object.entries(SUBTITLES))
        await expect(
          window.getByTestId(`${prefix}-${type}`).locator(".settings-row__description"),
        ).toHaveText(subtitle);
    };
    await openLeadDecisionsSettings(window);
    await expectSubtitles("lead-decision-row");
    await closeSettings(window);
    await openControl(window);
    await expectSubtitles("decision-row");
  } finally {
    await rig.close();
  }
});

test("a lead's own decision shows as a decision entry and no card", async () => {
  test.setTimeout(180_000);
  const { rig } = await startLead("lead-decisions-entry");
  try {
    const { window } = rig;
    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
    await window.evaluate(
      // The lead asks in discuss, so its question follows "Intent and scope".
      (rootId) => globalThis.window.piApp.setLeadDecisionDefault(rootId, "understanding", "lead"),
      workspace.rootWorkspaceId ?? workspace.id,
    );
    await expect
      .poll(
        async () =>
          Object.keys((await getDesktopState(window)).leadDecisions.defaultsByWorkspace).length,
      )
      .toBe(1);

    await window.getByTestId("composer").fill(ASK);
    await window.keyboard.press("Enter");
    const entry = window.getByTestId("timeline-decision");
    await expect(entry).toHaveCount(1, { timeout: 60_000 });
    await expect(window.locator("[data-question-card]")).toHaveCount(0);
    await expect(window.getByRole("dialog")).toHaveCount(0);
    await expect(entry).toHaveAttribute("data-decided-by", "lead");
    for (const text of ["Decided by the lead", "Intent and scope", "Which store?", "Disk"]) {
      await expect(entry).toContainText(text);
    }
    await expect(entry).not.toContainText("The spec names disk.");
    await entry.getByTestId("event-box-toggle").click();
    for (const text of ["The spec names disk.", "None.", "Data survives a restart."]) {
      await expect(entry).toContainText(text);
    }
    await expect
      .poll(() =>
        rig.server.requests
          .at(-1)
          ?.messages.filter((message) => message.role === "tool")
          .map((message) => message.content)
          .join("\n"),
      )
      .toContain("Disk");

    const plain = window.getByTestId("timeline-custom-message").first();
    await expect(plain).toBeVisible();
    await expect(
      entry.locator("xpath=self::*[@data-testid='timeline-custom-message']"),
    ).toHaveCount(0);
    const background = (locator: typeof entry) =>
      locator.evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(await background(entry)).not.toBe(await background(plain));
  } finally {
    await rig.close();
  }
});

test("a lead asks the user against Lead decides, and the card shows its reason", async () => {
  test.setTimeout(180_000);
  const { rig } = await startLead("lead-decisions-ask-reason");
  try {
    const { window } = rig;
    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
    await window.evaluate(
      (rootId) => globalThis.window.piApp.setLeadDecisionDefault(rootId, "understanding", "lead"),
      workspace.rootWorkspaceId ?? workspace.id,
    );
    await expect
      .poll(
        async () =>
          Object.keys((await getDesktopState(window)).leadDecisions.defaultsByWorkspace).length,
      )
      .toBe(1);
    const lead = await selectedRef(window);

    await window.getByTestId("composer").fill(ASK_ANYWAY);
    await window.keyboard.press("Enter");
    const card = window.locator("[data-question-card]");
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card).toContainText("Which art style?");
    // The card's context is drawn in the transcript, above the options.
    const context = window.getByTestId("question-record-body");
    await expect(context).toContainText(
      "Why you are asked: The look is the user's taste. (Intent and scope is set to Lead decides.)",
    );
    await expect(context).toContainText("Four samples.");
    await expect(window.getByTestId("timeline-decision")).toHaveCount(0);
    await expect(
      window.locator(`.session-row[data-session-id="${lead.sessionId}"]`),
    ).toHaveAttribute("data-sidebar-indicator", "waiting");

    await answerCard(window, "Cartoon");
    await expect(card).toHaveCount(0);
    await expect
      .poll(() =>
        rig.server.requests
          .at(-1)
          ?.messages.filter((message) => message.role === "tool")
          .map((message) => message.content)
          .join("\n"),
      )
      .toContain('The user answered "Which art style?" with: Cartoon.');
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Asked." }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(window.getByTestId("timeline-decision")).toHaveCount(0);
  } finally {
    await rig.close();
  }
});
