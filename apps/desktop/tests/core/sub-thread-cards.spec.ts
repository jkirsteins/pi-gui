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

/** The reviewer runs each command in turn, then ends; the answer to a card shown again after a restart repeats the first one. */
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
    lastUser?.content.includes(
      "The user answered a card that was still open when the app stopped",
    ) &&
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
const OWN = "May the reviewer commit a file that git ignores?";
const ALLOW = "Allow it once (recommended)";

/** The newest message a model request ends with, lifecycle notes left out. */
const lastTurn = (request: ScriptedChatRequest) =>
  [...request.messages]
    .reverse()
    .find(
      (message) =>
        message.role === "tool" || (message.role === "user" && !isLifecycleNote(message.content)),
    );

/** The lead puts each card it is sent to the user in its own words, then ends its turn. */
function leadPutsToUser(request: ScriptedChatRequest) {
  const last = lastTurn(request);
  if (last?.role === "tool" && last.content.includes("The card is open for the user"))
    return { text: "I put the reviewer's request to you." };
  if (last?.role !== "user" || !last.content.includes("Question id:")) return undefined;
  return {
    tool: "put_subtask_question_to_user",
    args: {
      question_id: /Question id: (\S+)/.exec(last.content)![1],
      question: OWN,
      context: "The review log is in a file that git ignores. The reviewer wants to commit it.",
      options: [
        { label: ALLOW, answer: "Allow once" },
        { label: "Do not allow it", answer: "Refuse" },
      ],
    },
  };
}

const ownRecords = (window: Page) => window.getByTestId("question-record").filter({ hasText: OWN });

