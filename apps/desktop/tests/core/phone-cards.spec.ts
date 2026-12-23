import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { designTabs } from "../../../../plugins/lifecycle/src/ask";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  allowAwaitingPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
  type InteractivePhone,
} from "../helpers/remote-bridge";
import { startStopWorkRig, userMessages } from "../helpers/stop-work-rig";
import { threadContext } from "../helpers/state-push-log";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

type Snapshot = Extract<Message, { type: "state_snapshot" }>;
type Change = Extract<Message, { type: "state_change" }>;
type Entry = NonNullable<NonNullable<Snapshot["content"]["transcript"]>["entries"][number]>;

const isSnapshot = (message: Message): message is Snapshot => message.type === "state_snapshot";
const isChange = (message: Message): message is Change => message.type === "state_change";

const TITLE = "Approve design: Runtime process";
const CHANGE_DIR = resolve(
  __dirname,
  "../../../../openspec/changes/archive/2026-12-09-pi-runtime-process",
);

const extensionSource = (logDir: string) => String.raw`
import { appendFileSync, readFileSync } from "node:fs";

const LOG = ${JSON.stringify(logDir)};

export default function approve(pi) {
  pi.registerTool({
    name: "approve_design",
    label: "Approve design",
    description: "Ask the user to approve the design",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const tabs = JSON.parse(readFileSync(LOG + "/tabs.json", "utf8"));
      const approved = await ctx.ui.confirm(${JSON.stringify(TITLE)}, "Design is ready.", { signal, tabs });
      appendFileSync(LOG + "/approvals.jsonl", JSON.stringify({ approved }) + "\n");
      return { content: [{ type: "text", text: approved ? "approved" : "not approved" }], details: {} };
    },
  });
}
`;

async function pairInteractive(harness: DesktopHarness, window: Page): Promise<InteractivePhone> {
  await turnOnPhoneAccess(window);
  const payload = await createRemotePairing(harness);
  const phone = await startInteractivePhone({
    payload,
    identity: newTestPhoneIdentity(),
    pair: true,
  });
  await allowAwaitingPhone(window);
  return phone;
}

test("a phone reads an approval in full and answers it, and the needs-you mark follows", async () => {
  test.setTimeout(240_000);
  const tabs = designTabs(CHANGE_DIR);
  expect(tabs).toHaveLength(3);
  const logDir = await makeUserDataDir("phone-cards-log-");
  await mkdir(logDir, { recursive: true });
  await writeFile(join(logDir, "tabs.json"), JSON.stringify(tabs));

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("phone-cards");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  await writeProjectExtension(workspacePath, "approve.ts", extensionSource(logDir));
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) =>
      userMessages(request).at(-1) === "start" && request.messages.at(-1)?.role === "user"
        ? { tool: "approve_design", args: {} }
        : { text: "Done." },
  });
  const { harness, window } = rig;
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: { thread: alphaId } });
    await phone.next(isSnapshot);

    const composer = window.getByTestId("composer");
    await composer.click();
    await composer.fill("start");
    await composer.press("Enter");

    const seen = {
      needs: false,
      card: undefined as
        { id: string; heading: string; options: string[]; close: string } | undefined,
      entry: undefined as Entry | undefined,
    };
    const track = (message: Message): boolean => {
      if (isSnapshot(message) || isChange(message)) {
        const { content } = message;
        if (content.threads?.some((thread) => thread.id === alphaId && thread.needs_you)) {
          seen.needs = true;
        }
        if (content.cards?.length === 1) seen.card = content.cards[0];
        const entry = content.transcript?.entries.find(
          (candidate) => candidate.kind === "question" && candidate.question?.outcome === undefined,
        );
        if (entry) seen.entry = entry;
      }
      return seen.needs && seen.card !== undefined && seen.entry !== undefined;
    };
    await phone.next(track, 60_000);
    expect(seen.card).toMatchObject({
      heading: TITLE,
      options: ["Confirm"],
      close: "cancel",
    });
    const questionId = seen.entry!.question!.id;
    expect(questionId).toBe(seen.card!.id);
    expect(seen.entry!.question!.sections).toEqual(tabs.map((tab) => tab.label));

    for (const [section, tab] of tabs.entries()) {
      let joined = "";
      let offset = 0;
      let total = Infinity;
      while (offset < total) {
        phone.send({
          type: "section_request",
          content: { thread: alphaId, question: questionId, section, offset },
        });
        const page = (await phone.next(
          (message) =>
            message.type === "section_page" &&
            message.content.section === section &&
            message.content.offset === offset,
        )) as Extract<Message, { type: "section_page" }>;
        total = page.content.total;
        joined += page.content.text;
        offset += Buffer.byteLength(page.content.text, "utf8");
      }
      expect(joined, tab.label).toBe(tab.markdown);
    }

    phone.send({
      type: "command",
      content: {
        id: "a1",
        thread: alphaId,
        action: { type: "answer", content: { card: seen.card!.id, option: 0, text: "ship it" } },
      },
    });
    const result = await phone.next(
      (message) => message.type === "command_result" && message.content.id === "a1",
    );
    expect(result).toEqual({ type: "command_result", content: { id: "a1", ok: true } });

    const closed = { cards: false, outcome: false, needs: false };
    await phone.next((message) => {
      if (isChange(message)) {
        if (message.content.cards?.length === 0) closed.cards = true;
        if (
          message.content.transcript?.entries.some(
            (entry) => entry.question?.id === questionId && entry.question.outcome === "Confirm",
          )
        ) {
          closed.outcome = true;
        }
        if (message.content.threads?.some((thread) => thread.id === alphaId && !thread.needs_you)) {
          closed.needs = true;
        }
      }
      return closed.cards && closed.outcome && closed.needs;
    }, 60_000);

    await expect(window.locator("[data-question-card]")).toHaveCount(0);
    await expect
      .poll(async () =>
        (await readFile(join(logDir, "approvals.jsonl"), "utf8").catch(() => ""))
          .split("\n")
          .filter(Boolean),
      )
      .toEqual([JSON.stringify({ approved: true })]);
    await expect
      .poll(() =>
        rig.server.requests
          .at(-1)
          ?.messages.slice(-2)
          .map((m) => [m.role, m.content]),
      )
      .toEqual([
        ["tool", "approved"],
        ["user", "ship it"],
      ]);
  } finally {
    await phone?.close();
    await rig.close();
  }
});
