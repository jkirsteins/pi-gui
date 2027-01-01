import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  contrastRatio,
  mix,
  parseHex,
  themePresets,
  themeTokensFor,
  type ResolvedTheme,
} from "../../contracts/theme";
import type { ThemePresetId } from "../../contracts/desktop-state";
import {
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import type { WorkflowRecord } from "../../contracts/workflows";
import { writeWorkflowsFile } from "../../electron/workflows/workflow-store";
import { makeLifecycleTaskWorktree } from "../helpers/stop-work-rig";

const DISCUSS_TITLE = "[Discuss] Shape the intake";
const BADGE_TITLE = "[Design] Default to worktree";
const DONE_TITLE = "[Done] Ship the pill";
const MERGED_TITLE = "[Merged] Land the pill";
const CLOSED_TITLE = "[Closed] Drop the pill";
const READY_TITLE = "[Ready] Merge the pill";
const OTHER_TITLE = "Plain sibling thread";

test("stage badge text is legible in light mode", async () => {
  await expectLegibleBadge("light", ["design", "done"]);
});

test("stage badge text is legible in dark mode", async () => {
  await expectLegibleBadge("dark", ["design", "done"]);
});

test("a merged pull request shows the merged badge", async () => {
  test.setTimeout(180_000);
  const landed = await makeLifecycleTaskWorktree("landed");
  const kept = await makeLifecycleTaskWorktree("kept");
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  const pr = (number: number, state: string) =>
    `[{"number":${number},"url":"https://github.com/acme/widgets/pull/${number}","state":"${state}","isDraft":false}]`;
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "pr list --head pi/landed"*) echo '${pr(7, "MERGED")}' ;;`,
      `  "pr list --head pi/kept"*) echo '${pr(8, "OPEN")}' ;;`,
      "  *) exit 1 ;;",
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);
  const userDataDir = await makeUserDataDir("pi-stage-merged-pr-");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await seedNamedTextSessionFixture(agentDir, landed, {
    title: "[Merge] Land the fix",
    userText: "Synthetic landed thread",
    assistantText: "Landed reply",
  });
  await seedNamedTextSessionFixture(agentDir, kept, {
    title: "[Merge] Keep the fix",
    userText: "Synthetic kept thread",
    assistantText: "Kept reply",
  });
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [landed, kept],
    testMode: "background",
    scrubProviderEnv: true,
    envOverrides: {
      PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
      PI_APP_TEST_EXACT_PATH: "1",
    },
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, landed);
    await waitForWorkspaceByPath(window, kept);
    await showAllThreads(window);
    const landRow = window.locator(".session-row", { hasText: "Land the fix" });
    const keepRow = window.locator(".session-row", { hasText: "Keep the fix" });
    await expect(landRow.locator(".session-row__stage--merged")).toHaveText("Merged", {
      timeout: 30_000,
    });
    await expect(landRow.locator(".session-row__stage--merged")).toHaveAttribute(
      "aria-label",
      "Stage: Merged",
    );
    await expect(landRow.locator(".session-row__stage--merge")).toHaveCount(0);
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((session) => session.title === "[Merge] Keep the fix")?.pullRequests,
        { timeout: 30_000 },
      )
      .toEqual([
        {
          url: "https://github.com/acme/widgets/pull/8",
          repository: "acme/widgets",
          number: 8,
          state: "open",
        },
      ]);
    await expect(keepRow.locator(".session-row__stage--merge")).toHaveText("Merge");
    await expect(landRow).not.toContainText("[Merge]");
    await expect(keepRow).not.toContainText("[Merge]");
  } finally {
    await harness.close();
  }
});

async function launchWithBadges(name: string) {
  const userDataDir = await makeUserDataDir("pi-stage-badge-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(name);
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
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: DONE_TITLE,
    userText: "Synthetic done thread",
    assistantText: "Done reply",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: READY_TITLE,
    userText: "Synthetic ready thread",
    assistantText: "Ready reply",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: CLOSED_TITLE,
    userText: "Synthetic closed thread",
    assistantText: "Closed reply",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: MERGED_TITLE,
    userText: "Synthetic merged thread",
    assistantText: "Merged reply",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: DISCUSS_TITLE,
    userText: "Synthetic discuss thread",
    assistantText: "Discuss reply",
  });
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  await expect(window.getByRole("button", { name: /^Show (more|less)/ })).toBeVisible();
  await showAllThreads(window);
  const designRow = window
    .locator(".session-row")
    .filter({ has: window.locator(".session-row__stage--design") });
  const doneRow = window
    .locator(".session-row")
    .filter({ has: window.locator(".session-row__stage--done") });
  const closedRow = window
    .locator(".session-row")
    .filter({ has: window.locator(".session-row__stage--closed") });
  const mergedRow = window
    .locator(".session-row")
    .filter({ has: window.locator(".session-row__stage--merged") });
  const discussRow = window
    .locator(".session-row")
    .filter({ has: window.locator(".session-row__stage--discuss") });
  const otherRow = window.locator(".session-row", { hasText: OTHER_TITLE });
  await expect(designRow.locator(".session-row__stage")).toHaveText("Design");
  await expect(discussRow.locator(".session-row__stage")).toHaveText("Discuss");
  return { harness, window, designRow, doneRow, closedRow, mergedRow, discussRow, otherRow };
}

async function applyTheme(
  window: Page,
  variant: ResolvedTheme,
  presetName: string,
  presetId: ThemePresetId,
) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "Appearance", exact: true }).click();
  await window
    .getByRole("radio", { name: variant === "light" ? "Light" : "Dark", exact: true })
    .click();
  await window.getByLabel("Color preset").selectOption({ label: presetName });
  await expect(window.getByLabel("Color preset")).toHaveValue(presetId);
  await window.getByRole("button", { name: "Back to app" }).click();
  await expect(window.locator(".main")).toBeVisible();
  await showAllThreads(window);
}

/** The sidebar lists five threads until it is expanded; the badge threads are seven. */
async function showAllThreads(window: Page) {
  const showMore = window.getByRole("button", { name: /^Show more/ });
  while (await showMore.count()) await showMore.first().click();
}

async function settle(window: Page) {
  await window.mouse.move(1, 1);
  await window.evaluate(() =>
    // A row that re-renders when its thread's runtime reports ready cancels its transitions;
    // cancelled counts as done here.
    Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
  );
}

async function expectLegibleBadge(
  variant: ResolvedTheme,
  stages: readonly string[],
): Promise<void> {
  test.setTimeout(180_000);
  const { harness, window, designRow, doneRow, closedRow, mergedRow, discussRow, otherRow } =
    await launchWithBadges(`stage-badge-${variant}`);

  try {
    for (const preset of themePresets) {
      await applyTheme(window, variant, preset.name, preset.id);

      for (const [selected, selectedLabel] of [
        [designRow, "design row selected"],
        [doneRow, "done row selected"],
        [closedRow, "closed row selected"],
        [mergedRow, "merged row selected"],
        [discussRow, "discuss row selected"],
        [otherRow, "unselected"],
      ] as const) {
        await selected.locator(".session-row__select").click();
        await expect(selected).toHaveClass(/session-row--active/);
        await settle(window);
        for (const stage of stages) {
          const { text, background } = await sampleBadge(window, `.session-row__stage--${stage}`);
          const ratio = contrastRatio(text, background);
          expect(
            ratio,
            `${preset.id} ${variant} ${stage} badge, ${selectedLabel}: ${text} on ${background}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  } finally {
    await harness.close();
  }
}