test("a task lead puts its worker's forced git card to the user in its own words", async () => {
  test.setTimeout(300_000);
  let releaseSecond!: () => void;
  const holdSecond = new Promise<void>((resolve) => (releaseSecond = resolve));
  const { rig, leadRef, path } = await prepare(
    "sub-cards-lead",
    [NOTES, OTHER],
    leadPutsToUser,
    holdSecond,
  );
  const { window } = rig;
  try {
    const reviewer = await childOfLead(rig, leadRef, "Role: reviewer | Effort: low | Task: Review");
    await tab(window, "Lead").click();
    const card = window.locator("[data-question-card]");
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card).toContainText(OWN);
    // The card holds the heading and the options. Its context shows in the open record.
    await expect(ownRecords(window)).toContainText("The reviewer wants to commit it.");
    await expect(ownRecords(window)).toContainText(`Its own question: "${CARD}"`);
    await expect(ownRecords(window)).toContainText(`${ALLOW}: "Allow once"`);
    await expect(card.getByTestId("question-card-from")).toHaveText("Reviewer");
    await expect(card.getByTestId("question-card-subtask")).toHaveCount(0);
    const messages = window.getByTestId("thread-message-row").filter({ hasText: `Card: ${CARD}` });
    await expect(messages).toHaveCount(1);
    const relayed = (await getSelectedTranscript(window))!.transcript.filter(
      (item) => "text" in item && item.text.includes("Question id:"),
    );
    expect(relayed).toHaveLength(1);
    for (const part of [
      "This card is shown by the Reviewer thread of this task.",
      "Options: Allow once | Refuse",
      "Other questions is set to Ask me for this thread, so the user decides and you do not.",
      "put_subtask_question_to_user",
    ])
      expect((relayed[0] as { text: string }).text).toContain(part);
    // The lead's turn is over while its card is open: the card does not block the lead.
    await expect(window.locator(".timeline-item--assistant").last()).toContainText(
      "I put the reviewer's request to you.",
    );
    await expect(card).toHaveCount(1);
    await expect(ownRecords(window)).toHaveCount(1);
    await expect(ownRecords(window)).toHaveAttribute("data-open", "true");
    await expect(ownRecords(window).getByTestId("question-record-from")).toHaveText("Reviewer");
    // The lead's thread holds the record of its own card only, not a copy of the reviewer's.
    await expect(window.getByTestId("question-record")).toHaveCount(1);
    await expect(rowOf(window, leadRef)).toHaveAttribute("data-sidebar-indicator", "waiting");
    expect(staged(path)).not.toContain("notes.md");

    await answerCard(window, ALLOW);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogs(window, reviewer)).toHaveLength(0);
    await expect.poll(() => staged(path), { timeout: 60_000 }).toContain("notes.md");
    await expect(ownRecords(window).getByTestId("question-record-outcome")).toHaveText(ALLOW);
    await expect
      .poll(async () => JSON.stringify((await getSelectedTranscript(window))?.transcript))
      .toContain(`Answered a card from the Reviewer thread: ${CARD}`);
    const leadText = JSON.stringify((await getSelectedTranscript(window))?.transcript);
    for (const part of ["Answer: Allow once", "Decided by: the user"])
      expect(leadText).toContain(part);

    await tab(window, "Reviewer").click();
    await expect(card).toHaveCount(0);
    await expect(records(window).first().getByTestId("question-record-outcome")).toHaveText(
      "Allow once",
    );
    await expect(window.getByTestId("question-record-from")).toHaveCount(0);
    const reviewerText = JSON.stringify((await getSelectedTranscript(window))?.transcript);
    expect(reviewerText).toContain("staged-notes");
    expect(reviewerText).toContain("Decided by the user, passed on by the task lead: Allow once");

    // The reviewer's own card stays answerable in its own thread. The lead's card about it then closes.
    releaseSecond();
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card).toContainText(CARD);
    await expect
      .poll(async () => (await pendingDialogs(window, leadRef)).length, { timeout: 60_000 })
      .toBe(1);
    await card.getByRole("checkbox", { name: "Refuse", exact: true }).click();
    await expect(card).toHaveCount(0);
    await expect
      .poll(async () => JSON.stringify((await getSelectedTranscript(window))?.transcript))
      .toContain("The user refused this forced git command");
    expect(staged(path)).not.toContain("other.md");
    await expect.poll(() => pendingDialogs(window, leadRef)).toHaveLength(0);

    await tab(window, "Lead").click();
    await expect(card).toHaveCount(0);
    await expect(rowOf(window, leadRef)).not.toHaveAttribute("data-sidebar-indicator", "waiting");
    await expect(ownRecords(window)).toHaveCount(2);
    await expect(ownRecords(window).nth(1).getByTestId("question-record-outcome")).toHaveText(
      "Not answered",
    );
  } finally {
    await rig.close();
  }
});

test("a reply in text to the lead's card reaches the lead, which passes the user's decision on", async () => {
  test.setTimeout(300_000);
  const { rig, leadRef, path } = await prepare("sub-cards-reply", [NOTES], (request) => {
    // The notice and the user's own message may come in either order.
    const notice = request.messages.find(
      (message) => message.role === "user" && message.content.includes("without a pick"),
    );
    if (!notice) return leadPutsToUser(request);
    const passedOn = request.messages.some(
      (message) => message.role === "tool" && message.content.includes("The answer went to"),
    );
    if (passedOn) return { text: "I told the reviewer not to." };
    return {
      tool: "answer_subtask_question",
      args: {
        question_id: /about question (\S+) without/.exec(notice.content)![1],
        answer: "Refuse",
        decided_by: "user",
        reason: "The user said: keep that file out of git.",
      },
    };
  });
  const { window } = rig;
  try {
    const reviewer = await childOfLead(rig, leadRef, "Role: reviewer | Effort: low | Task: Review");
    await tab(window, "Lead").click();
    const card = window.locator("[data-question-card]");
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card).toContainText(OWN);

    const composer = window.getByTestId("composer");
    await composer.click();
    await composer.fill("Keep that file out of git.");
    await composer.press("Enter");

    await expect(card).toHaveCount(0);
    await expect(
      window.locator(".timeline-item--user").filter({ hasText: "Keep that file out of git." }),
    ).toHaveCount(1);
    await expect(ownRecords(window).getByTestId("question-record-outcome")).toHaveText(
      "Answered in text",
    );
    await expect.poll(() => pendingDialogs(window, reviewer), { timeout: 60_000 }).toHaveLength(0);
    await expect
      .poll(async () => JSON.stringify((await getSelectedTranscript(window))?.transcript), {
        timeout: 60_000,
      })
      .toContain("The user said: keep that file out of git.");
    expect(staged(path)).not.toContain("notes.md");
    await tab(window, "Reviewer").click();
    await expect
      .poll(async () => JSON.stringify((await getSelectedTranscript(window))?.transcript))
      .toContain("The user refused this forced git command");
  } finally {
    await rig.close();
  }
});

