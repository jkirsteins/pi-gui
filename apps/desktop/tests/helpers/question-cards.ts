import type { Locator, Page } from "@playwright/test";

/**
 * Answers the question card above the composer the way a user does: ticks the option, types the
 * text, and clicks Send. Pass a scope to pick one card when several are on screen.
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
    await card.getByTestId("question-card-text").fill(text);
  }
  await card.getByTestId("question-card-send").click();
}
