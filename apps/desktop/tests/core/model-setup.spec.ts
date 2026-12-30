import { expect, test, type Page } from "@playwright/test";
import { getDesktopState, openNewThread, startThreadFromSurface } from "../helpers/electron-app";
import {
  API,
  apiRequest,
  expectRunEnded,
  KEY,
  selectedSession,
  setupBillingApp,
} from "../helpers/anthropic-billing";

async function openSetup(window: Page) {
  await window.locator(".sidebar").getByRole("button", { name: "New thread", exact: true }).click();
  const panel = window.getByTestId("model-setup-panel");
  await expect(panel).toBeVisible();
  return panel;
}

test("a new user sets up Anthropic and starts a thread", async () => {
  test.setTimeout(150_000);
  const app = await setupBillingApp("model-setup", [], { empty: true });
  try {
    const { window } = await app.launch();
    const panel = await openSetup(window);
    await expect(window.getByTestId("new-thread-composer")).toHaveCount(0);
    const done = panel.getByRole("button", { name: "Done", exact: true });
    await expect(done).toBeDisabled();

    const maker = (name: string) =>
      panel.locator("details", { has: window.locator("summary", { hasText: name }) });
    await panel.locator("summary", { hasText: "OpenAI" }).click();
    await expect(maker("OpenAI").getByRole("button", { name: "Login", exact: true })).toHaveCount(
      1,
    );
    await expect(maker("OpenAI").getByRole("button", { name: "Set API key" })).toHaveCount(1);

    await panel.locator("summary", { hasText: "Anthropic" }).click();
    await maker("Anthropic").getByRole("button", { name: "Set API key" }).click();
    const dialog = window.getByTestId("provider-api-key-dialog");
    await dialog.locator("input").fill(KEY);
    await dialog.getByRole("button", { name: "Set API key", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(panel).toBeVisible();

    await panel
      .getByRole("combobox", { name: "Default model", exact: true })
      .selectOption({ label: API });
    const effort = panel.getByRole("combobox", { name: "Reasoning", exact: true });
    await effort.selectOption("low");
    await expect(effort).toHaveValue("low");
    await done.click();
    await expect(panel).toHaveCount(0);

    await startThreadFromSurface(window, { prompt: "first thread" });
    await expect.poll(() => app.requests.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expectRunEnded(window);
    app.requests.forEach((request) => expect(request).toEqual(apiRequest));
    expect((await selectedSession(window))?.config).toMatchObject({
      provider: "anthropic",
      modelId: "claude-haiku-4-5",
      thinkingLevel: "low",
    });
  } finally {
    await app.close();
  }
});

test("a skipped setup stays away after a restart", async () => {
  test.setTimeout(150_000);
  const app = await setupBillingApp("model-setup-skip", [], { empty: true });
  try {
    let { window } = await app.launch();
    const panel = await openSetup(window);
    await panel.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    await expect(panel).toHaveCount(0);

    ({ window } = await app.launch());
    await openNewThread(window);
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    await expect(window.getByTestId("model-setup-panel")).toHaveCount(0);
    expect((await getDesktopState(window)).modelSetupOpen).toBe(false);
  } finally {
    await app.close();
  }
});
