import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  getDesktopState,
  getSelectedTranscript,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  createChild,
  selectedRef,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const run = promisify(execFile);
const CARD = "Allow a forced git command?";

async function makeProject(name: string): Promise<string> {
  const repo = await makeGitWorkspace(name);
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  return repo;
}

const isLifecycleNote = (content: string) =>
  content.startsWith("Lifecycle:") ||
  content.startsWith("# Task state") ||
  /^The \w+( role)? runs on /.test(content);

const bash = (command: string) => ({ tool: "bash", args: { command } }) as const;

/** The reviewer runs each command in turn, then ends; a note that the app stopped repeats the last one. */
async function reviewerScript(
  commands: readonly string[],
  request: ScriptedChatRequest,
  holdSecond?: Promise<void>,
) {
  const lastUser = [...request.messages]
    .reverse()
    .find((message) => message.role === "user" && !isLifecycleNote(message.content));
  const last = request.messages.at(-1);
  const results = request.messages.filter((message) => message.role === "tool").length;
  if (
    lastUser?.content.includes("The app stopped while this thread waited") &&
    last?.role !== "tool"
  )
    return bash(commands[0]!);
  if (results >= commands.length) return { text: "Reviewer finished." };
  if (results === 1) await holdSecond;
  return bash(commands[results]!);
}

function replyFor(
  reviewerCommands: readonly string[],
  lead?: (request: ScriptedChatRequest) => unknown,
  holdSecond?: Promise<void>,
) {
  return async (request: ScriptedChatRequest) => {
    const first = userMessages(request)[0] ?? "";
    if (first.startsWith("Role: reviewer"))
      return (await reviewerScript(reviewerCommands, request, holdSecond)) as never;
    const custom = lead?.(request);
    if (custom) return custom as never;
    return { text: "Lead reply." };
  };
}

async function startRig(project: string, reply: ReturnType<typeof replyFor>, userDataDir?: string) {
  const rig = await startStopWorkRig({
    workspacePath: project,
    reply,
    ...(userDataDir ? { userDataDir } : {}),
  });
  await waitForWorkspaceByPath(rig.window, project);
  return rig;
}

async function startTaskLead(window: Page): Promise<SessionRef> {
  await startThreadFromSurface(window, { environment: "worktree", prompt: "Ship it" });
  await expect(window.locator(".timeline-item--assistant")).toHaveCount(1, { timeout: 60_000 });
  return selectedRef(window);
}

async function worktreeOf(window: Page, ref: SessionRef): Promise<string> {
  const state = await getDesktopState(window);
  return state.workspaces.find((workspace) => workspace.id === ref.workspaceId)!.path;
}

async function childOfLead(
  rig: StopWorkRig,
  lead: SessionRef,
  prompt: string,
): Promise<SessionRef> {
  const created = await createChild(rig.harness, lead, prompt);
  const childSessionId = String(created.details?.childSessionId);
  let found: SessionRef | undefined;
  await expect
    .poll(async () => {
      const link = (await getDesktopState(rig.window)).childThreadLinks.find(
        (entry) => entry.childSessionId === childSessionId,
      );
      found = link && { workspaceId: link.childWorkspaceId, sessionId: link.childSessionId };
      return Boolean(found);
    })
    .toBe(true);
  return found!;
}

const staged = (cwd: string) =>
  execFileSync("git", ["diff", "--cached", "--name-only"], { cwd, encoding: "utf8" });

const pendingDialogs = async (window: Page, ref: SessionRef) =>
  (await getDesktopState(window)).sessionExtensionUiBySession[`${ref.workspaceId}:${ref.sessionId}`]
    ?.pendingDialogs ?? [];

const tab = (window: Page, name: string) =>
  window.getByRole("tablist", { name: "Task threads" }).getByRole("tab", { name, exact: true });
const rowOf = (window: Page, ref: SessionRef) =>
  window.locator(`.session-row[data-session-id="${ref.sessionId}"]`);
const records = (window: Page) => window.getByTestId("question-record").filter({ hasText: CARD });

