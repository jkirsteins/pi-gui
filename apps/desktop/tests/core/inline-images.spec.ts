import { createServer } from "node:http";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  waitForWorkspaceByPath,
  writeSolidPng,
  writeTextFile,
  writeTinyPng,
} from "../helpers/electron-app";
import { appendMessagesToSessionFile, sessionFilePathFromCatalog } from "../helpers/session-file";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

const SCREENSHOT_DIR = process.env.PI_APP_INLINE_IMAGES_SHOTS_DIR?.trim();

async function imageFolder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "inline-images-"));
  await writeSolidPng(join(dir, "steps.png"), 120, 80, [200, 80, 40]);
  await writeSolidPng(join(dir, "board.png"), 120, 80, [40, 120, 200]);
  await writeSolidPng(join(dir, "with space.png"), 120, 80, [60, 180, 90]);
  await writeSolidPng(join(dir, "big.png"), 1600, 1000, [120, 90, 200]);
  await writeTextFile(join(dir, "fake.png"), "this is not an image");
  return dir;
}

/** Seeds one assistant message into a fresh thread and relaunches on it. */
async function launchWithAssistantMessage(
  name: string,
  assistantText: string,
): Promise<{ harness: Harness; window: Page; sessionRef: SessionRef }> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(name);
  const firstRun = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  let workspaceId = "";
  let sessionId = "";
  try {
    const window = await firstRun.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Inline images thread");
    const state = await getDesktopState(window);
    workspaceId = state.selectedWorkspaceId;
    sessionId = state.selectedSessionId;
  } finally {
    await firstRun.close();
  }
  const sessionFilePath = await sessionFilePathFromCatalog(userDataDir, { workspaceId, sessionId });
  await appendMessagesToSessionFile(sessionFilePath, [
    { role: "user", text: "Show me the screenshots." },
    { role: "assistant", text: assistantText },
  ]);
  const harness = await launchDesktop(userDataDir, { testMode: "background" });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  return { harness, window, sessionRef: { workspaceId, sessionId } };
}

async function askConfirm(harness: Harness, sessionRef: SessionRef, message: string) {
  await emitTestSessionEvent(harness, {
    type: "hostUiRequest",
    sessionRef,
    timestamp: new Date().toISOString(),
    request: { kind: "confirm", requestId: "image-card", title: "Approve the mockup", message },
  });
}

async function shot(window: Page, name: string) {
  if (SCREENSHOT_DIR) {
    await mkdir(SCREENSHOT_DIR, { recursive: true });
    await window.screenshot({ path: join(SCREENSHOT_DIR, name) });
  }
}

test("local markdown images show inline in messages and question cards", async () => {
  test.setTimeout(90_000);
  const dir = await imageFolder();
  const { harness, window, sessionRef } = await launchWithAssistantMessage(
    "inline-images-show",
    [
      `![Steps](${dir}/steps.png)`,
      `![Board](file://${dir}/board.png)`,
      `![Spaced](<${dir}/with space.png>)`,
    ].join("\n\n"),
  );
  try {
    const message = window.locator(".timeline-item--assistant", {
      has: window.getByTestId("inline-image"),
    });
    const images = message.locator("[data-testid=inline-image] img");
    await expect(images).toHaveCount(3);
    for (const [index, alt] of ["Steps", "Board", "Spaced"].entries()) {
      const image = images.nth(index);
      await expect(image).toHaveAttribute("alt", alt);
      await expect(image).toHaveAttribute("src", /^pi-gui-local-image:\/\//);
      await expect
        .poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth))
        .toBeGreaterThan(0);
    }
    await shot(window, "message-inline-images.png");

    await askConfirm(harness, sessionRef, `![Card](${dir}/big.png)\n\nPick one.`);
    const card = window.locator("[data-question-card]");
    const cardImage = card.locator("img");
    await expect(cardImage).toHaveCount(1);
    await expect(cardImage).toHaveAttribute("alt", "Card");
    await expect(cardImage).toHaveAttribute("src", /^pi-gui-local-image:\/\//);
    await expect
      .poll(() =>
        cardImage.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth),
      )
      .toBe(1600);
    const box = await cardImage.boundingBox();
    expect(box?.width ?? Infinity).toBeLessThanOrEqual(320);
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(160);
    await expect(card).toContainText("Pick one.");
    await shot(window, "question-card-inline-image.png");
  } finally {
    await harness.close();
  }
});

