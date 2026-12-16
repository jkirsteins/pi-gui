import { expect, test, type Locator, type Page } from "@playwright/test";
import { MERMAID_DIAGRAM_GUIDELINE } from "../../electron/orchestration/orchestration-runtime";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  selectSession,
  type PiAppWindow,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import {
  appendMessagesToSessionFile,
  sessionFilePathFromCatalog,
  type SeededSessionFileMessage,
} from "../helpers/session-file";

interface SeedThread {
  readonly title: string;
  readonly messages: readonly SeededSessionFileMessage[];
}

/** Creates the named threads (the last one stays selected), seeds them, and relaunches. */
async function launchSeeded(workspaceName: string, threads: readonly SeedThread[]) {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(workspaceName);
  const firstRun = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const refs: SessionRef[] = [];
  try {
    const window = await firstRun.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    for (const thread of threads) {
      await createNamedThread(window, thread.title);
      const state = await getDesktopState(window);
      refs.push({ workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId });
    }
  } finally {
    await firstRun.close();
  }
  for (const [index, thread] of threads.entries()) {
    const sessionFilePath = await sessionFilePathFromCatalog(userDataDir, refs[index]!);
    await appendMessagesToSessionFile(sessionFilePath, [...thread.messages]);
  }
  const harness = await launchDesktop(userDataDir, { testMode: "background" });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  return { harness, window, userDataDir, workspacePath, refs };
}

const flowchart = (from: string, to: string) =>
  ["```mermaid", "flowchart TD", `  A[${from}] --> B[${to}]`, "```"].join("\n");

function diagramBlocks(row: Locator): Locator {
  return row.getByTestId("mermaid-block");
}

