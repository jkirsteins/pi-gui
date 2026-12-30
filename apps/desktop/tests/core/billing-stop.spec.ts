import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { getDesktopState, startThreadFromSurface } from "../helpers/electron-app";
import {
  EXTRA_USAGE_HEADERS,
  PLAN_HEADERS,
  setupFakeAnthropic,
  streamedReply,
} from "../helpers/fake-anthropic";
import { readOptionalLog } from "../helpers/notification-events";

const STOP =
  "This run stopped: this thread bills to Plan, but the Anthropic reply was billed to Extra usage. Nothing more is sent until you send again or pick another model or billing type.";

async function send(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

async function selectedSession(window: Page) {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  return workspace?.sessions.find((entry) => entry.id === state.selectedSessionId);
}

/** The texts of the user messages of a Messages API request, one entry per text block. */
function userTexts(body: string): string[] {
  const { messages } = JSON.parse(body) as {
    messages: { role: string; content: string | { type: string; text?: string }[] }[];
  };
  return messages
    .filter((message) => message.role === "user")
    .flatMap((message) =>
      typeof message.content === "string"
        ? [message.content]
        : message.content.flatMap((part) => (part.type === "text" ? [part.text ?? ""] : [])),
    );
}

test("the desktop shows the stop once and holds waiting messages over a restart", async () => {
  test.setTimeout(240_000);
  const app = await setupFakeAnthropic("billing-stop", ["anthropic/claude-haiku-4-5"]);
  const notificationLogPath = join(app.userDataDir, "notifications.jsonl");

  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  let headers = EXTRA_USAGE_HEADERS as Readonly<Record<string, string>>;
  let receiverId = "";
  let senderCalled = false;
  app.answer = async (body) => {
    if (body.includes("SENDER")) {
      const call = !senderCalled;
      senderCalled = true;
      return streamedReply(
        PLAN_HEADERS,
        call
          ? { tool: "send_message_to_thread", input: { thread_id: receiverId, message: "note 1" } }
          : { text: "sent it" },
      );
    }
    if (headers === PLAN_HEADERS) return streamedReply(headers, { text: "done" });
    await held;
    return streamedReply(headers, { tool: "bash", input: { command: "true" } });
  };
  const receiverRequests = () => app.bodies.filter((body) => !body.includes("SENDER"));

  try {
    let { window } = await app.launch({ notificationLogPath });
    await startThreadFromSurface(window, { prompt: "hello" });
    await expect.poll(() => receiverRequests().length, { timeout: 30_000 }).toBe(1);
    await send(window, "queued 1");
    await expect(window.getByTestId("queued-composer-message")).toContainText("queued 1");
    release();
    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText(STOP, { timeout: 30_000 });
    await expect.poll(async () => (await selectedSession(window))?.status).toBe("failed");
    receiverId = (await selectedSession(window))!.id;

    await startThreadFromSurface(window, { prompt: "SENDER" });
    await expect(transcript).toContainText("sent it", { timeout: 30_000 });
    const toolResult = app.bodies.filter((body) => body.includes("SENDER")).at(-1)!;
    expect(toolResult).toContain(`Queued message to thread ${receiverId}`);
    expect(receiverRequests()).toHaveLength(1);

    const notifications = (await readOptionalLog(notificationLogPath))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { sessionRef?: { sessionId: string }; body: string });
    const forReceiver = notifications.filter((entry) => entry.sessionRef?.sessionId === receiverId);
    expect(forReceiver, JSON.stringify(notifications)).toHaveLength(1);
    expect(forReceiver[0]!.body).toContain("This run stopped");
    await expect(window.getByTestId("limit-status")).toHaveCount(0);

    ({ window } = await app.launch({ notificationLogPath }));
    const { selectedWorkspaceId: workspaceId } = await getDesktopState(window);
    await window.evaluate((ref) => globalThis.window.piApp!.selectSession(ref), {
      workspaceId,
      sessionId: receiverId,
    });
    await expect.poll(async () => (await selectedSession(window))?.id).toBe(receiverId);
    await expect(window.getByTestId("queued-composer-message").first()).toContainText("queued 1");
    await window.waitForTimeout(3_000);
    expect(receiverRequests()).toHaveLength(1);

    headers = PLAN_HEADERS;
    await send(window, "go on");
    await expect(window.getByTestId("queued-composer-message")).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect
      .poll(async () => (await selectedSession(window))?.status, { timeout: 30_000 })
      .toBe("idle");
    const sent = userTexts(receiverRequests().at(-1)!);
    for (const text of ["go on", "queued 1", "note 1"]) {
      expect(sent.filter((entry) => entry.includes(text))).toHaveLength(1);
    }
    const position = (text: string) => sent.findIndex((entry) => entry.includes(text));
    expect(position("go on")).toBeLessThan(position("queued 1"));
  } finally {
    await app.close();
  }
});