async function prepare(
  name: string,
  commands: readonly string[],
  lead?: Parameters<typeof replyFor>[1],
  holdSecond?: Promise<void>,
) {
  const rig = await startRig(await makeProject(name), replyFor(commands, lead, holdSecond));
  const leadRef = await startTaskLead(rig.window);
  const path = await worktreeOf(rig.window, leadRef);
  await writeFile(join(path, "notes.md"), "notes\n");
  await writeFile(join(path, "other.md"), "other\n");
  return { rig, leadRef, path };
}

const NOTES = "git add -f notes.md && echo staged-notes";
const OTHER = "git add -f other.md && echo staged-other";

test("a worker's forced git card is answered in the lead thread", async () => {
  test.setTimeout(300_000);
  let releaseSecond!: () => void;
  const holdSecond = new Promise<void>((resolve) => (releaseSecond = resolve));
  const { rig, leadRef, path } = await prepare(
    "sub-cards-lead",
    [NOTES, OTHER],
    undefined,
    holdSecond,
  );
  const { window } = rig;
  try {
    const reviewer = await childOfLead(rig, leadRef, "Role: reviewer | Effort: low | Task: Review");
    await tab(window, "Lead").click();
    const card = window.locator("[data-question-card]");
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card).toContainText(CARD);
    await expect(card.getByTestId("question-card-from")).toHaveText("Reviewer");
    await expect(card.getByTestId("question-card-subtask")).toHaveCount(0);
    await expect(records(window)).toHaveCount(1);
    await expect(records(window)).toHaveAttribute("data-open", "true");
    await expect(records(window).getByTestId("question-record-from")).toHaveText("Reviewer");
    await expect(rowOf(window, leadRef)).toHaveAttribute("data-sidebar-indicator", "waiting");
    expect(staged(path)).not.toContain("notes.md");

    await answerCard(window, "Allow once");
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogs(window, reviewer)).toHaveLength(0);
    await expect.poll(() => staged(path), { timeout: 60_000 }).toContain("notes.md");
    await expect(records(window).first().getByTestId("question-record-outcome")).toHaveText(
      "Allow once",
    );
    await expect(records(window).first().getByTestId("question-record-from")).toHaveText(
      "Reviewer",
    );

    await tab(window, "Reviewer").click();
    await expect(card).toHaveCount(0);
    await expect(
      window
        .getByTestId("question-record")
        .filter({ hasText: CARD })
        .first()
        .getByTestId("question-record-outcome"),
    ).toHaveText("Allow once");
    await expect(window.getByTestId("question-record-from")).toHaveCount(0);
    expect(JSON.stringify((await getSelectedTranscript(window))?.transcript)).toContain(
      "staged-notes",
    );

    releaseSecond();
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card).toContainText(CARD);
    await card.getByRole("checkbox", { name: "Refuse", exact: true }).click();
    await expect(card).toHaveCount(0);
    await expect
      .poll(async () => JSON.stringify((await getSelectedTranscript(window))?.transcript))
      .toContain("The user refused this forced git command");
    expect(staged(path)).not.toContain("other.md");

    await tab(window, "Lead").click();
    await expect(card).toHaveCount(0);
    await expect(rowOf(window, leadRef)).not.toHaveAttribute("data-sidebar-indicator", "waiting");
    await expect(records(window)).toHaveCount(2);
    await expect(records(window).nth(1).getByTestId("question-record-outcome")).toHaveText(
      "Refuse",
    );
    await expect(records(window).nth(1).getByTestId("question-record-from")).toHaveText("Reviewer");
  } finally {
    await rig.close();
  }
});