test("done badge has the same pill shape as other stages", async () => {
  test.setTimeout(180_000);
  const { harness, window } = await launchWithBadges("stage-badge-shape");
  try {
    const metrics = (selector: string) =>
      window.locator(selector).evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          text: el.textContent,
          svgs: el.querySelectorAll("svg").length,
          box: {
            height: cs.height,
            padding: cs.padding,
            borderRadius: cs.borderRadius,
            borderWidth: cs.borderTopWidth,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
            lineHeight: cs.lineHeight,
          },
        };
      });
    const design = await metrics(".session-row__stage--design");
    const done = await metrics(".session-row__stage--done");
    expect(done.text).toBe("Done");
    expect(done.svgs).toBe(0);
    expect(done.box).toEqual(design.box);
  } finally {
    await harness.close();
  }
});

test("merge badge reads merge for new and old titles", async () => {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir("pi-stage-badge-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("stage-badge-merge");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: "[Merge] Land the fix",
    userText: "Synthetic merge thread",
    assistantText: "Merge reply",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: "[Monitor] Old watch",
    userText: "Synthetic old monitor thread",
    assistantText: "Old monitor reply",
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
    await showAllThreads(window);
    await expect(window.locator(".session-row__stage--monitor")).toHaveCount(0);
    for (const text of ["Land the fix", "Old watch"]) {
      const row = window.locator(".session-row", { hasText: text });
      await expect(row).toHaveCount(1);
      const badge = row.locator(".session-row__stage--merge");
      await expect(badge).toHaveCount(1);
      await expect(badge).toBeVisible();
      await expect(badge).toHaveText("Merge");
      await expect(badge).toHaveAttribute("title", "Stage: Merge");
      await expect(badge).toHaveAttribute("aria-label", "Stage: Merge");
      expect(await row.textContent()).not.toMatch(/\[(Monitor|Merge)\]/);
    }
  } finally {
    await harness.close();
  }
});

