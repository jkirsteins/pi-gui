import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import {
  launchDesktop,
  createWorktreeThread,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
  expectDefaultLine,
} from "../helpers/electron-app";
import { CLAUDE_LOGO_PATH, OPENAI_LOGO_PATH } from "../../src/features/threads/model-mark-logos";

type Model = { provider: string; modelId: string };

const PARENT_MODEL: Model = { provider: "claude-bridge", modelId: "claude-opus-5-5" };

const CHILDREN = [
  {
    key: "claudeBridge",
    title: "Claude bridge worker",
    model: { provider: "claude-bridge", modelId: "claude-sonnet-5-5" },
  },
  {
    key: "anthropic",
    title: "Anthropic worker",
    model: { provider: "anthropic", modelId: "claude-sonnet-5-5" },
  },
  {
    key: "openaiCodex",
    title: "Codex worker",
    model: { provider: "openai-codex", modelId: "gpt-6.2-sol" },
  },
  { key: "openai", title: "OpenAI worker", model: { provider: "openai", modelId: "gpt-5" } },
  { key: "kimi", title: "Kimi worker", model: { provider: "kimi-coding", modelId: "kimi-k2" } },
  { key: "none", title: "Modelless worker", model: undefined },
] as const;

type ChildKey = (typeof CHILDREN)[number]["key"];

const EXTRA_CHILDREN = [
  { key: "task", title: "TASK-147: Task worker", worktree: false },
  { key: "worktree", title: "TASK-148: Worktree worker", worktree: true },
] as const;

type ExtraKey = (typeof EXTRA_CHILDREN)[number]["key"];

interface Fixture {
  readonly harness: Awaited<ReturnType<typeof launchDesktop>>;
  readonly window: Page;
  readonly ids: { parent: string } & Record<ChildKey, string> & Partial<Record<ExtraKey, string>>;
}