test("on lead decides the task lead answers a worker's forced git card", async () => {
  test.setTimeout(300_000);
  const { rig, leadRef, path } = await prepare("sub-cards-decides", [NOTES], (request) => {
    const last = lastTurn(request);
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

test("a worker's card open at a restart shows in the lead again, and the pick still reaches the worker", async () => {
  test.setTimeout(400_000);
  const project = await makeProject("sub-cards-restart");
  const reply = replyFor([NOTES], leadPutsToUser);
  const first = await startRig(project, reply);
  const leadRef = await startTaskLead(first.window);
  const path = await worktreeOf(first.window, leadRef);
  await writeFile(join(path, "notes.md"), "notes\n");
  let userDataDir: string;
  let reviewer: SessionRef;
  /** How many user messages the lead's model had seen before the restart. */
  let leadMessages: number;
  try {
    reviewer = await childOfLead(first, leadRef, "Role: reviewer | Effort: low | Task: Review");
    await tab(first.window, "Lead").click();
    await expect(first.window.locator("[data-question-card]")).toContainText(OWN, {
      timeout: 60_000,
    });
    await expect(first.window.locator(".timeline-item--assistant").last()).toContainText(
      "I put the reviewer's request to you.",
    );
    leadMessages = Math.max(
      ...first.server.requests
        .filter((request) => !(userMessages(request)[0] ?? "").startsWith("Role: reviewer"))
        .map((request) => userMessages(request).length),
    );
    userDataDir = first.userDataDir;
  } finally {
    await first.close();
  }

  const second = await startRig(project, reply, userDataDir);
  const { window } = second;
  try {
    await rowOf(window, leadRef).click();
    const card = window.locator("[data-question-card]");
    // Both cards are shown again as they were: the lead's own card, and the reviewer's under it.
    await expect(card).toHaveCount(1, { timeout: 120_000 });
    await expect(card).toContainText(OWN);
    await expect(card.getByTestId("question-card-from")).toHaveText("Reviewer");
    await expect(ownRecords(window)).toHaveCount(1);
    await expect(ownRecords(window)).toHaveAttribute("data-open", "true");
    await expect.poll(() => pendingDialogs(window, reviewer)).toHaveLength(1);

    await answerCard(window, ALLOW);
    await expect(card).toHaveCount(0);
    await expect(ownRecords(window).getByTestId("question-record-outcome")).toHaveText(ALLOW);
    await expect.poll(() => staged(path), { timeout: 90_000 }).toContain("notes.md");
    await expect.poll(() => pendingDialogs(window, reviewer)).toHaveLength(0);
    // The app passed the pick on by itself: the lead was sent neither the card nor its answer again.
    const sentToLead = second.server.requests
      .filter((request) => !(userMessages(request)[0] ?? "").startsWith("Role: reviewer"))
      .flatMap((request) => userMessages(request).slice(leadMessages));
    expect(
      sentToLead.filter(
        (text) => text.includes("Question id:") || text.includes("still open when the app stopped"),
      ),
    ).toEqual([]);
  } finally {
    await second.close();
  }
});