test("closed badge reads closed with the same pill shape", async () => {
  await expectBadgeShape("closed", "Closed");
});

test("merged badge reads merged with the same pill shape", async () => {
  await expectBadgeShape("merged", "Merged");
});

async function expectBadgeShape(stage: "closed" | "merged", word: string): Promise<void> {
  test.setTimeout(180_000);
  const { harness, window } = await launchWithBadges(`stage-badge-${stage}-shape`);
  try {
    const metrics = (selector: string) =>
      window.locator(selector).evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          text: el.textContent,
          title: el.getAttribute("title"),
          label: el.getAttribute("aria-label"),
          svgs: el.querySelectorAll("svg").length,
          box: {
            height: cs.height,
            padding: cs.padding,
            borderRadius: cs.borderRadius,
            borderWidth: cs.borderTopWidth,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
            lineHeight: cs.lineHeight,
          },
        };
      });
    const design = await metrics(".session-row__stage--design");
    const badge = await metrics(`.session-row__stage--${stage}`);
    expect(badge.text).toBe(word);
    expect(badge.title).toBe(`Stage: ${word}`);
    expect(badge.label).toBe(`Stage: ${word}`);
    expect(badge.svgs).toBe(0);
    expect(badge.box).toEqual(design.box);
  } finally {
    await harness.close();
  }
}

test("closed badge is red in every theme", async () => {
  await expectBadgeColors("closed");
});

test("closed badge text is legible", async () => {
  await expectLegibleBadge("light", ["closed"]);
  await expectLegibleBadge("dark", ["closed"]);
});

test("discuss badge text is legible", async () => {
  await expectLegibleBadge("light", ["discuss"]);
  await expectLegibleBadge("dark", ["discuss"]);
});

test("merged badge is purple in every theme", async () => {
  await expectBadgeColors("merged");
});

test("merged badge text is legible", async () => {
  await expectLegibleBadge("light", ["merged"]);
  await expectLegibleBadge("dark", ["merged"]);
});

test("done badge is green in every theme", async () => {
  await expectBadgeColors("done");
});

test("other stage badges keep their neutral colors", async () => {
  await expectBadgeColors("design");
});

test("ready badge keeps neutral colors", async () => {
  await expectBadgeColors("ready");
});

async function expectBadgeColors(
  stage: "design" | "done" | "ready" | "closed" | "merged",
): Promise<void> {
  test.setTimeout(300_000);
  const { harness, window, otherRow } = await launchWithBadges(`stage-badge-colors-${stage}`);
  try {
    for (const variant of ["light", "dark"] as const) {
      for (const preset of themePresets) {
        await applyTheme(window, variant, preset.name, preset.id);
        await otherRow.locator(".session-row__select").click();
        await expect(otherRow).toHaveClass(/session-row--active/);
        await settle(window);
        const tokens = themeTokensFor(preset.id, variant);
        const actual = await window.locator(`.session-row__stage--${stage}`).evaluate((el) => {
          const cs = getComputedStyle(el);
          return { border: cs.borderTopColor, text: cs.color, background: cs.backgroundColor };
        });
        const accent =
          stage === "done"
            ? "--success"
            : stage === "closed"
              ? "--error"
              : stage === "merged"
                ? "--merged"
                : undefined;
        const expectedBorder = accent ? tokens[accent]! : tokens["--line-strong"]!;
        const expectedText = accent
          ? mix(tokens[accent]!, tokens["--text-strong"]!, 0.6)
          : tokens["--muted-strong"]!;
        const label = `${preset.id} ${variant} ${stage}`;
        if (stage === "ready") {
          await expect(window.locator(".session-row__stage--ready")).toHaveText("Ready");
        }
        expectClose(actual.border, expectedBorder, `${label} border`);
        expectClose(actual.text, expectedText, `${label} text`);
        if (accent) {
          expect(cssChannels(actual.background)[3], `${label} background`).toBe(0);
        }
      }
    }
  } finally {
    await harness.close();
  }
}