test("an image that cannot be shown leaves its alt text and source", async () => {
  test.setTimeout(90_000);
  const dir = await imageFolder();
  const png = await import("node:fs/promises").then((fs) => fs.readFile(join(dir, "steps.png")));
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.writeHead(200, { "content-type": "image/png" });
    response.end(png);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const remote = `http://127.0.0.1:${port}/x.png?leak=1`;
  const { harness, window } = await launchWithAssistantMessage(
    "inline-images-fallback",
    [
      `![Gone](${dir}/gone.png)`,
      `![Fake](${dir}/fake.png)`,
      "![Rel](rel/x.png)",
      `![Remote](${remote})`,
    ].join("\n\n"),
  );
  try {
    const message = window.locator(".timeline-item--assistant", {
      has: window.getByTestId("inline-image-missing").first(),
    });
    const fallbacks = message.getByTestId("inline-image-missing");
    await expect(fallbacks).toHaveCount(4);
    await expect(fallbacks.nth(0)).toContainText("Gone");
    await expect(fallbacks.nth(0)).toContainText(`${dir}/gone.png`);
    await expect(fallbacks.nth(1)).toContainText("Fake");
    await expect(fallbacks.nth(1)).toContainText(`${dir}/fake.png`);
    await expect(fallbacks.nth(2)).toContainText("Rel");
    await expect(fallbacks.nth(2)).toContainText("rel/x.png");
    await expect(fallbacks.nth(3)).toContainText("Remote");
    await expect(fallbacks.nth(3)).toContainText(remote);
    await expect(message.locator("img")).toHaveCount(0);
    await window.waitForTimeout(500);
    expect(requests).toEqual([]);
    await shot(window, "message-image-fallbacks.png");
  } finally {
    await harness.close();
    server.close();
  }
});

test("the image viewer steps through the images of one message", async () => {
  test.setTimeout(90_000);
  const dir = await imageFolder();
  const { harness, window, sessionRef } = await launchWithAssistantMessage(
    "inline-images-viewer",
    `![Steps](${dir}/steps.png)\n\n![Board](${dir}/board.png)`,
  );
  try {
    const viewer = window.getByTestId("image-viewer");
    const name = window.getByTestId("image-viewer-name");
    const previous = viewer.getByRole("button", { name: "Previous image" });
    const next = viewer.getByRole("button", { name: "Next image" });
    const message = window.locator(".timeline-item--assistant", {
      has: window.getByTestId("inline-image").first(),
    });

    await message.getByRole("button", { name: "View steps.png" }).click();
    await expect(name).toHaveText("steps.png");
    await expect(previous).toBeDisabled();
    await expect(next).toBeEnabled();
    await shot(window, "viewer-first-image.png");

    await next.click();
    await expect(name).toHaveText("board.png");
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();
    await shot(window, "viewer-second-image.png");

    await window.keyboard.press("ArrowLeft");
    await expect(name).toHaveText("steps.png");
    await window.keyboard.press("ArrowLeft");
    await expect(name).toHaveText("steps.png");
    await window.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);

    await askConfirm(harness, sessionRef, `![Card](${dir}/steps.png)`);
    await window
      .locator("[data-question-card]")
      .getByRole("button", { name: "View steps.png" })
      .click();
    await expect(name).toHaveText("steps.png");
    await expect(previous).toHaveCount(0);
    await expect(next).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