test("on lead decides the task lead answers a worker's forced git card", async () => {
  test.setTimeout(300_000);
  const { rig, leadRef, path } = await prepare("sub-cards-decides", [NOTES], (request) => {
    const last = [...request.messages]
      .reverse()
      .find(
        (message) =>
          message.role === "tool" || (message.role === "user" && !isLifecycleNote(message.content)),
      );
    if (last?.role !== "user" || !last.content.includes("Question id:")) return undefined;
    return {
      tool: "answer_subtask_question",
      args: {
        question_id: /Question id: (\S+)/.exec(last.content)![1],
        answer: "Allow once",
        decided_by: "workflow",
        reason: "The review log must be staged.",
        cost: "None.",
        impact: "The log is committed.",
      },
    };
  });
  const { window } = rig;
  try {
    const workspace = (await getDesktopState(window)).workspaces.find(
      (entry) => entry.id === leadRef.workspaceId,
    )!;
    await window.evaluate(
      (rootId) => globalThis.window.piApp.setLeadDecisionDefault(rootId, "question", "lead"),
      workspace.rootWorkspaceId ?? workspace.id,
    );
    await expect
      .poll(
        async () =>
          Object.keys((await getDesktopState(window)).leadDecisions.defaultsByWorkspace).length,
      )
      .toBe(1);
    const reviewer = await childOfLead(rig, leadRef, "Role: reviewer | Effort: low | Task: Review");
    await tab(window, "Lead").click();
    const messages = window.getByTestId("thread-message-row").filter({ hasText: `Card: ${CARD}` });
    await expect(messages).toHaveCount(1, { timeout: 60_000 });
    await expect(messages.getByTestId("thread-message-preview")).toHaveText(`Card: ${CARD}`);
    const relayed = (await getSelectedTranscript(window))!.transcript.filter(
      (item) => "text" in item && item.text.includes("Question id:"),
    );
    expect(relayed).toHaveLength(1);
    const text = (relayed[0] as { text: string }).text;
    for (const part of ["Reviewer", "Options: Allow once | Refuse", "answer_subtask_question"])
      expect(text).toContain(part);

    await expect.poll(() => staged(path), { timeout: 60_000 }).toContain("notes.md");
    await expect.poll(() => pendingDialogs(window, reviewer)).toHaveLength(0);
    const decision = window.getByTestId("timeline-decision");
    await expect(decision).toHaveCount(1, { timeout: 60_000 });
    await expect(decision).toHaveAttribute("data-decided-by", "lead");
    await decision.getByTestId("event-box-toggle").click();
    for (const part of [
      "Decided by the lead",
      "Other questions",
      CARD,
      "Allow once",
      "Reviewer",
      "The review log must be staged.",
      "None.",
      "The log is committed.",
    ])
      await expect(decision).toContainText(part);
    await expect(window.getByTestId("question-record")).toHaveCount(0);
    await expect(window.locator("[data-question-card]")).toHaveCount(0);

    await tab(window, "Reviewer").click();
    await expect(window.getByTestId("timeline-decision")).toContainText("Decided by the lead");
    await expect(window.getByTestId("timeline-decision")).toContainText("Allow once");
    expect(JSON.stringify((await getSelectedTranscript(window))?.transcript)).toContain(
      "staged-notes",
    );
  } finally {
    await rig.close();
  }
});

test("a worker's card open at a restart shows in the lead again", async () => {
  test.setTimeout(400_000);
  const project = await makeProject("sub-cards-restart");
  const reply = replyFor([NOTES]);
  const first = await startRig(project, reply);
  const leadRef = await startTaskLead(first.window);
  const path = await worktreeOf(first.window, leadRef);
  await writeFile(join(path, "notes.md"), "notes\n");
  let userDataDir: string;
  try {
    await childOfLead(first, leadRef, "Role: reviewer | Effort: low | Task: Review");
    await tab(first.window, "Lead").click();
    await expect(first.window.locator("[data-question-card]")).toContainText(CARD, {
      timeout: 60_000,
    });
    userDataDir = first.userDataDir;
  } finally {
    await first.close();
  }

  const second = await startRig(project, reply, userDataDir);
  const { window } = second;
  try {
    await rowOf(window, leadRef).click();
    const card = window.locator("[data-question-card]");
    await expect(card).toHaveCount(1, { timeout: 90_000 });
    await expect(card).toContainText(CARD);
    await expect(card.getByTestId("question-card-from")).toHaveText("Reviewer");
    await expect(records(window)).toHaveCount(2);
    await expect(records(window).nth(0).getByTestId("question-record-outcome")).toHaveText(
      "Not answered",
    );
    await expect(records(window).nth(1)).toHaveAttribute("data-open", "true");
    await answerCard(window, "Allow once");
    await expect.poll(() => staged(path), { timeout: 60_000 }).toContain("notes.md");
    await expect(card).toHaveCount(0);
  } finally {
    await second.close();
  }
});
