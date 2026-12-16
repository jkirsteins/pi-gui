import type { Locator, Page } from "@playwright/test";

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
