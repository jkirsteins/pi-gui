import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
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

interface Fixture {
  readonly harness: Awaited<ReturnType<typeof launchDesktop>>;
  readonly window: Page;
  readonly ids: { parent: string } & Record<ChildKey, string>;
}

async function launch(options: { customModels?: boolean } = {}): Promise<Fixture> {
  const userDataDir = await makeUserDataDir("pi-sidebar-model-mark-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("sidebar-model-mark");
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
  const iso = new Date().toISOString();
  const orchestrationChildren: OrchestrationChildThread[] = CHILDREN.map((child, index) => ({
    id: `child-${index}`,
    parentWorkspaceId: workspacePath,
    parentSessionId: parent,
    childWorkspaceId: workspacePath,
    childSessionId: ids[child.key],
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
    initialWorkspaces: [workspacePath],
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

test("the mark is vertically centered on the title", async () => {
  test.setTimeout(60_000);
  const { harness, window, ids } = await launch();
  try {
    for (const child of CHILDREN) {
      const row = window.locator(`.session-row[data-session-id="${ids[child.key]}"]`);
      const offset = await row.evaluate((node) => {
        const title = node.querySelector<HTMLElement>(".session-row__title")!;
        const mark = node.querySelector<SVGSVGElement>(".session-row__model-mark svg")!;
        const probe = document.createElement("span");
        probe.style.cssText = "display:inline-block;width:0;height:0";
        title.append(probe);
        const baseline = probe.getBoundingClientRect().bottom;
        probe.remove();
        const context = document.createElement("canvas").getContext("2d")!;
        context.font = getComputedStyle(title).font;
        const capHeight = context.measureText("H").actualBoundingBoxAscent;
        const rects = [...mark.querySelectorAll("path")].map((path) =>
          path.getBoundingClientRect(),
        );
        const markCenter =
          (Math.min(...rects.map((rect) => rect.top)) +
            Math.max(...rects.map((rect) => rect.bottom))) /
          2;
        return Math.abs(markCenter - (baseline - capHeight / 2));
      });
      expect(offset, child.title).toBeLessThan(1);
    }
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
    await footer.getByRole("button", { name: "anthropic:claude-mark-test" }).click();
    await footer.getByRole("button", { name: "GPT-5" }).click();
    await expect(footer.getByRole("button", { name: "openai:gpt-5" })).toBeVisible();
    await expect(row.getByRole("img", { name: "OpenAI model" })).toBeVisible();
    await expect(row.getByRole("img", { name: "Claude model" })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