async function launch(
  options: { customModels?: boolean; git?: boolean; longTitle?: boolean } = {},
): Promise<Fixture> {
  const userDataDir = await makeUserDataDir("pi-sidebar-model-mark-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = options.git
    ? await makeGitWorkspace("sidebar-model-mark")
    : await makeWorkspace("sidebar-model-mark");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: Boolean(options.customModels),
    withDefaultModel: false,
    enabledModels: options.customModels
      ? ["openai/gpt-5", "anthropic/claude-mark-test"]
      : undefined,
  });
  if (options.customModels) {
    await mkdir(agentDir, { recursive: true });
    await writeFile(
      join(agentDir, "models.json"),
      JSON.stringify({
        providers: {
          anthropic: {
            baseUrl: "http://127.0.0.1:9",
            api: "anthropic-messages",
            apiKey: "unused",
            models: [{ id: "claude-mark-test", name: "Claude Mark Test" }],
          },
          openai: { models: [{ id: "gpt-5", name: "GPT-5" }] },
        },
      }),
    );
  }
  const seed = async (title: string, model: Model | undefined) =>
    (
      await seedNamedTextSessionFixture(agentDir, workspacePath, {
        title,
        userText: "mark",
        assistantText: `${title} reply`,
        model,
      })
    ).sessionId;
  const parent = await seed("Lead thread", PARENT_MODEL);
  const ids = { parent } as Fixture["ids"];
  for (const child of CHILDREN) {
    const model =
      options.customModels && child.key === "anthropic"
        ? { provider: "anthropic", modelId: "claude-mark-test" }
        : child.model;
    ids[child.key] = await seed(child.title, model);
  }
  const initialWorkspaces = [workspacePath];
  const linked: Array<{ title: string; sessionId: string; workspaceId: string }> = CHILDREN.map(
    (child) => ({
      title: child.title,
      sessionId: ids[child.key],
      workspaceId: workspacePath,
    }),
  );
  let worktreePath: string | undefined;
  if (options.git) {
    const bootstrap = await launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces,
      testMode: "background",
      scrubProviderEnv: true,
    });
    try {
      const bootstrapWindow = await bootstrap.firstWindow();
      const root = await waitForWorkspaceByPath(bootstrapWindow, workspacePath);
      worktreePath = (await createWorktreeThread(bootstrapWindow, root)).path;
    } finally {
      await bootstrap.close();
    }
    initialWorkspaces.push(worktreePath);
    for (const child of EXTRA_CHILDREN) {
      const cwd = child.worktree ? worktreePath! : workspacePath;
      const title =
        options.longTitle && child.worktree
          ? `${child.title} ${"very long ".repeat(12)}`
          : child.title;
      const sessionId = (
        await seedNamedTextSessionFixture(agentDir, cwd, {
          title,
          userText: "mark",
          assistantText: `${title} reply`,
          model: PARENT_MODEL,
        })
      ).sessionId;
      ids[child.key] = sessionId;
      linked.push({ title, sessionId, workspaceId: cwd });
    }
  }
  const iso = new Date().toISOString();
  const orchestrationChildren: OrchestrationChildThread[] = linked.map((child, index) => ({
    id: `child-${index}`,
    parentWorkspaceId: workspacePath,
    parentSessionId: parent,
    childWorkspaceId: child.workspaceId,
    childSessionId: child.sessionId,
    title: child.title,
    goal: "model mark",
    status: "complete" as const,
    latestTranscript: "fixture",
    transcript: [],
    evidence: [],
    createdAt: iso,
    updatedAt: iso,
  }));
  await writeFile(
    join(userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      selectedSessionId: parent,
      threadGrouping: "workspace",
      orchestrationChildren,
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces,
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await expect(window.locator(".session-row").first()).toBeVisible();
  await window.getByRole("button", { name: "Expand children of Lead thread", exact: true }).click();
  return { harness, window, ids };
}

const LABELS: Record<ChildKey, string> = {
  claudeBridge: "Claude model",
  anthropic: "Claude model",
  openaiCodex: "OpenAI model",
  openai: "OpenAI model",
  kimi: "Model",
  none: "Model",
};

test("child threads show the mark of their saved model at launch", async () => {
  test.setTimeout(60_000);
  const { harness, window, ids } = await launch();
  try {
    const row = (id: string) => window.locator(`.session-row[data-session-id="${id}"]`);
    for (const child of CHILDREN) {
      const marks = row(ids[child.key]).getByRole("img");
      await expect(marks).toHaveCount(1);
      await expect(marks).toHaveAccessibleName(LABELS[child.key]);
      await expect(marks.locator("svg")).toHaveCount(1);
      await expect(marks.locator("svg path")).toHaveCount(LABELS[child.key] === "Model" ? 2 : 1);
    }
    await expect(row(ids.parent).getByRole("img")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("child rows draw the vendored logos", async () => {
  test.setTimeout(60_000);
  const { harness, window, ids } = await launch();
  try {
    for (const child of CHILDREN) {
      const label = LABELS[child.key];
      if (label === "Model") continue;
      const paths = window
        .locator(`.session-row[data-session-id="${ids[child.key]}"]`)
        .getByRole("img", { name: label })
        .locator("path");
      await expect(paths).toHaveCount(1);
      await expect(paths).toHaveAttribute(
        "d",
        label === "Claude model" ? CLAUDE_LOGO_PATH : OPENAI_LOGO_PATH,
      );
    }
  } finally {
    await harness.close();
  }
});

function luminance(rgb: string): number {
  const [r, g, b] = (rgb.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((value) => {
    const channel = Number(value) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

test("mark colors follow the brand and the theme", async () => {
  test.setTimeout(60_000);
  const { harness, window, ids } = await launch();
  try {
    const row = (key: ChildKey) => window.locator(`.session-row[data-session-id="${ids[key]}"]`);
    for (const theme of ["light", "dark"] as const) {
      await window.evaluate((mode) => globalThis.window.piApp?.setThemeMode(mode), theme);
      await expect(window.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark)/);
      const computed = (key: ChildKey, property: "fill" | "stroke") =>
        row(key)
          .getByRole("img")
          .locator("path")
          .evaluateAll(
            (nodes, prop) => nodes.map((node) => getComputedStyle(node)[prop]),
            property,
          );
      for (const key of ["claudeBridge", "anthropic"] as const) {
        expect(await computed(key, "fill")).toEqual(["rgb(217, 119, 87)"]);
      }
      for (const key of ["openaiCodex", "openai"] as const) {
        const fills = await computed(key, "fill");
        expect(fills).toHaveLength(1);
        const value = luminance(fills[0]!);
        if (theme === "light") expect(value).toBeLessThan(0.2);
        else expect(value).toBeGreaterThan(0.6);
      }
      const muted = await window.evaluate(() => {
        const probe = document.createElement("span");
        probe.style.color = "var(--muted-soft)";
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      for (const key of ["kimi", "none"] as const) {
        expect(await computed(key, "stroke")).toEqual([muted, muted]);
      }
    }
  } finally {
    await harness.close();
  }
});

test("the mark is centered with the trailing icons", async () => {
  test.setTimeout(90_000);
  const { harness, window, ids } = await launch({ git: true });
  try {
    const keys = [...CHILDREN.map((child) => child.key), ...EXTRA_CHILDREN.map((c) => c.key)];
    for (const key of keys) {
      const row = window.locator(`.session-row[data-session-id="${ids[key]}"]`);
      await expect(row).toBeVisible();
      if (key === "task" || key === "worktree") {
        await expect(row.locator(".session-row__backlog-task")).toHaveText(
          key === "task" ? "TASK-147" : "TASK-148",
        );
        const below = await row.evaluate(
          (node) =>
            node.querySelector(".session-row__backlog-task")!.getBoundingClientRect().top >=
            node.querySelector(".session-row__title")!.getBoundingClientRect().bottom - 1,
        );
        expect(below, `${key} task line`).toBe(true);
      }
      const m = await row.evaluate((node) => {
        const box = (selector: string) => {
          const rect = node.querySelector(selector)?.getBoundingClientRect();
          return rect
            ? { center: (rect.top + rect.bottom) / 2, left: rect.left, right: rect.right }
            : null;
        };
        return {
          mark: box(".session-row__model-mark"),
          arrow: box(".session-row__workspace-icon"),
          time: box(".session-row__time"),
        };
      });
      expect(m.mark, key).not.toBeNull();
      expect(m.time, key).not.toBeNull();
      expect(Math.abs(m.mark!.center - m.time!.center), `${key} time`).toBeLessThanOrEqual(1);
      const next = key === "worktree" ? m.arrow : m.time;
      if (key === "worktree") {
        expect(Math.abs(m.mark!.center - m.arrow!.center), "arrow").toBeLessThanOrEqual(1);
      }
      const gap = next!.left - m.mark!.right;
      expect(gap, `${key} gap`).toBeGreaterThanOrEqual(0);
      expect(gap, `${key} gap`).toBeLessThanOrEqual(8);
    }
  } finally {
    await harness.close();
  }
});

test("the mark stays visible on hover and focus", async () => {
  test.setTimeout(90_000);
  const { harness, window, ids } = await launch({ git: true, longTitle: true });
  try {
    const row = window.locator(`.session-row[data-session-id="${ids.worktree}"]`);
    await expect(row).toBeVisible();
    const check = async (label: string) => {
      const m = await row.evaluate((node) => {
        const rect = (selector: string) => node.querySelector(selector)?.getBoundingClientRect();
        const mark = node.querySelector<HTMLElement>(".session-row__model-mark")!;
        const style = getComputedStyle(mark);
        const title = node.querySelector<HTMLElement>(".session-row__title")!;
        const buttons = [...node.querySelectorAll<HTMLElement>(".session-row__action")]
          .filter((button) => getComputedStyle(button).visibility === "visible")
          .map((button) => button.getBoundingClientRect().left);
        const markRect = mark.getBoundingClientRect();
        return {
          width: markRect.width,
          height: markRect.height,
          left: markRect.left,
          right: markRect.right,
          visibility: style.visibility,
          opacity: style.opacity,
          arrowLeft: rect(".session-row__workspace-icon")?.left,
          buttons,
          cut: title.scrollWidth > title.clientWidth,
          ellipsis: getComputedStyle(title).textOverflow,
          titleRight: title.getBoundingClientRect().right,
        };
      });
      expect(m.width, label).toBeGreaterThan(0);
      expect(m.height, label).toBeGreaterThan(0);
      expect(m.visibility, label).toBe("visible");
      expect(m.opacity, label).toBe("1");
      expect(m.arrowLeft, label).toBeDefined();
      expect(m.right, `${label} arrow`).toBeLessThanOrEqual(m.arrowLeft!);
      for (const left of m.buttons) expect(m.right, `${label} button`).toBeLessThanOrEqual(left);
      expect(m.cut, `${label} cut`).toBe(true);
      expect(m.ellipsis, label).toBe("ellipsis");
      expect(m.titleRight, `${label} title`).toBeLessThanOrEqual(m.left);
    };

    await row.hover();
    await check("hover");

    await window.mouse.move(0, 0);
    const select = row.locator(".session-row__select");
    await select.focus();
    await window.keyboard.press("Shift+Tab");
    for (let step = 0; step < 8; step += 1) {
      await window.keyboard.press("Tab");
      if (await select.evaluate((node) => node === document.activeElement)) break;
    }
    await expect(select).toBeFocused();
    expect(await select.evaluate((node) => node.matches(":focus-visible")), "keyboard focus").toBe(
      true,
    );
    await check("focus");
  } finally {
    await harness.close();
  }
});

test("a child thread's mark follows a model change", async () => {
  test.setTimeout(60_000);
  const { harness, window, ids } = await launch({ customModels: true });
  try {
    const row = window.locator(`.session-row[data-session-id="${ids.anthropic}"]`);
    await expect(row.getByRole("img", { name: "Claude model" })).toBeVisible();
    await row.locator(".session-row__select").click();
    const footer = window.locator(".composer__bar");
    await expectDefaultLine(window, "Anthropic - Mark Test - API key");
    await footer.locator(".model-selector__badge").first().click();
    await footer.getByRole("button", { name: "GPT-5" }).click();
    await expect(footer.getByRole("button", { name: "OpenAI - GPT-5 - API key" })).toBeVisible();
    await expect(row.getByRole("img", { name: "OpenAI model" })).toBeVisible();
    await expect(row.getByRole("img", { name: "Claude model" })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
