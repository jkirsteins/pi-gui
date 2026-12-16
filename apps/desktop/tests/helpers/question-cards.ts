import type { Locator, Page } from "@playwright/test";
import { questionOf, type HostUiRequest, type SessionRef } from "@pi-gui/session-driver";
import { emitTestSessionEvents, type launchDesktop } from "./electron-app";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

/** Injects a question the way the driver emits it: the request, and its record without an outcome. */
export async function askWithRecord(
  harness: Harness,
  sessionRef: SessionRef,
  request: HostUiRequest,
): Promise<void> {
  const question = questionOf(request);
  if (!question) throw new Error("Expected a confirmation or a choice");
  const timestamp = new Date().toISOString();
  await emitTestSessionEvents(harness, [
    { type: "hostUiRequest", sessionRef, timestamp, request },
    {
      type: "transcriptItemAppended",
      sessionRef,
      timestamp,
      item: {
        kind: "question",
        id: `question:${request.requestId}`,
        requestId: request.requestId,
        createdAt: timestamp,
        question,
      },
    },
  ]);
}

/**
 * Answers the question card in the message box the way a user does: ticks the option, types the
 * text in the message box, and clicks its send button. Pass a scope to pick one card when several
 * are on screen.
 */
export async function answerCard(
  window: Page,
  option: string | undefined,
  text?: string,
  scope?: Locator,
): Promise<void> {
  const card = scope ?? window.locator("[data-question-card]");
  if (option !== undefined) {
    await card.getByRole("checkbox", { name: option, exact: true }).click();
  }
  if (text !== undefined) {
    await window.getByTestId("composer").fill(text);
  }
  await window.getByTestId("send").click();
}
