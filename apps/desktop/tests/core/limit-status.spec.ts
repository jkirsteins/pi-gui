import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { LimitBilling, ProviderLimitState, SessionRef } from "@pi-gui/session-driver";
import { contrastRatio, themePresets, type ResolvedTheme } from "../../contracts/theme";
import {
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  writeProjectExtension,
} from "../helpers/electron-app";
import { emitFailedEvent, emitRunningEvent, readOptionalLog } from "../helpers/notification-events";
import {
  createThread,
  selectSessionByTitle,
  setSessionVisibilityOverride,
} from "../helpers/session-event-test-helpers";

const refusingProviderSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function refusingProvider(pi) {
  pi.registerProvider("plan-limit-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "plan-limit-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, _context, options) {
      const reset = Math.floor(Date.now() / 1000) + 3 * 3600;
      options?.onResponse?.(
        { status: 429, headers: { "anthropic-ratelimit-unified-reset": String(reset) } },
        model,
      );
      const message = {
        role: "assistant",
        content: [],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "error",
        errorMessage: "429 rate_limit_error",
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "error", reason: "error", error: message });
      return stream;
    },
  });
}
`;

interface LogEntry {
  readonly provider?: string;
  readonly sessionRef?: SessionRef;
  readonly title: string;
  readonly body: string;
}

async function readLog(path: string): Promise<LogEntry[]> {
  return (await readOptionalLog(path))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as LogEntry);
}

async function launchWithThread(name: string) {
  const userDataDir = await makeUserDataDir();
  const notificationLogPath = join(userDataDir, "notifications.jsonl");
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    notificationLogPath,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  const thread = await createThread(window, "Limit thread A");
  const other = await createThread(window, "Limit thread B");
  return { harness, window, notificationLogPath, threads: [thread, other] as const };
}

function limitEvent(
  sessionRef: SessionRef,
  provider: string,
  state: ProviderLimitState,
  extra: {
    readonly model?: string;
    readonly modelName?: string;
    readonly billing?: LimitBilling;
    readonly resetsAt?: string;
  } = {},
) {
  return {
    type: "providerLimit" as const,
    sessionRef,
    timestamp: new Date().toISOString(),
    provider,
    model: extra.model ?? "claude-opus-5-5",
    modelName: extra.modelName ?? "Claude Opus 5.5",
    ...(extra.billing ? { billing: extra.billing } : {}),
    state,
    ...(extra.resetsAt ? { resetsAt: extra.resetsAt } : {}),
  };
}

test("several threads refused by one provider give one entry and one notification", async () => {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const notificationLogPath = join(userDataDir, "notifications.jsonl");
  const workspacePath = await makeWorkspace("limit-status-refused");
  await writeProjectExtension(workspacePath, "a-provider.ts", refusingProviderSource);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "plan-limit-test",
      defaultModel: "scripted",
      enabledModels: ["plan-limit-test/scripted"],
      packages: [],
      retry: { enabled: false },
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    notificationLogPath,
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    for (const [title, prompt] of [
      ["First limit thread", "first request"],
      ["Second limit thread", "second request"],
    ]) {
      await createThread(window, title!);
      await window.getByTestId("composer").click();
      await window.keyboard.type(prompt!);
      await window.keyboard.press("Enter");
      await expect(window.getByTestId("transcript")).toContainText("429", { timeout: 60_000 });
    }
    await expect
      .poll(
        async () => {
          const state = await getDesktopState(window);
          return state.workspaces
            .flatMap((workspace) => workspace.sessions)
            .filter((session) => session.status === "failed").length;
        },
        { timeout: 90_000 },
      )
      .toBe(2);

    const entries = window.getByTestId("limit-status-entry");
    await expect(entries).toHaveCount(1);
    await expect(entries.locator(".limit-status__title")).toHaveText(
      "plan-limit-test limit reached",
    );
    await expect(entries.locator(".limit-status__detail")).toHaveText(
      /^Back (?:at|on [A-Z][a-z]+ at) \d{2}:\d{2}(?:\s?[AP]M)? \(in (2 hr 59|3 hr 0) min\)\. 2 threads stopped\.$/,
    );

    await expect
      .poll(async () => (await readLog(notificationLogPath)).length, { timeout: 15_000 })
      .toBeGreaterThan(0);
    await window.waitForTimeout(3_000);
    const log = await readLog(notificationLogPath);
    expect(log.filter((entry) => entry.provider === "plan-limit-test")).toHaveLength(1);
    expect(log.filter((entry) => entry.sessionRef)).toEqual([]);

    const state = await getDesktopState(window);
    const sessions = state.workspaces.flatMap((workspace) => workspace.sessions);
    expect(sessions).toHaveLength(2);
    for (const session of sessions) {
      await selectSessionByTitle(window, session.title);
      await expect(window.getByTestId("transcript")).toContainText("429", { timeout: 15_000 });
    }
  } finally {
    await harness.close();
  }
});

test("entries update and clear on reset or on a served response", async () => {
  test.setTimeout(300_000);
  const { harness, window, threads } = await launchWithThread("limit-status-entries");
  try {
    const ref = threads[0].sessionRef;
    const resetsAt = new Date(Date.now() + 100_000).toISOString();
    await emitTestSessionEvent(
      harness,
      limitEvent(ref, "openai-codex", "refused", { resetsAt, billing: "plan" }),
    );
    await emitTestSessionEvent(
      harness,
      limitEvent(ref, "anthropic", "refused", { billing: "apiKey" }),
    );

    const titles = window.locator("[data-testid=limit-status-entry] .limit-status__title");
    await expect(titles).toHaveText([
      "Anthropic API key limit reached",
      "OpenAI plan limit reached",
    ]);
    const openAi = window.getByTestId("limit-status-entry").last().locator(".limit-status__detail");
    await expect(openAi).toHaveText(/\(in 2 min\)\.$/);

    await emitTestSessionEvent(
      harness,
      limitEvent(ref, "anthropic", "served", { billing: "apiKey" }),
    );
    await expect(titles).toHaveText(["OpenAI plan limit reached"]);
    await expect(openAi).toHaveText(/\(in 1 min\)\.$/, { timeout: 45_000 });
    await expect(window.getByTestId("limit-status")).toHaveCount(0, {
      timeout: Math.max(1_000, Date.parse(resetsAt) - Date.now()) + 20_000,
    });
  } finally {
    await harness.close();
  }
});

test("extra usage shows one entry and one notification and clears on the plan", async () => {
  test.setTimeout(120_000);
  const { harness, window, notificationLogPath, threads } =
    await launchWithThread("limit-status-extra");
  try {
    for (const thread of threads) {
      await emitTestSessionEvent(
        harness,
        limitEvent(thread.sessionRef, "anthropic", "extraUsage", { billing: "plan" }),
      );
    }
    const entries = window.getByTestId("limit-status-entry");
    await expect(entries).toHaveCount(1);
    await expect(entries.locator(".limit-status__title")).toHaveText(
      "Anthropic extra usage is billed",
    );
    await expect(entries.locator(".limit-status__detail")).toHaveText(
      "Model: Claude Opus 5.5. Responses cost money beyond your plan.",
    );
    await expect
      .poll(async () => (await readLog(notificationLogPath)).length, { timeout: 15_000 })
      .toBeGreaterThan(0);
    await window.waitForTimeout(2_000);
    const log = await readLog(notificationLogPath);
    const extraLog = log.filter((entry) => entry.provider === "anthropic");
    expect(extraLog).toHaveLength(1);
    expect(extraLog[0]).toMatchObject({
      title: "Anthropic extra usage is billed",
      body: "Model: Claude Opus 5.5. Responses cost money beyond your plan.",
    });

    await emitTestSessionEvent(harness, limitEvent(threads[0].sessionRef, "anthropic", "plan"));
    await expect(window.getByTestId("limit-status")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

function parseRgb(color: string): string {
  const match = /^(?:rgba?|color)\(\s*(?:srgb\s+)?([\d.\s,]+?)(?:\s*\/\s*[\d.]+)?\s*\)$/.exec(
    color,
  );
  if (!match?.[1]) throw new Error(`Unreadable colour: ${color}`);
  const parts = match[1]
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const scale = color.startsWith("color(") ? 255 : 1;
  return `#${parts
    .slice(0, 3)
    .map((part) =>
      Math.round(part * scale)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

async function resolveColor(window: Page, value: string): Promise<string> {
  return window.evaluate((cssValue) => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = cssValue;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return resolved;
  }, value);
}