function cssChannels(css: string): number[] {
  const nums = css.match(/[\d.]+/g)?.map(Number) ?? [];
  const scale = css.startsWith("color(srgb") ? 255 : 1;
  return [nums[0]! * scale, nums[1]! * scale, nums[2]! * scale, nums[3] ?? 1];
}

function expectClose(actualCss: string, expectedHex: string, label: string): void {
  const actual = cssChannels(actualCss);
  const expected = parseHex(expectedHex);
  for (const i of [0, 1, 2] as const) {
    expect(
      Math.abs(actual[i]! - expected[i]!),
      `${label}: ${actualCss} vs ${expectedHex}`,
    ).toBeLessThanOrEqual(2);
  }
}

/** Badge text colour and the opaque colour behind it, as #rrggbb. */
async function sampleBadge(
  window: Page,
  selector: string,
): Promise<{ text: string; background: string }> {
  return window.evaluate((badgeSelector) => {
    type Rgba = [number, number, number, number];
    const parse = (value: string): Rgba => {
      const nums = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      const scale = value.startsWith("color(srgb") ? 255 : 1;
      return [nums[0]! * scale, nums[1]! * scale, nums[2]! * scale, nums[3] ?? 1];
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => {
      const a = top[3] + bottom[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      const mixc = (i: 0 | 1 | 2) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a;
      return [mixc(0), mixc(1), mixc(2), a];
    };
    const hex = (c: Rgba) =>
      `#${[c[0], c[1], c[2]].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;

    const badge = document.querySelector<HTMLElement>(badgeSelector);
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
  }, selector);
}

test("a workflow row shows no working stage", async () => {
  const userDataDir = await makeUserDataDir("pi-stage-workflow-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("stage-workflow");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const seed = (title: string) =>
    seedNamedTextSessionFixture(agentDir, workspacePath, {
      title,
      userText: `Synthetic ${title}`,
      assistantText: "Reply",
    });
  const running = await seed("[Discuss] Running epic");
  const ended = await seed("[Done] Ended epic");
  await seed("[Discuss] Plain lead");
  const workflow = (
    id: string,
    sessionId: string,
    status: "waiting" | "merged",
  ): WorkflowRecord => ({
    id,
    workspaceId: workspacePath,
    sessionId,
    projectWorkspaceId: workspacePath,
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 1,
    nodes: [
      { taskId: "TASK-1.1", title: "First", ordinal: 1, waitsOn: [], status: "failed", error: "x" },
      { taskId: "TASK-1.2", title: "Second", ordinal: 2, waitsOn: ["TASK-1.1"], status },
    ],
  });
  await writeWorkflowsFile(join(userDataDir, "workflows.json"), [
    workflow("wf-1", running.sessionId, "waiting"),
    workflow("wf-2", ended.sessionId, "merged"),
  ]);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await showAllThreads(window);
    const row = (title: string) => window.locator(".session-row", { hasText: title });
    const badges = async (title: string) => ({
      workflow: await row(title).locator(".session-row__workflow").allTextContents(),
      stage: await row(title).locator(".session-row__stage").allTextContents(),
      title: await row(title).locator(".session-row__title").textContent(),
    });
    await expect(row("Plain lead").locator(".session-row__stage")).toHaveText("Discuss");
    await expect(row("Running epic").locator(".session-row__workflow")).toHaveText("Workflow");
    expect(await badges("Running epic")).toEqual({
      workflow: ["Workflow"],
      stage: [],
      title: "Running epic",
    });
    expect(await badges("Ended epic")).toEqual({
      workflow: ["Workflow"],
      stage: ["Done"],
      title: "Ended epic",
    });
  } finally {
    await harness.close();
  }
});