test("a closed mermaid block renders as a diagram and other code blocks stay code", async () => {
  test.setTimeout(90_000);
  const text = [
    "Here is the flow.",
    "",
    flowchart("Start", "Done"),
    "",
    "```ts",
    "const answer: number = 42;",
    "```",
  ].join("\n");
  const { harness, window } = await launchSeeded("mermaid-basic", [
    {
      title: "Diagram thread",
      messages: [
        { role: "user", text: "Draw it." },
        { role: "assistant", text },
      ],
    },
  ]);
  try {
    const row = window.locator(".timeline-item--assistant", { hasText: "Here is the flow." });
    const block = diagramBlocks(row);
    await expect(block).toHaveCount(1);
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(block.locator("svg")).toContainText("Start");
    await expect(block.locator("svg")).toContainText("Done");
    await expect(row).not.toContainText("flowchart TD");
    await expect(row).not.toContainText("```");
    const tsCode = row.locator("pre > code", { hasText: "const answer: number = 42;" });
    await expect(tsCode).toHaveCount(1);
    await expect(block.locator("pre")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

async function emitAsk(
  harness: Awaited<ReturnType<typeof launchDesktop>>,
  sessionRef: SessionRef,
  request: Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"],
): Promise<void> {
  await emitTestSessionEvent(harness, {
    type: "hostUiRequest",
    sessionRef,
    timestamp: new Date().toISOString(),
    request,
  });
}

test("user messages and question card tabs render mermaid too", async () => {
  test.setTimeout(90_000);
  const { harness, window, refs } = await launchSeeded("mermaid-surfaces", [
    {
      title: "Surface thread",
      messages: [
        { role: "user", text: `Please check this:\n\n${flowchart("Ask", "Answer")}` },
        { role: "assistant", text: "Looks fine." },
      ],
    },
  ]);
  try {
    const userRow = window.locator(".timeline-item--user", { hasText: "Please check this:" });
    const userBlock = diagramBlocks(userRow);
    await expect(userBlock).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(userBlock.locator("svg")).toContainText("Ask");
    await expect(userBlock.locator("svg")).toContainText("Answer");

    await emitAsk(harness, refs[0]!, {
      kind: "confirm",
      requestId: "approve-diagram",
      title: "Approve the plan",
      message: "fallback",
      tabs: [{ label: "Plan", markdown: flowchart("Plan", "Ship") }],
    });
    const card = window.locator("[data-question-card]");
    const cardBlock = diagramBlocks(card);
    await expect(cardBlock).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(cardBlock.locator("svg")).toContainText("Plan");
    await expect(cardBlock.locator("svg")).toContainText("Ship");
  } finally {
    await harness.close();
  }
});

test("mermaid source cannot inject markup into the transcript", async () => {
  test.setTimeout(90_000);
  const text = [
    "Injection attempt",
    "",
    "```mermaid",
    "flowchart TD",
    '  A["<img src=x onerror=window.__mermaidXss=1>"] --> B',
    "  click A call alert(1)",
    "```",
  ].join("\n");
  const { harness, window } = await launchSeeded("mermaid-xss", [
    { title: "Xss thread", messages: [{ role: "assistant", text }] },
  ]);
  try {
    const row = window.locator(".timeline-item--assistant", { hasText: "Injection attempt" });
    const block = diagramBlocks(row);
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(block.locator("svg")).toHaveCount(1);
    await expect(block.locator("svg .node")).toHaveCount(2);
    await expect(row.locator("img")).toHaveCount(0);
    await expect(row.locator("[onerror]")).toHaveCount(0);
    expect(
      await window.evaluate(() => (globalThis as { __mermaidXss?: unknown }).__mermaidXss),
    ).toBeUndefined();
  } finally {
    await harness.close();
  }
});

test("mermaid loads only when a thread shows a diagram", async () => {
  test.setTimeout(90_000);
  const { harness, window, workspacePath } = await launchSeeded("mermaid-lazy", [
    {
      title: "Diagram thread",
      messages: [{ role: "assistant", text: `Diagram answer\n\n${flowchart("Lazy", "Loaded")}` }],
    },
    {
      title: "Plain thread",
      messages: [{ role: "assistant", text: "Plain answer with **bold**." }],
    },
  ]);
  try {
    // Main stamps every request; the page stamps the click. Both use the same wall clock.
    await harness.electronApp.evaluate(({ session }) => {
      const store = globalThis as typeof globalThis & {
        __mermaidRequests?: { url: string; at: number }[];
      };
      store.__mermaidRequests = [];
      session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        store.__mermaidRequests?.push({ url: details.url, at: Date.now() });
        callback({});
      });
    });
    // A fresh navigation, so main sees every request from index.html on.
    await window.reload();
    await window.waitForFunction(() => Boolean((globalThis.window as PiAppWindow).piApp));
    await waitForWorkspaceByPath(window, workspacePath);
    // Plain thread was created last, so it is the one open at launch.
    await expect(
      window.locator(".timeline-item--assistant", { hasText: "Plain answer" }),
    ).toBeVisible();
    const isMermaidChunk = (url: string) => /\/mermaid\.core-[^/]*$/.test(url.split("?")[0]!);

    await window.evaluate(() =>
      document.addEventListener(
        "click",
        () => {
          (globalThis as { __selectClickAt?: number }).__selectClickAt ??= Date.now();
        },
        { capture: true },
      ),
    );
    await selectSession(window, "Diagram thread");
    const block = diagramBlocks(
      window.locator(".timeline-item--assistant", { hasText: "Diagram answer" }),
    );
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(block.locator("svg")).toContainText("Lazy");
    await expect(block.locator("svg")).toContainText("Loaded");

    const clickAt = await window.evaluate(
      () => (globalThis as { __selectClickAt?: number }).__selectClickAt,
    );
    const requests = await harness.electronApp.evaluate(
      () =>
        (globalThis as typeof globalThis & { __mermaidRequests?: { url: string; at: number }[] })
          .__mermaidRequests ?? [],
    );
    expect(requests.some((request) => request.url.split("?")[0]!.endsWith("/index.html"))).toBe(
      true,
    );
    expect(typeof clickAt).toBe("number");
    const mermaid = requests.filter((request) => isMermaidChunk(request.url));
    expect(mermaid.length).toBeGreaterThan(0);
    expect(mermaid.filter((request) => request.at < clickAt!)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("invalid mermaid shows its source and a short error", async () => {
  test.setTimeout(90_000);
  const sources = [
    [
      "sequenceDiagram",
      "  participant P as Phone",
      "  participant R as Relay",
      "  participant D as Desktop",
      "  P->>R: pair request",
      "  R->>D: forward",
      "  D-->>R: approve",
      "  alt first connection",
      "    R->>R: verify chain, app id, counter; remember key",
      "  else later connection",
      "    R->>R: check key",
      "  end",
    ].join("\n"),
    ["flowchart TD", "A[Start] --> B[Done]", "classDef 1 fill:red", "class A 1"].join("\n"),
  ];
  const text = [
    "Broken diagram",
    "",
    ...sources.flatMap((source) => ["```mermaid", source, "```", ""]),
    "After the diagram",
  ].join("\n");
  const { harness, window } = await launchSeeded("mermaid-invalid", [
    { title: "Invalid thread", messages: [{ role: "assistant", text }] },
  ]);
  try {
    const row = window.locator(".timeline-item--assistant", { hasText: "Broken diagram" });
    const blocks = diagramBlocks(row);
    await expect(blocks).toHaveCount(sources.length);
    for (const [index, source] of sources.entries()) {
      const block = blocks.nth(index);
      await expect(block).toHaveAttribute("data-state", "error", { timeout: 30_000 });
      await expect
        .poll(() => block.locator("pre > code").evaluate((element) => element.textContent))
        .toBe(source);
      const error = block.locator(".message__mermaid-error");
      await expect(error).toHaveCount(1);
      await expect(error).toBeVisible();
      const errorLines = (await error.evaluate((element) => (element as HTMLElement).innerText))
        .split("\n")
        .map((line) => line.trimEnd())
        .filter((line) => line.trim() !== "");
      if (index === 0) {
        expect(errorLines).toEqual([
          "Diagram could not be rendered: Parse error on line 9:",
          "...ounter; remember key  else later connec",
          "-----------------------^",
        ]);
      } else {
        expect(errorLines).toHaveLength(1);
        expect(errorLines[0]).toMatch(/^Diagram could not be rendered: \S/);
      }
    }
    await expect(row.getByText("After the diagram")).toBeVisible();
    await expect(window.locator('[id^="dmermaid-"]')).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("an open mermaid fence shows source while streaming and renders once closed", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mermaid-streaming");
  let resume!: () => void;
  const pause = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const prompt = "Draw the streaming diagram";
  const model = await startScriptedOpenAiServer((request) => {
    const ask = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    if (!ask.includes(prompt)) return { text: "Thread title" };
    return {
      chunks: [
        "Streaming now.\n\n```mermaid\nflowchart TD\n  A[Start] -->",
        " B[Done]\n```\n\nFinished",
      ],
      pause,
    };
  });
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Streaming thread");
    await window.getByTestId("composer").fill(prompt);
    await window.getByTestId("composer").press("Enter");
    const row = window.locator(".timeline-item--assistant", { hasText: "Streaming now." });
    await expect(row.locator("pre > code")).toHaveText("flowchart TD\n  A[Start] -->", {
      timeout: 30_000,
    });
    await expect(diagramBlocks(row)).toHaveCount(0);
    await expect(row).not.toContainText("Diagram could not be rendered");

    resume();
    const block = diagramBlocks(row);
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(block.locator("svg")).toContainText("Done");
    await expect(row.getByText("Finished")).toBeVisible();
  } finally {
    resume();
    await harness.close();
    await model.close();
  }
});

test("the source toggle switches between diagram and source", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("mermaid-toggle", [
    {
      title: "Toggle thread",
      messages: [{ role: "assistant", text: `Toggle answer\n\n${flowchart("Start", "Done")}` }],
    },
  ]);
  try {
    const block = diagramBlocks(
      window.locator(".timeline-item--assistant", { hasText: "Toggle answer" }),
    );
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    const button = block.getByRole("button");
    await expect(button).toHaveText("Show source");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(block.locator("pre > code")).toHaveText("flowchart TD\n  A[Start] --> B[Done]");
    await expect(block.locator("svg")).toHaveCount(0);
    await expect(button).toHaveText("Show diagram");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await button.click();
    await expect(block.locator("svg")).toHaveCount(1);
    await expect(block.locator("pre")).toHaveCount(0);
    await expect(button).toHaveText("Show source");
    await expect(button).toHaveAttribute("aria-pressed", "false");
  } finally {
    await harness.close();
  }
});

test("diagrams follow the light and dark theme", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("mermaid-theme", [
    {
      title: "Theme thread",
      messages: [{ role: "assistant", text: `Theme answer\n\n${flowchart("Start", "Done")}` }],
    },
  ]);
  try {
    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    await surface.getByRole("button", { name: "Appearance", exact: true }).click();
    await window.getByRole("radio", { name: "Light", exact: true }).click();
    await window.getByRole("button", { name: "Back to app" }).click();

    const block = diagramBlocks(
      window.locator(".timeline-item--assistant", { hasText: "Theme answer" }),
    );
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(block).toHaveAttribute("data-theme", "default");
    const nodeFill = () =>
      block.evaluate((element) => {
        const shape = element.querySelector(".node rect, .node polygon, .node path, .node circle");
        return shape ? getComputedStyle(shape).fill : "";
      });
    const lightFill = await nodeFill();
    expect(lightFill).not.toBe("");

    await window.keyboard.press(desktopShortcut(","));
    await expect(surface).toBeVisible();
    await surface.getByRole("button", { name: "Appearance", exact: true }).click();
    await window.getByRole("radio", { name: "Dark", exact: true }).click();
    await window.getByRole("button", { name: "Back to app" }).click();

    await expect(block).toHaveAttribute("data-theme", "dark", { timeout: 30_000 });
    await expect(block).toHaveAttribute("data-state", "diagram");
    await expect.poll(nodeFill).not.toBe(lightFill);
    expect(await nodeFill()).not.toBe("");
  } finally {
    await harness.close();
  }
});

test("a wide diagram scrolls inside the message column", async () => {
  test.setTimeout(90_000);
  const nodes = Array.from({ length: 31 }, (_, index) => `N${index}[Node number ${index}]`).join(
    " --> ",
  );
  const text = ["Wide answer", "", "```mermaid", "flowchart LR", `  ${nodes}`, "```"].join("\n");
  const { harness, window } = await launchSeeded("mermaid-wide", [
    { title: "Wide thread", messages: [{ role: "assistant", text }] },
  ]);
  try {
    const row = window.locator(".timeline-item--assistant", { hasText: "Wide answer" });
    await expect(diagramBlocks(row)).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect
      .poll(() =>
        row.evaluate((element) => {
          const content = element.querySelector<HTMLElement>(".message__content");
          const transcript = document.querySelector<HTMLElement>('[data-testid="transcript"]');
          const scroller = element.querySelector<HTMLElement>(".message__mermaid-diagram");
          const svg = scroller?.querySelector("svg");
          if (!content || !transcript || !scroller || !svg) throw new Error("Missing elements");
          const tolerance = 1;
          return {
            svgWiderThanContent: svg.getBoundingClientRect().width > content.clientWidth,
            scrollerInsideContent:
              scroller.getBoundingClientRect().right <=
              content.getBoundingClientRect().right + tolerance,
            scrollsLocally: scroller.scrollWidth > scroller.clientWidth + tolerance,
            transcriptNoSideways: transcript.scrollWidth <= transcript.clientWidth + tolerance,
          };
        }),
      )
      .toEqual({
        svgWiderThanContent: true,
        scrollerInsideContent: true,
        scrollsLocally: true,
        transcriptNoSideways: true,
      });

    const scroller = row.locator(".message__mermaid-diagram");
    await scroller.scrollIntoViewIfNeeded();
    await scroller.hover();
    await window.mouse.wheel(300, 0);
    await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  } finally {
    await harness.close();
  }
});

test("diagram config cannot change the theme or the size", async () => {
  test.setTimeout(90_000);
  const nodes = Array.from({ length: 31 }, (_, index) => `N${index}[Node number ${index}]`).join(
    " --> ",
  );
  const plain = ["```mermaid", "flowchart TD", "  A[Start] --> B[Done]", "```"];
  const themed = [
    "```mermaid",
    "---",
    "config:",
    "  theme: default",
    "  themeVariables:",
    '    primaryColor: "#ff0000"',
    "---",
    "flowchart TD",
    "  A[Start] --> B[Done]",
    "```",
  ];
  const wide = [
    "```mermaid",
    "---",
    "config:",
    "  flowchart:",
    "    useMaxWidth: true",
    "---",
    "flowchart LR",
    `  ${nodes}`,
    "```",
  ];
  const text = ["Config answer", "", ...plain, "", ...themed, "", ...wide].join("\n");
  const { harness, window } = await launchSeeded("mermaid-config", [
    { title: "Config thread", messages: [{ role: "assistant", text }] },
  ]);
  try {
    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    await surface.getByRole("button", { name: "Appearance", exact: true }).click();
    await window.getByRole("radio", { name: "Dark", exact: true }).click();
    await window.getByRole("button", { name: "Back to app" }).click();

    const row = window.locator(".timeline-item--assistant", { hasText: "Config answer" });
    const blocks = diagramBlocks(row);
    await expect(blocks).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      const block = blocks.nth(index);
      await expect(block).toHaveAttribute("data-theme", "dark", { timeout: 30_000 });
      await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
      await expect(block.locator("svg")).toHaveCount(1);
    }
    const nodeFill = (block: Locator) =>
      block.evaluate((element) => {
        const shape = element.querySelector(".node rect, .node polygon, .node path, .node circle");
        return shape ? getComputedStyle(shape).fill : "";
      });
    const plainFill = await nodeFill(blocks.nth(0));
    expect(plainFill).not.toBe("");
    expect(await nodeFill(blocks.nth(1))).toBe(plainFill);

    const wideSvg = blocks.nth(2).locator("svg");
    expect(await wideSvg.getAttribute("width")).toMatch(/^\d+(\.\d+)?$/);
    const widths = await row.evaluate((element) => {
      const content = element.querySelector<HTMLElement>(".message__content");
      const svgs = element.querySelectorAll('[data-testid="mermaid-block"] svg');
      return {
        svg: svgs[2]?.getBoundingClientRect().width ?? 0,
        content: content?.clientWidth ?? Infinity,
      };
    });
    expect(widths.svg).toBeGreaterThan(widths.content);
  } finally {
    await harness.close();
  }
});

test("the system prompt tells the model to draw diagrams in mermaid", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mermaid-prompt");
  const prompt = "hello";
  const model = await startScriptedOpenAiServer((request) => {
    const ask = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    return ask === prompt ? { text: "hi" } : { text: "Thread title" };
  });
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Prompt thread");
    await window.getByTestId("composer").fill(prompt);
    await window.getByTestId("composer").press("Enter");
    await expect(window.locator(".timeline-item--assistant", { hasText: "hi" })).toBeVisible({
      timeout: 60_000,
    });
    const request = [...model.requests]
      .reverse()
      .find((candidate) => candidate.messages.some((message) => message.content === prompt));
    const system = request?.messages.find((message) => message.role === "system")?.content ?? "";
    const rules = /<rules>([\s\S]*?)<\/rules>/.exec(system)?.[1] ?? "";
    const lines = rules.split(/\r?\n/);
    expect(lines.filter((line) => line === `- ${MERMAID_DIAGRAM_GUIDELINE}`)).toHaveLength(1);
    expect(lines.filter((line) => line.includes(MERMAID_DIAGRAM_GUIDELINE))).toHaveLength(1);
    expect(MERMAID_DIAGRAM_GUIDELINE).toContain("validate_mermaid");
  } finally {
    await harness.close();
    await model.close();
  }
});