test("entry colours keep their contrast in every theme", async () => {
  test.setTimeout(240_000);
  const { harness, window, threads } = await launchWithThread("limit-status-colours");
  try {
    const ref = threads[0].sessionRef;
    await emitTestSessionEvent(harness, limitEvent(ref, "anthropic", "refused"));
    await emitTestSessionEvent(harness, limitEvent(ref, "openai", "extraUsage"));
    for (const variant of ["light", "dark"] as ResolvedTheme[]) {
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
        const entries = window.getByTestId("limit-status-entry");
        await expect(entries).toHaveCount(2);
        for (const [index, ink] of [
          [0, "--error-ink"],
          [1, "--warning-ink"],
        ] as const) {
          const entry = entries.nth(index);
          const expectedInk = await resolveColor(
            window,
            await window.evaluate(
              (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
              ink,
            ),
          );
          const expectedText = await resolveColor(
            window,
            await window.evaluate(() =>
              getComputedStyle(document.documentElement).getPropertyValue("--text-strong").trim(),
            ),
          );
          const computed = await entry.evaluate((element) => {
            const style = getComputedStyle(element);
            const title = getComputedStyle(element.querySelector(".limit-status__title")!);
            const detail = getComputedStyle(element.querySelector(".limit-status__detail")!);
            return {
              border: style.borderLeftColor,
              background: style.backgroundColor,
              title: title.color,
              detail: detail.color,
            };
          });
          const label = `${preset.id} ${variant} ${ink}`;
          expect(computed.border, label).toBe(expectedInk);
          expect(computed.title, label).toBe(expectedText);
          expect(computed.detail, label).toBe(expectedText);
          const background = parseRgb(computed.background);
          expect(contrastRatio(parseRgb(computed.title), background), label).toBeGreaterThanOrEqual(
            4.5,
          );
          expect(
            contrastRatio(parseRgb(computed.border), background),
            label,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    }
  } finally {
    await harness.close();
  }
});

test("providers that share a label keep one entry each", async () => {
  test.setTimeout(120_000);
  const { harness, window, threads } = await launchWithThread("limit-status-shared-label");
  try {
    const ref = threads[0].sessionRef;
    await emitTestSessionEvent(harness, limitEvent(ref, "openai", "refused"));
    await emitTestSessionEvent(harness, limitEvent(ref, "openai-codex", "refused"));
    const entries = window.getByTestId("limit-status-entry");
    await expect(entries).toHaveCount(2);
    await emitTestSessionEvent(harness, limitEvent(ref, "anthropic", "refused"));
    await expect(entries.locator(".limit-status__title")).toHaveText([
      "Anthropic limit reached",
      "OpenAI limit reached",
      "OpenAI limit reached",
    ]);
    await expect(entries).toHaveCount(3);
  } finally {
    await harness.close();
  }
});

test("a failure that names a refusing provider sends no notification after the status cleared", async () => {
  test.setTimeout(120_000);
  const { harness, window, notificationLogPath, threads } = await launchWithThread(
    "limit-status-tagged-failure",
  );
  try {
    const [threadA, threadB] = threads;
    await setSessionVisibilityOverride(harness, "inactive");
    await emitTestSessionEvent(harness, limitEvent(threadA.sessionRef, "anthropic", "refused"));
    await emitTestSessionEvent(harness, limitEvent(threadA.sessionRef, "anthropic", "served"));
    await expect(window.getByTestId("limit-status")).toHaveCount(0);
    await window.waitForTimeout(500);
    const log = () => readLog(notificationLogPath);
    const before = (await log()).length;

    const runId = await emitRunningEvent(harness, threadA, "Refused");
    await emitTestSessionEvent(harness, {
      type: "runFailed",
      sessionRef: threadA.sessionRef,
      timestamp: new Date(Date.now() + 1_000).toISOString(),
      runId,
      error: { message: "429 rate limit" },
      limitProvider: "anthropic",
    });
    await emitFailedEvent(harness, threadB, "Plain", "Plain failure");
    await expect
      .poll(async () => (await log()).length, { timeout: 15_000 })
      .toBeGreaterThan(before);
    await window.waitForTimeout(3_000);
    const entries = await log();
    const forThread = (id: string) => entries.filter((entry) => entry.sessionRef?.sessionId === id);
    expect(forThread(threadA.sessionRef.sessionId)).toEqual([]);
    expect(forThread(threadB.sessionRef.sessionId)).toHaveLength(1);
  } finally {
    await harness.close();
  }
});

const BRIDGE_NOTICES = [
  "Claude rate limit warning: 85% used (seven_day)",
  "Claude rate limit warning: 85% used ()",
  "Claude subscription rate limit reached (five_hour) — resets at 5:00:00 PM",
  "Claude subscription rate limit reached (five_hour) — requests are now billed to Extra Usage until 5:00:00 PM",
  "Claude Code request billed to Extra Usage: the system prompt may read as a third-party app, or this model needs usage credits on your plan",
];

function warningNotice(sessionRef: SessionRef, requestId: string, message: string) {
  return {
    type: "hostUiRequest" as const,
    sessionRef,
    timestamp: new Date().toISOString(),
    request: { kind: "notify" as const, requestId, level: "warning" as const, message },
  };
}

async function noticeMessages(window: Page, ref: SessionRef): Promise<string[]> {
  const state = await getDesktopState(window);
  const ui = state.sessionExtensionUiBySession[`${ref.workspaceId}:${ref.sessionId}`];
  return (ui?.notices ?? []).map((notice) => notice.message);
}

test("every limit notice text of the bridge is taken over", async () => {
  test.setTimeout(120_000);
  const { harness, window, notificationLogPath, threads } =
    await launchWithThread("limit-status-notices");
  try {
    await setSessionVisibilityOverride(harness, "inactive");
    // The last thread is the selected one.
    for (const [threadIndex, thread] of threads.entries()) {
      for (const [index, message] of BRIDGE_NOTICES.entries()) {
        await emitTestSessionEvent(
          harness,
          warningNotice(thread.sessionRef, `bridge-${threadIndex}-${index}`, message),
        );
      }
      expect(await noticeMessages(window, thread.sessionRef)).toEqual([]);
    }

    const entries = window.getByTestId("limit-status-entry");
    await expect(entries).toHaveCount(1);
    await expect(entries.locator(".limit-status__title")).toHaveText(
      "Anthropic extra usage is billed",
    );
    await window.waitForTimeout(3_000);
    const log = await readLog(notificationLogPath);
    expect(log.filter((entry) => entry.sessionRef)).toEqual([]);
    expect(log.map((entry) => entry.title)).toEqual(["Anthropic extra usage is billed"]);
  } finally {
    await harness.close();
  }
});

// Stands for pi-claude-bridge: the unified headers of a plan response, and its warning notice.
const nearLimitProviderSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function nearLimitProvider(pi) {
  let prompt = "";
  pi.on("before_agent_start", async (event, ctx) => {
    prompt = event.prompt ?? "";
    const used = /^USE (\d+)/m.exec(prompt);
    if (used) ctx.ui.notify("Claude rate limit warning: " + used[1] + "% used (five_hour)", "warning");
  });
  pi.registerProvider("claude-bridge", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "near-limit-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, _context, options) {
      const [, used, reset] = /^USE (\d+) RESET (\d+)/m.exec(prompt);
      options?.onResponse?.(
        {
          status: 200,
          headers: {
            "anthropic-ratelimit-unified-status": "allowed",
            "anthropic-ratelimit-unified-5h-utilization": String(Number(used) / 100),
            "anthropic-ratelimit-unified-5h-reset": reset,
            "anthropic-ratelimit-unified-7d-utilization": "0.4",
            "anthropic-ratelimit-unified-7d-reset": String(Number(reset) + 3 * 86400),
          },
        },
        model,
      );
      const message = {
        role: "assistant",
        content: [{ type: "text", text: "Served " + used }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      queueMicrotask(() => {
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "text_delta", contentIndex: 0, delta: message.content[0].text, partial: message });
        stream.push({ type: "done", reason: "stop", message });
      });
      return stream;
    },
  });
}
`;

test("threads of different families near the limit give one line and one notification", async () => {
  test.setTimeout(240_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const notificationLogPath = join(userDataDir, "notifications.jsonl");
  const workspacePath = await makeWorkspace("limit-status-near");
  await writeProjectExtension(workspacePath, "a-provider.ts", nearLimitProviderSource);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "claude-bridge",
      defaultModel: "scripted",
      enabledModels: ["claude-bridge/scripted"],
      packages: [],
      retry: { enabled: false },
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    notificationLogPath,
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await setSessionVisibilityOverride(harness, "inactive");
    const reset = Math.floor(Date.now() / 1000) + 3 * 3600;
    const refs: SessionRef[] = [];
    for (const [title, used, resetsAt] of [
      ["Near limit A", 82, reset],
      ["Near limit B", 84, reset + 1],
      ["Near limit C", 81, reset],
    ] as const) {
      const thread = await createThread(window, title);
      refs.push(thread.sessionRef);
      await window.getByTestId("composer").click();
      await window.keyboard.type(`USE ${used} RESET ${resetsAt}`);
      await window.keyboard.press("Enter");
      await expect(window.getByTestId("transcript")).toContainText(`Served ${used}`, {
        timeout: 60_000,
      });
      expect(await noticeMessages(window, thread.sessionRef)).toEqual([]);
    }

    await emitTestSessionEvent(harness, warningNotice(refs[0]!, "disk", "Disk almost full 7M"));
    expect(await Promise.all(refs.map((ref) => noticeMessages(window, ref)))).toEqual([
      ["Disk almost full 7M"],
      [],
      [],
    ]);
    const entries = window.getByTestId("limit-status-entry");
    await expect(entries).toHaveCount(1);
    await expect(entries.locator(".limit-status__title")).toHaveText(
      "Anthropic plan: 84% of 5-hour limit used",
    );
    await window.waitForTimeout(3_000);
    const log = await readLog(notificationLogPath);
    expect(log.filter((entry) => !entry.sessionRef).map((entry) => entry.title)).toEqual([
      "Anthropic plan: 82% of 5-hour limit used",
    ]);
    const threadEntries = log.filter((entry) => entry.sessionRef);
    expect(threadEntries.map((entry) => entry.sessionRef?.sessionId)).toEqual([refs[0]!.sessionId]);
    expect(threadEntries[0]?.body).toContain("Disk almost full 7M");
  } finally {
    await harness.close();
  }
});
