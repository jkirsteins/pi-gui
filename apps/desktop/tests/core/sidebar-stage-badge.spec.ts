import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { contrastRatio, themePresets, type ResolvedTheme } from "../../contracts/theme";
import {
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const BADGE_TITLE = "[Design] Default to worktree";
const OTHER_TITLE = "Plain sibling thread";

test("stage badge text is legible in light mode", async () => {
  await expectLegibleBadge("light");
});

test("stage badge text is legible in dark mode", async () => {
  await expectLegibleBadge("dark");
});

async function expectLegibleBadge(variant: ResolvedTheme): Promise<void> {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir("pi-stage-badge-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(`stage-badge-${variant}`);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: OTHER_TITLE,
    userText: "Synthetic sibling",
    assistantText: "Sibling reply",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: BADGE_TITLE,
    userText: "Synthetic badge thread",
    assistantText: "Badge reply",
  });
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    const badgeRow = window
      .locator(".session-row")
      .filter({ has: window.locator(".session-row__stage--design") });
    const otherRow = window.locator(".session-row", { hasText: OTHER_TITLE });
    await expect(badgeRow.locator(".session-row__stage")).toHaveText("Design");

    for (const preset of themePresets) {
      await window.keyboard.press(desktopShortcut(","));
      await expect(window.getByTestId("settings-surface")).toBeVisible();
      await window.getByRole("button", { name: "Appearance", exact: true }).click();
      await window
        .getByRole("radio", { name: variant === "light" ? "Light" : "Dark", exact: true })
        .click();
      await window.getByLabel("Color preset").selectOption({ label: preset.name });
      await expect(window.getByLabel("Color preset")).toHaveValue(preset.id);
      await window.getByRole("button", { name: "Back to app" }).click();
      await expect(window.locator(".main")).toBeVisible();

      for (const selected of [badgeRow, otherRow]) {
        await selected.locator(".session-row__select").click();
        await expect(selected).toHaveClass(/session-row--active/);
        await window.mouse.move(1, 1);
        await window.evaluate(() =>
          Promise.all(document.getAnimations().map((animation) => animation.finished)),
        );
        const { text, background } = await sampleBadge(window);
        const ratio = contrastRatio(text, background);
        const selectedLabel = selected === badgeRow ? "selected" : "unselected";
        expect(
          ratio,
          `${preset.id} ${variant} ${selectedLabel}: ${text} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  } finally {
    await harness.close();
  }
}

/** Badge text colour and the opaque colour behind it, as #rrggbb. */
async function sampleBadge(window: Page): Promise<{ text: string; background: string }> {
  return window.evaluate(() => {
    type Rgba = [number, number, number, number];
    const parse = (value: string): Rgba => {
      const nums = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      return [nums[0]!, nums[1]!, nums[2]!, nums[3] ?? 1];
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => {
      const a = top[3] + bottom[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      const mixc = (i: 0 | 1 | 2) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a;
      return [mixc(0), mixc(1), mixc(2), a];
    };
    const hex = (c: Rgba) =>
      `#${[c[0], c[1], c[2]].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;

    const badge = document.querySelector<HTMLElement>(".session-row__stage--design");
    if (!badge) throw new Error("Missing stage badge");
    const layers: Rgba[] = [];
    for (let el: HTMLElement | null = badge; el; el = el.parentElement) {
      layers.push(parse(getComputedStyle(el).backgroundColor));
    }
    let background: Rgba = [255, 255, 255, 1];
    for (const layer of layers.reverse()) {
      background = over(layer, background);
    }
    const text = over(parse(getComputedStyle(badge).color), background);
    return { text: hex(text), background: hex(background) };
  });
}
