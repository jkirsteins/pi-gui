import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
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
  seedTranscriptMessages,
  waitForWorkspaceByPath,
  writeSolidPng,
  writeTextFile,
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
  await writeSolidPng(join(dir, "wide.png"), 2000, 500, [220, 170, 40]);
  await writeSolidPng(join(dir, "first.png"), 120, 80, [90, 90, 90]);
  await writeSolidPng(join(dir, "last.png"), 120, 80, [30, 160, 160]);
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

/** Asks the way `ask_user` does: a select whose context sits below the title's first line. */
async function askSelect(harness: Harness, sessionRef: SessionRef, context: string) {
  await emitTestSessionEvent(harness, {
    type: "hostUiRequest",
    sessionRef,
    timestamp: new Date().toISOString(),
    request: {
      kind: "select",
      requestId: "image-card",
      title: `Which mockup?\n\n${context}`,
      options: ["A", "B"],
    },
  });
}

/** Launches on a fresh thread with nothing seeded. */
async function launchOnFreshThread(
  name: string,
): Promise<{ harness: Harness; window: Page; sessionRef: SessionRef }> {
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  await createNamedThread(window, "Inline images thread");
  const state = await getDesktopState(window);
  return {
    harness,
    window,
    sessionRef: { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId },
  };
}

const naturalWidth = (image: ReturnType<Page["locator"]>) =>
  image.evaluate((node: HTMLImageElement) => (node.complete ? node.naturalWidth : 0));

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

    await askSelect(
      harness,
      sessionRef,
      `![Card](${dir}/big.png)\n\n![Wide](${dir}/wide.png)\n\nPick one.`,
    );
    const body = window.getByTestId("question-card-body");
    const cardImage = body.getByRole("img", { name: "Card" });
    await expect(cardImage).toHaveAttribute("src", /^pi-gui-local-image:\/\//);
    await expect.poll(() => naturalWidth(cardImage)).toBe(1600);
    const box = await cardImage.boundingBox();
    expect(box?.width ?? Infinity).toBeLessThanOrEqual(320);
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(160);
    const wide = body.getByRole("img", { name: "Wide" });
    await expect(wide).toHaveAttribute("src", /^pi-gui-local-image:\/\//);
    await expect.poll(() => naturalWidth(wide)).toBe(2000);
    const wideBox = await wide.boundingBox();
    expect(wideBox?.width ?? 0).toBeGreaterThanOrEqual(319);
    expect(wideBox?.width ?? Infinity).toBeLessThanOrEqual(321);
    expect(wideBox?.height ?? Infinity).toBeLessThanOrEqual(160);
    await expect(body).toContainText("Pick one.");
    await shot(window, "question-card-inline-image.png");
  } finally {
    await harness.close();
  }
});

test("an image that cannot be shown leaves its alt text and source", async () => {
  test.setTimeout(90_000);
  const dir = await imageFolder();
  const png = await readFile(join(dir, "steps.png"));
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.writeHead(200, { "content-type": "image/png" });
    response.end(png);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const origin = `http://127.0.0.1:${port}`;
  const remote = `${origin}/x.png?leak=1`;
  const text = [
    `![Gone](${dir}/gone.png)`,
    `![Fake](${dir}/fake.png)`,
    "![Rel](rel/x.png)",
    `![Remote](${remote})`,
    `![Ok](${dir}/steps.png)`,
  ].join("\n\n");
  const { harness, window } = await launchOnFreshThread("inline-images-fallback");
  try {
    // Record every request the window starts to the server, from before the message exists.
    await harness.electronApp.evaluate(({ session }, serverOrigin) => {
      const hits: string[] = [];
      (globalThis as { remoteHits?: string[] }).remoteHits = hits;
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: [`${serverOrigin}/*`] },
        (details, callback) => {
          hits.push(details.url);
          callback({ cancel: true });
        },
      );
    }, origin);
    await seedTranscriptMessages(harness, window, { count: 1, textFactory: () => text });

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
    const ok = message.getByRole("img", { name: "Ok" });
    await expect.poll(() => naturalWidth(ok)).toBeGreaterThan(0);
    await expect(message.locator("img")).toHaveCount(1);
    expect(
      await window.evaluate(
        (serverOrigin) =>
          document.querySelectorAll(`[src^="${serverOrigin}"], [href^="${serverOrigin}"]`).length,
        origin,
      ),
    ).toBe(0);
    expect(
      await harness.electronApp.evaluate(
        () => (globalThis as { remoteHits?: string[] }).remoteHits,
      ),
    ).toEqual([]);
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
    await expect(previous).toBeFocused();
    await shot(window, "viewer-focus-after-next.png");
    await window.keyboard.press("Shift+Tab");
    expect(await viewer.evaluate((element) => element.contains(document.activeElement))).toBe(true);

    await window.keyboard.press("ArrowLeft");
    await expect(name).toHaveText("steps.png");
    await window.keyboard.press("ArrowLeft");
    await expect(name).toHaveText("steps.png");
    await window.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);

    await askSelect(harness, sessionRef, `![Card](${dir}/steps.png)`);
    await window
      .getByTestId("question-card-body")
      .getByRole("button", { name: "View steps.png" })
      .click();
    await expect(name).toHaveText("steps.png");
    await expect(previous).toHaveCount(0);
    await expect(next).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("an image that is still loading when the viewer opens is not in its group", async () => {
  test.setTimeout(90_000);
  const dir = await imageFolder();
  const { harness, window, sessionRef } = await launchOnFreshThread("inline-images-pending");
  try {
    // Hold main's open of missing.png until the test releases it.
    await harness.electronApp.evaluate(() => {
      const fs = process.getBuiltinModule("fs");
      const open = fs.promises.open;
      const held = new Promise<void>((resolve) => {
        (globalThis as { releaseHeldImage?: () => void }).releaseHeldImage = resolve;
      });
      fs.promises.open = (async (...args: Parameters<typeof open>) => {
        if (String(args[0]).endsWith("missing.png")) {
          (globalThis as { sawHeldImage?: boolean }).sawHeldImage = true;
          await held;
        }
        return open(...args);
      }) as typeof open;
    });
    const release = () =>
      harness.electronApp.evaluate(() =>
        (globalThis as { releaseHeldImage?: () => void }).releaseHeldImage?.(),
      );
    try {
      await askSelect(
        harness,
        sessionRef,
        `![First](${dir}/first.png)\n\n![Missing](${dir}/missing.png)\n\n![Last](${dir}/last.png)`,
      );
      const body = window.getByTestId("question-card-body");
      await expect
        .poll(() =>
          harness.electronApp.evaluate(
            () => (globalThis as { sawHeldImage?: boolean }).sawHeldImage === true,
          ),
        )
        .toBe(true);
      await expect
        .poll(() => naturalWidth(body.getByRole("img", { name: "First" })))
        .toBeGreaterThan(0);
      await expect
        .poll(() => naturalWidth(body.getByRole("img", { name: "Last" })))
        .toBeGreaterThan(0);

      await body.getByRole("button", { name: "View first.png" }).click();
      const viewer = window.getByTestId("image-viewer");
      const name = window.getByTestId("image-viewer-name");
      await expect(name).toHaveText("first.png");
      await release();
      await expect(body.getByTestId("inline-image-missing")).toContainText("Missing");
      await viewer.getByRole("button", { name: "Next image" }).click();
      await expect(name).toHaveText("last.png");
      await expect(viewer.getByRole("button", { name: "Next image" })).toBeDisabled();
    } finally {
      await release();
    }
  } finally {
    await harness.close();
  }
});
