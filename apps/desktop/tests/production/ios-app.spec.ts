import { execFile, spawn, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import {
  clickSession,
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  seedAgentDir,
  startThreadFromSurface,
  stubNextOpenDialog,
  waitForWorkspaceByPath,
  makeWorkspace,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import {
  fakeGh,
  makeProject,
  makeTaskWorktree,
  providerSource,
  startAndMerge,
  tickQueue,
} from "../helpers/merge-queue-rig";
import {
  createRemotePairing,
  delayPhoneSubscribes,
  heldPhoneCommands,
  holdPhoneCommands,
  releasePhoneCommands,
  resyncPhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
} from "../helpers/remote-bridge";
import {
  childOf,
  childRef,
  createChild,
  endsWithToolResult,
  firstUser,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import { createStubBrowser } from "../helpers/stub-browser";

const repoRoot = resolve(__dirname, "..", "..", "..", "..");
const iosScript = resolve(repoRoot, "apps", "ios", "scripts", "ios.mjs");

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "The iOS simulator runs on macOS only");

test("the simulator app pairs, follows a thread and reconnects", async () => {
  test.setTimeout(900_000);

  // Build first, so the 5 minute pairing secret is not spent on the build.
  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-app");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const reply = () => ({ text: "Scripted reply" });
  let rig = await startStopWorkRig({ workspacePath, userDataDir, reply });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  let exit: Promise<number | null> | undefined;
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testPairsFollowsAndReconnects",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    exit = new Promise((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    await clickSession(rig.window, "Alpha");
    const transcript = () => rig.window.getByTestId("transcript");
    await expect(transcript()).toContainText("from my phone", { timeout: 180_000 });
    await expect(transcript()).toContainText("Scripted reply", { timeout: 60_000 });

    await rig.close();
    rig = await startStopWorkRig({ workspacePath, userDataDir, reply });
    await clickSession(rig.window, "Alpha");
    await expect(transcript()).toContainText("while offline", { timeout: 180_000 });
    await expect(transcript()).toContainText("after relaunch", { timeout: 180_000 });
    await expect(transcript().getByText("while offline")).toHaveCount(1);
    await expect(transcript()).not.toContainText("cancel me");

    await relay.stop();
    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("the simulator app shows the glass shell of a paired desktop", async () => {
  test.setTimeout(900_000);

  // Build first, so the 5 minute pairing secret is not spent on the build.
  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-glass");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const reply = () => ({ text: "Scripted reply" });
  const rig = await startStopWorkRig({ workspacePath, userDataDir, reply });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testGlassShell",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("the simulator app jumps to the latest, keeps a drag during a stream and lands a send at the bottom", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-scroll");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) => {
      const last = userMessages(request).at(-1);
      if (last === "fill") {
        return { text: Array.from({ length: 120 }, (_, i) => `Line ${i + 1}`).join("\n\n") };
      }
      if (last === "stream") {
        return {
          stream: Array.from({ length: 60 }, (_, i) => `Streamed ${i + 1}\n\n`),
          intervalMs: 250,
        };
      }
      return { text: "Scripted reply" };
    },
  });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testScrollAnchoring",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 600_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

const askChoiceExtension = (logDir: string) => String.raw`
import { appendFileSync } from "node:fs";

export default function askChoice(pi) {
  pi.registerTool({
    name: "ask_choice",
    label: "Ask choice",
    description: "Ask the user to pick an option",
    parameters: {
      type: "object",
      properties: { heading: { type: "string" }, options: { type: "array", items: { type: "string" } } },
    },
    async execute(_id, params, signal, _onUpdate, ctx) {
      const choice = await ctx.ui.select(params.heading + "\nWe need one store.", params.options, { signal });
      appendFileSync(${JSON.stringify(join(logDir, "answers.jsonl"))}, JSON.stringify(choice ?? null) + "\n");
      return { content: [{ type: "text", text: choice ? "picked " + choice : "closed" }], details: {} };
    },
  });
}
`;

test("the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const logDir = await makeUserDataDir("ios-cards-log-");
  const workspacePath = await makeWorkspace("ios-cards");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  await writeProjectExtension(workspacePath, "ask-choice.ts", askChoiceExtension(logDir));
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) => {
      const last = userMessages(request).at(-1);
      if (!endsWithToolResult(request) && last === "start") {
        return {
          tool: "ask_choice",
          args: { heading: "Which database?", options: ["Postgres", "SQLite"] },
        };
      }
      if (!endsWithToolResult(request) && last === "again") {
        return {
          tool: "ask_choice",
          args: { heading: "Which cache?", options: ["Redis", "None"] },
        };
      }
      return { text: "Done." };
    },
  });
  const answers = async (): Promise<string[]> => {
    try {
      return (await readFile(join(logDir, "answers.jsonl"), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string);
    } catch {
      return [];
    }
  };
  const sendFromWindow = async (text: string) => {
    await rig.window.getByTestId("composer").fill(text);
    await rig.window.getByTestId("send").click();
  };
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testAnswersCards",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    await clickSession(rig.window, "Alpha");
    await sendFromWindow("start");
    await expect.poll(answers, { timeout: 180_000 }).toEqual(["SQLite"]);
    await expect
      .poll(() => rig.server.requests.some((r) => userMessages(r).includes("keep it small")), {
        timeout: 60_000,
      })
      .toBe(true);

    await holdPhoneCommands(rig.harness);
    await sendFromWindow("again");
    await expect.poll(() => heldPhoneCommands(rig.harness), { timeout: 180_000 }).toBe(1);
    await answerCard(rig.window, "None");
    await expect.poll(answers, { timeout: 60_000 }).toEqual(["SQLite", "None"]);
    await releasePhoneCommands(rig.harness);

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
    expect(await answers()).toEqual(["SQLite", "None"]);
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("the simulator app keeps the end of the transcript just above the composer", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const logDir = await makeUserDataDir("ios-end-log-");
  const workspacePath = await makeWorkspace("ios-end");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  await writeProjectExtension(workspacePath, "ask-choice.ts", askChoiceExtension(logDir));
  const sentence = "Same designer, implementer and reviewer, test change only. ";
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) => {
      if (endsWithToolResult(request)) return { text: "Done." };
      const last = userMessages(request).at(-1);
      if (last === "fill") {
        return { text: Array.from({ length: 120 }, (_, i) => `Line ${i + 1}`).join("\n\n") };
      }
      if (last === "long") {
        return {
          text: Array.from({ length: 16 }, (_, i) => `Para ${i + 1}. ${sentence.repeat(6)}`).join(
            "\n\n",
          ),
        };
      }
      if (last === "card") {
        return {
          tool: "ask_choice",
          args: {
            heading: "Which database?",
            options: [
              "Allow one more fix round (recommended). Same designer, implementer and reviewer.",
              "Accept it as a known gap. The PR is marked ready and goes to the merge queue now.",
            ],
          },
        };
      }
      return { text: "Scripted reply" };
    },
  });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testTranscriptEndStaysAboveComposer",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 600_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("the simulator app takes an archived row out of the list before the desktop answers", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-archive");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: () => ({ text: "Scripted reply" }),
  });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    await createNamedThread(rig.window, "Beta");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testArchivedRowLeavesTheListAtOnce",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    // The desktop holds the archive for 5 seconds, so only the phone's own view can take the row out.
    await holdPhoneCommands(rig.harness);
    await expect.poll(() => heldPhoneCommands(rig.harness), { timeout: 240_000 }).toBe(1);
    await new Promise((done) => setTimeout(done, 5_000));
    await releasePhoneCommands(rig.harness);

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
    await expect
      .poll(async () =>
        (await getDesktopState(rig.window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .filter((session) => session.archivedAt !== undefined)
          .map((session) => session.title),
      )
      .toEqual(["Beta"]);
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

const askLongChoiceExtension = () => String.raw`
export default function askLongChoice(pi) {
  pi.registerTool({
    name: "ask_choice",
    label: "Ask choice",
    description: "Ask the user to pick an option",
    parameters: {
      type: "object",
      properties: { heading: { type: "string" }, options: { type: "array", items: { type: "string" } } },
    },
    async execute(_id, params, signal, _onUpdate, ctx) {
      const lines = Array.from({ length: 80 }, (_, i) => "Line " + (i + 1)).join("\n\n");
      const choice = await ctx.ui.select(params.heading + "\n\n" + lines, params.options, { signal });
      return { content: [{ type: "text", text: choice ? "picked " + choice : "closed" }], details: {} };
    },
  });
}
`;

test("the simulator app scrolls from the card to its long context", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-context");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  await writeProjectExtension(workspacePath, "ask-choice.ts", askLongChoiceExtension());
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) => {
      const last = userMessages(request).at(-1);
      if (!endsWithToolResult(request) && last === "start") {
        return {
          tool: "ask_choice",
          args: { heading: "Which database?", options: ["Postgres", "SQLite"] },
        };
      }
      return { text: "Done." };
    },
  });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testShowsCardContext",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    await clickSession(rig.window, "Alpha");
    await rig.window.getByTestId("composer").fill("start");
    await rig.window.getByTestId("send").click();

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("the simulator app shows a provider limit in its banner and clears it", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-limit");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: () => ({ text: "Scripted reply" }),
  });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testShowsProviderLimit",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    const state = await getDesktopState(rig.window);
    const workspace = state.workspaces.find((entry) => entry.path === workspacePath);
    const alpha = workspace?.sessions.find((entry) => entry.title === "Alpha");
    if (!workspace || !alpha) throw new Error("Expected the thread Alpha");
    const sessionRef = { workspaceId: workspace.id, sessionId: alpha.id };
    const limitEvent = (state: "refused" | "served") => ({
      type: "providerLimit" as const,
      sessionRef,
      timestamp: new Date().toISOString(),
      provider: "anthropic",
      model: "claude-opus-5-5",
      modelName: "Claude Opus 5.5",
      state,
      ...(state === "refused"
        ? { billing: "plan" as const, resetsAt: new Date(Date.now() + 3 * 3_600_000).toISOString() }
        : {}),
    });
    await emitTestSessionEvent(rig.harness, limitEvent("refused"));

    await clickSession(rig.window, "Alpha");
    await expect(rig.window.getByTestId("transcript")).toContainText("limit seen on phone", {
      timeout: 180_000,
    });
    await emitTestSessionEvent(rig.harness, limitEvent("served"));

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("a notification tap opens its thread from the background and from a cold launch", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }
  // The iOS 27.0 simulator never shows the notification permission alert, so this runs on 26.3.
  const simulator = spawnSync("node", [iosScript, "simulator", "--runtime", "26.3"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (simulator.status !== 0) {
    throw new Error(
      `ios.mjs simulator failed:\n${`${simulator.stdout}${simulator.stderr}`.slice(-4000)}`,
    );
  }
  const udid = simulator.stdout.trim();

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-tap");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: () => ({ text: "Scripted reply" }),
  });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  let pusher: ReturnType<typeof setInterval> | undefined;
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);
    const state = await getDesktopState(rig.window);
    const workspace = state.workspaces.find((entry) => entry.path === workspacePath);
    const alpha = workspace?.sessions.find((entry) => entry.title === "Alpha");
    if (!workspace || !alpha) throw new Error("Expected the thread Alpha");
    const apns = join(await mkdtemp(join(tmpdir(), "ios-tap-")), "push.apns");
    await writeFile(
      apns,
      JSON.stringify({
        aps: {
          alert: { body: "A thread needs your attention." },
          sound: "default",
          "mutable-content": 1,
        },
        thread: `${workspace.id}:${alpha.id}`,
      }),
    );

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--runtime",
        "26.3",
        "--only",
        "PiUITests/DesktopE2ETests/testNotificationTapOpensItsThread",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    pusher = setInterval(() => {
      spawn("xcrun", ["simctl", "push", udid, "me.kirsteins.pi", apns], { stdio: "ignore" });
    }, 5_000);

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 600_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } catch (error) {
    throw new Error(`${String(error)}\nXCUITest output:\n${output.slice(-4000)}`);
  } finally {
    if (pusher) clearInterval(pusher);
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

const quickChoiceExtension = (logDir: string) => String.raw`
import { appendFileSync } from "node:fs";

export default function quickChoice(pi) {
  pi.registerTool({
    name: "ask_quick",
    label: "Ask quick",
    description: "Ask the merge question",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const choice = await ctx.ui.select(
        "PR #21 is ready. Merge it?",
        ["Merge and archive", "Merge, keep open", "Not yet"],
        { signal, quickAnswer: true },
      );
      appendFileSync(${JSON.stringify(join(logDir, "answers.jsonl"))}, JSON.stringify(choice ?? null) + "\n");
      return { content: [{ type: "text", text: choice ? "picked " + choice : "closed" }], details: {} };
    },
  });
}
`;

test("a notification action answers its card from a cold launch and a failed one posts a follow-up", async () => {
  test.setTimeout(1_500_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }
  const simulator = spawnSync("node", [iosScript, "simulator", "--runtime", "26.3"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (simulator.status !== 0) {
    throw new Error(
      `ios.mjs simulator failed:\n${`${simulator.stdout}${simulator.stderr}`.slice(-4000)}`,
    );
  }
  const udid = simulator.stdout.trim();

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const logDir = await makeUserDataDir("ios-quick-log-");
  const workspacePath = await makeWorkspace("ios-quick");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  await writeProjectExtension(workspacePath, "quick-choice.ts", quickChoiceExtension(logDir));
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) => {
      const last = userMessages(request).at(-1);
      if (!endsWithToolResult(request) && last === "start") return { tool: "ask_quick", args: {} };
      return { text: "Done." };
    },
  });
  const answers = async (): Promise<string[]> => {
    try {
      return (await readFile(join(logDir, "answers.jsonl"), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string);
    } catch {
      return [];
    }
  };
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  let pusher: ReturnType<typeof setInterval> | undefined;
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);
    await clickSession(rig.window, "Alpha");
    await rig.window.getByTestId("composer").fill("start");
    await rig.window.getByTestId("send").click();

    const options = ["Merge and archive", "Merge, keep open", "Not yet"];
    const quick = await (async () => {
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        const state = await getDesktopState(rig.window);
        const workspace = state.workspaces.find((entry) => entry.path === workspacePath);
        const alpha = workspace?.sessions.find((entry) => entry.title === "Alpha");
        if (workspace && alpha) {
          const thread = `${workspace.id}:${alpha.id}`;
          const card = state.sessionExtensionUiBySession[thread]?.pendingDialogs[0]?.requestId;
          if (card) return { thread, card, options };
        }
        await new Promise((done) => setTimeout(done, 500));
      }
      throw new Error("Expected the merge card on Alpha");
    })();
    const category = `pi.quick.${createHash("sha256")
      .update(options.map((option) => `${Buffer.byteLength(option)}:${option}`).join(""))
      .digest("hex")
      .slice(0, 16)}`;
    const apnsDir = await mkdtemp(join(tmpdir(), "ios-quick-"));
    const apns = join(apnsDir, "push.apns");
    const wantFile = join(apnsDir, "want-notification");
    await writeFile(
      apns,
      JSON.stringify({
        aps: {
          alert: { title: "Alpha", body: "PR #21 is ready. Merge it?" },
          sound: "default",
          category,
        },
        thread: quick.thread,
        quick,
      }),
    );

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--runtime",
        "26.3",
        "--only",
        "PiUITests/DesktopE2ETests/testNotificationActionAnswersItsCard",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
        "--env",
        `PI_E2E_WANT_FILE=${wantFile}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    pusher = setInterval(() => {
      if (!existsSync(wantFile)) return;
      spawn("xcrun", ["simctl", "push", udid, "me.kirsteins.pi", apns], { stdio: "ignore" });
    }, 5_000);

    const failsEarly = exit.then((code) => {
      if (code === 0) return new Promise<never>(() => undefined);
      throw new Error(`The XCUITest run ended with ${String(code)}`);
    });
    await Promise.race([
      expect.poll(answers, { timeout: 900_000 }).toEqual(["Merge, keep open"]),
      failsEarly,
    ]);
    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 900_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}`);
    }
    expect(await answers()).toEqual(["Merge, keep open"]);
  } catch (error) {
    throw new Error(
      `${String(error)}\nanswers: ${JSON.stringify(await answers())}\nXCUITest output:\n${output.slice(-15000)}`,
    );
  } finally {
    if (pusher) clearInterval(pusher);
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("the simulator app shows the merge queue from a real desktop, opens a thread from it, leaves and resumes", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  await writeFile(
    join(userDataDir, "merge-queue.json"),
    JSON.stringify({
      version: 1,
      entries: [],
      lanes: [
        {
          repository: "acme/old",
          base: "jk",
          ejectsInRow: 3,
          pausedAt: "2026-12-26T09:00:00.000Z",
        },
      ],
    }),
  );
  const widgets = await makeProject("ios-queue-widgets");
  const tools = await makeProject("ios-queue-tools");
  const alphaPath = await makeWorkspace("ios-queue-alpha");
  await writeProjectExtension(alphaPath, "a-provider.ts", providerSource);
  const worktrees = {
    A: await makeTaskWorktree(widgets, "a", "Task A"),
    B: await makeTaskWorktree(widgets, "b", "Task B"),
    D: await makeTaskWorktree(tools, "d", "Task D"),
  };
  const flagFile = join(userDataDir, "d-flag");
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(join(bin, "gh"), fakeGh(flagFile));
  await chmod(join(bin, "gh"), 0o755);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "merge-queue-test",
      defaultModel: "scripted",
      enabledModels: ["merge-queue-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [alphaPath, worktrees.A, worktrees.B, worktrees.D],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` },
  });
  const window = await harness.firstWindow();
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    for (const path of [alphaPath, ...Object.values(worktrees)]) {
      await waitForWorkspaceByPath(window, path);
    }
    const alpha = (await getDesktopState(window)).workspaces.find((w) => w.path === alphaPath)!;
    await createNamedThread(window, "Alpha", { workspaceName: alpha.name });
    const a = await startAndMerge(window, worktrees.A, "Task A", 21);
    const b = await startAndMerge(window, worktrees.B, "Task B", 22);
    await startAndMerge(window, worktrees.D, "Task D", 24);

    // D's head gets a new commit with a failed lint run: its checks start again, the run is
    // re-run once, fails again, and D is ejected to fixing CI.
    const queue = window.getByTestId("merge-queue");
    // The desktop's row starts closed, and its task rows show only while it is open.
    await window.getByTestId("merge-queue-toggle").click();
    await expect(window.getByTestId("merge-queue-toggle")).toHaveAttribute("aria-expanded", "true");
    // The flag comes only once D is the head of its lane, so its checks are the ones that fail.
    await expect
      .poll(
        async () => {
          await tickQueue(harness);
          return queue
            .getByTestId("merge-queue-row")
            .filter({ hasText: /Waiting for CI|Merging/ })
            .count();
        },
        { timeout: 120_000 },
      )
      .toBeGreaterThan(0);
    await writeFile(flagFile, "");
    await expect
      .poll(
        async () => {
          await tickQueue(harness);
          return queue.getByTestId("merge-queue-row").filter({ hasText: "Fixing CI" }).count();
        },
        { timeout: 120_000 },
      )
      .toBe(1);

    await turnOnPhoneAccess(window);
    const payload = await createRemotePairing(harness);
    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testShowsMergeQueueLeavesAndResumes",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 400_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }

    const state = JSON.parse(await readFile(b.stateFile, "utf8")) as Record<string, unknown>;
    expect(state.mergeApproval).toBeUndefined();
    await window
      .locator(`.session-row[data-session-id="${b.ref.sessionId}"] .session-row__select`)
      .click();
    const left = window.locator('[data-custom-type="merge-queue-left"]');
    await expect(left).toHaveCount(1);
    await expect(left).toContainText("removed");
    const saved = JSON.parse(await readFile(join(userDataDir, "merge-queue.json"), "utf8")) as {
      lanes: { repository: string }[];
    };
    expect(saved.lanes.map((lane) => lane.repository)).not.toContain("acme/old");
    expect(a.pr).toBe(21);
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await harness.close().catch(() => undefined);
  }
});

test("the simulator app shows Stopping while the desktop holds the stop", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-stop");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({ workspacePath, userDataDir, reply: () => ({ hang: true }) });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await createNamedThread(rig.window, "Alpha");
    const alpha = await selectedRef(rig.window);
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testStopShowsStoppingAtOnce",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    // The phone's own message starts the run, so Alpha is open on the phone when the hold starts.
    await expect.poll(() => rig.server.pendingRequestCount(), { timeout: 240_000 }).toBe(1);
    await holdPhoneCommands(rig.harness);
    await expect.poll(() => heldPhoneCommands(rig.harness), { timeout: 120_000 }).toBe(1);
    // Long enough for the phone to check its view and to tap a second time.
    await new Promise((done) => setTimeout(done, 12_000));
    expect(await heldPhoneCommands(rig.harness)).toBe(1);
    await releasePhoneCommands(rig.harness);

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
    await expect.poll(async () => (await sessionOf(rig.window, alpha))?.status).not.toBe("running");
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

// Threads whose first message starts with "a" are Alpha, with "b" Bravo. Each reply holds a 60-line
// code block, then a line of its own: ALPHA-END for Alpha's eighth reply, else a numbered marker.
function codeReply(request: ScriptedChatRequest): { text: string } {
  const count = userMessages(request).length;
  const marker = firstUser(request).startsWith("b")
    ? "BRAVO-END"
    : count === 8
      ? "ALPHA-END"
      : `ALPHA-REPLY-${count}`;
  const lines = Array.from({ length: 60 }, (_, n) => `code line ${n + 1} of reply ${count}`);
  return { text: `Reply ${count}\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n\n${marker}` };
}

async function sendAndWait(rig: StopWorkRig, text: string, reply: string): Promise<void> {
  await rig.window.getByTestId("composer").fill(text);
  await rig.window.getByTestId("send").click();
  await expect(rig.window.getByTestId("transcript")).toContainText(reply, { timeout: 60_000 });
}

async function threadWithEightReplies(
  rig: StopWorkRig,
  title: string,
  prefix: string,
  finalMarker: string,
): Promise<void> {
  await createNamedThread(rig.window, title);
  for (let n = 1; n <= 8; n += 1) {
    await sendAndWait(rig, `${prefix}${n}`, n === 8 ? finalMarker : `Reply ${n}`);
  }
}

function runXcuiTest(
  name: string,
  payload: string,
  extra: readonly string[] = [],
): { exit: Promise<number | null>; output: () => string; stop: () => void } {
  let output = "";
  const child = spawn(
    "node",
    [
      iosScript,
      "test",
      "--no-build",
      ...extra,
      "--only",
      `PiUITests/DesktopE2ETests/${name}`,
      "--env",
      `PI_E2E_PAYLOAD=${payload}`,
    ],
    { cwd: repoRoot },
  );
  child.stdout?.on("data", (chunk) => (output += chunk));
  child.stderr?.on("data", (chunk) => (output += chunk));
  const exit = new Promise<number | null>((done) => {
    child.on("close", (code) => done(code));
    child.on("error", () => done(-1));
  });
  return {
    exit,
    output: () => output,
    stop: () => {
      if (child.exitCode === null) child.kill("SIGINT");
    },
  };
}

// The XCUITest's own failure lines first, then the end of its output.
function xcuiReport(run: ReturnType<typeof runXcuiTest> | undefined): string {
  const output = run?.output() ?? "";
  const causes = [
    ...new Set(output.split("\n").filter((line) => /error:|Unable to boot|launchd/.test(line))),
  ]
    .map((line) => line.replace(/^.*PiUITests\//, ""))
    .join("\n");
  return `XCUITest failures:\n${causes || "(none printed)"}\nXCUITest output:\n${output.slice(-6000)}`;
}

// Rejects with the XCUITest report as soon as the run ends with a failure, instead of at a timeout.
function failsEarly(run: ReturnType<typeof runXcuiTest>): Promise<never> {
  return run.exit.then((code) => {
    if (code === 0) return new Promise<never>(() => undefined);
    throw new Error(`The XCUITest run ended with ${String(code)}\n${xcuiReport(run)}`);
  });
}

test("the simulator app opens a thread from its cache and keeps the last message in view", async () => {
  test.setTimeout(1_200_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-cache");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  let rig = await startStopWorkRig({ workspacePath, userDataDir, reply: codeReply });
  let run: ReturnType<typeof runXcuiTest> | undefined;
  try {
    await threadWithEightReplies(rig, "Alpha", "a", "ALPHA-END");
    await createNamedThread(rig.window, "Bravo");
    await sendAndWait(rig, "b1", "BRAVO-END");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);
    run = runXcuiTest("testOpensFromCacheAndKeepsTheLastMessage", payload);

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await Promise.race([
      expect(dialog).toBeVisible({ timeout: 420_000 }),
      ...(run ? [failsEarly(run)] : []),
    ]);
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    const refOf = async (title: string) => {
      const state = await getDesktopState(rig.window);
      const workspace = state.workspaces.find((entry) => entry.path === workspacePath)!;
      const thread = workspace.sessions.find((entry) => entry.title === title);
      if (!thread) throw new Error(`Expected the thread ${title}`);
      return { workspaceId: workspace.id, sessionId: thread.id };
    };
    const rename = (title: string, to: string) =>
      refOf(title).then((ref) =>
        rig.window.evaluate(
          ([target, name]) => globalThis.window.piApp?.renameSession(target, name),
          [ref, to] as const,
        ),
      );
    const transcript = () => rig.window.getByTestId("transcript");

    const phoneSteps = async () => {
      await clickSession(rig.window, "Bravo");
      await expect(transcript()).toContainText("ready", { timeout: 180_000 });
      await expect(transcript()).toContainText("BRAVO-END", { timeout: 60_000 });
      await delayPhoneSubscribes(rig.harness, 5000);
      await rename("Bravo", "Go");

      await clickSession(rig.window, "Alpha");
      await expect(transcript()).toContainText("phone draft more", { timeout: 180_000 });
      await expect(transcript()).toContainText("ALPHA-REPLY-9", { timeout: 60_000 });
      await delayPhoneSubscribes(rig.harness, 0);
      await resyncPhone(rig.harness);
      await rename("Alpha", "Alpha resynced");
    };
    await Promise.race([phoneSteps(), failsEarly(run)]);

    await rig.close();
    rig = await startStopWorkRig({ workspacePath, userDataDir, reply: codeReply });
    await waitForWorkspaceByPath(rig.window, workspacePath);
    await rename("Alpha resynced", "Alpha back");

    const code = await Promise.race([
      run.exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 600_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}\n${xcuiReport(run)}`);
    }
  } catch (error) {
    throw new Error(`${String(error)}\n${xcuiReport(run)}`);
  } finally {
    run?.stop();
    await rig.close().catch(() => undefined);
  }
});

test("a notification tap while another thread is open shows the tapped thread with its own draft", async () => {
  test.setTimeout(1_200_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }
  // The iOS 27.0 simulator never shows the notification permission alert, so this runs on 26.3.
  const simulator = spawnSync("node", [iosScript, "simulator", "--runtime", "26.3"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (simulator.status !== 0) {
    throw new Error(
      `ios.mjs simulator failed:\n${`${simulator.stdout}${simulator.stderr}`.slice(-4000)}`,
    );
  }
  const udid = simulator.stdout.trim();

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-switch");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({ workspacePath, userDataDir, reply: codeReply });
  let run: ReturnType<typeof runXcuiTest> | undefined;
  let pusher: ReturnType<typeof setInterval> | undefined;
  try {
    await threadWithEightReplies(rig, "Alpha", "a", "ALPHA-END");
    await threadWithEightReplies(rig, "Bravo", "b", "BRAVO-END");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);
    const state = await getDesktopState(rig.window);
    const workspace = state.workspaces.find((entry) => entry.path === workspacePath);
    const alpha = workspace?.sessions.find((entry) => entry.title === "Alpha");
    if (!workspace || !alpha) throw new Error("Expected the thread Alpha");
    const apns = join(await mkdtemp(join(tmpdir(), "ios-switch-")), "push.apns");
    await writeFile(
      apns,
      JSON.stringify({
        aps: {
          alert: { body: "A thread needs your attention." },
          sound: "default",
          "mutable-content": 1,
        },
        thread: `${workspace.id}:${alpha.id}`,
      }),
    );
    run = runXcuiTest("testNotificationTapSwitchesThreadInPlace", payload, ["--runtime", "26.3"]);

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await Promise.race([
      expect(dialog).toBeVisible({ timeout: 420_000 }),
      ...(run ? [failsEarly(run)] : []),
    ]);
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    pusher = setInterval(() => {
      spawn("xcrun", ["simctl", "push", udid, "me.kirsteins.pi", apns], { stdio: "ignore" });
    }, 5_000);

    const code = await Promise.race([
      run.exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 600_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}\n${xcuiReport(run)}`);
    }
  } catch (error) {
    throw new Error(`${String(error)}\n${xcuiReport(run)}`);
  } finally {
    if (pusher) clearInterval(pusher);
    run?.stop();
    await rig.close().catch(() => undefined);
  }
});

const askStoreExtension = (logDir: string) => String.raw`
import { appendFileSync } from "node:fs";

export default function askStore(pi) {
  pi.registerTool({
    name: "ask_store",
    label: "Ask store",
    description: "Ask the user which store to use",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const choice = await ctx.ui.select("Which store?", ["Disk", "Memory"], { signal });
      appendFileSync(${JSON.stringify(join(logDir, "answers.jsonl"))}, JSON.stringify(choice ?? null) + "\n");
      return { content: [{ type: "text", text: choice ? "picked " + choice : "closed" }], details: {} };
    },
  });
}
`;

test("the simulator app answers a worker's card in its lead and shows the worker's label", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const run = promisify(execFile);
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const logDir = await makeUserDataDir("ios-worker-card-log-");
  const workspacePath = await makeGitWorkspace("ios-worker-card");
  await mkdir(join(workspacePath, "openspec"), { recursive: true });
  await writeFile(join(workspacePath, "openspec", "config.yaml"), "schema: spec-driven\n");
  await writeProjectExtension(workspacePath, "ask-store.ts", askStoreExtension(logDir));
  await run("git", ["add", "-A"], { cwd: workspacePath });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: workspacePath });
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) => {
      if (!(userMessages(request)[0] ?? "").startsWith("Role: reviewer")) return { text: "Done." };
      return endsWithToolResult(request) ? { text: "Done." } : { tool: "ask_store", args: {} };
    },
  });
  const answers = async (): Promise<string[]> => {
    try {
      return (await readFile(join(logDir, "answers.jsonl"), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string);
    } catch {
      return [];
    }
  };
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await waitForWorkspaceByPath(rig.window, workspacePath);
    await startThreadFromSurface(rig.window, { environment: "worktree", prompt: "Ship it" });
    await expect(rig.window.locator(".timeline-item--assistant")).toHaveCount(1, {
      timeout: 60_000,
    });
    const lead = await selectedRef(rig.window);
    await rig.window.evaluate(
      (target) => globalThis.window.piApp.renameSession(target, "Lead"),
      lead,
    );
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testAnswersWorkerCard",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    await createChild(rig.harness, lead, "Role: reviewer | Effort: low | Task: Review");
    await expect.poll(answers, { timeout: 240_000 }).toEqual(["Disk"]);

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
    expect(await answers()).toEqual(["Disk"]);
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});

test("the simulator app continues a helper's run without an MCP server", async () => {
  test.setTimeout(900_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const prompt = "Use the srv server";
  const run = promisify(execFile);
  const oauth = await startOAuthMcpServer();
  const stub = await createStubBrowser("approve");
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeGitWorkspace("ios-mcp-card");
  await mkdir(join(workspacePath, "openspec"), { recursive: true });
  await writeFile(join(workspacePath, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "-A"], { cwd: workspacePath });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: workspacePath });
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    envOverrides: stub.env,
    seed: (agentDir) =>
      writeFile(
        join(agentDir, "mcp.json"),
        JSON.stringify({ mcpServers: { srv: { url: oauth.url, exposure: "deferred" } } }),
      ),
    reply: (request) => {
      if (firstUser(request) !== prompt) return { text: "Done." };
      return request.messages.some((message) => message.role === "tool")
        ? { text: "Answered without srv" }
        : { tool: "tool_search", args: { query: "srv echo" } };
    },
  });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await waitForWorkspaceByPath(rig.window, workspacePath);
    await startThreadFromSurface(rig.window, { environment: "worktree", prompt: "Ship it" });
    await expect(rig.window.locator(".timeline-item--assistant")).toHaveCount(1, {
      timeout: 60_000,
    });
    const lead = await selectedRef(rig.window);
    await rig.window.evaluate(
      (target) => globalThis.window.piApp.renameSession(target, "Lead"),
      lead,
    );
    const created = await createChild(rig.harness, lead, prompt);
    const helper = childRef(
      await childOf(rig.window, lead, String(created.details?.childSessionId)),
    );
    const helperId = `${helper.workspaceId}:${helper.sessionId}`;
    await expect
      .poll(
        async () =>
          (await getDesktopState(rig.window)).mcpWaitsBySession[helperId]?.map(
            (wait) => wait.server,
          ),
        { timeout: 60_000 },
      )
      .toEqual(["srv"]);
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testContinuesAHelpersRunWithoutAnMcpServer",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
        "--env",
        `PI_E2E_HELPER=${helperId}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    const exit = new Promise<number | null>((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 420_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
    await expect
      .poll(async () => {
        const session = await sessionOf(rig.window, helper);
        return [session?.status, session?.preview];
      })
      .toEqual(["idle", "Answered without srv"]);
    expect(oauth.toolCalls).toEqual([]);
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
    await oauth.close();
  }
});

const GIF_BYTES = 5_000_000;

/** A plain PNG of one grey, large enough to see. */
function plainPng(grey: number): Buffer {
  const [width, height] = [400, 300];
  const chunk = (name: string, data: Buffer) => {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0);
    out.write(name, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0], 8);
  const rows = Buffer.alloc((width + 1) * height, grey);
  for (let y = 0; y < height; y += 1) rows[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Makes the desktop's reads of the GIF wait from `from` on, until the hold moves. */
async function holdGifReads(rig: StopWorkRig, from: number): Promise<void> {
  await rig.harness.electronApp.evaluate(
    async (_electron, { from, size }) => {
      const held = globalThis as typeof globalThis & { piGifHold?: number };
      const first = held.piGifHold === undefined;
      held.piGifHold = from;
      if (!first) return;
      const fs = process.getBuiltinModule("fs/promises");
      const handle = await fs.open(process.execPath, "r");
      type Read = (this: typeof handle, ...args: unknown[]) => Promise<unknown>;
      const prototype = Object.getPrototypeOf(handle) as { read: Read };
      await handle.close();
      const read = prototype.read;
      prototype.read = async function (...args) {
        const position = args[3];
        if (typeof position === "number" && (await this.stat()).size === size) {
          while (position >= held.piGifHold!) await new Promise((done) => setTimeout(done, 100));
        }
        return read.apply(this, args);
      };
    },
    { from, size: GIF_BYTES },
  );
}

test("the simulator app shows a large image's progress after a tap, and shows and swipes the thread's images", async () => {
  test.setTimeout(1_800_000);

  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-images");
  const images = join(workspacePath, "shots");
  await mkdir(images);
  const [first, second, last, gif] = ["first.png", "second.png", "last.png", "moving.gif"].map(
    (name) => join(images, name),
  ) as [string, string, string, string];
  await writeFile(first, plainPng(60));
  await writeFile(second, plainPng(130));
  await writeFile(last, plainPng(200));
  await promisify(execFile)("/usr/bin/sips", ["-s", "format", "gif", first, "--out", gif]);
  const picture = await readFile(gif);
  await writeFile(gif, Buffer.concat([picture, Buffer.alloc(GIF_BYTES - picture.length)]));
  const want = join(userDataDir, "want-step");

  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: (request) => {
      const prompt = JSON.stringify(userMessages(request).at(-1));
      const long = /long (\d+)/.exec(prompt)?.[1];
      if (long) return { text: `${"A long reply. ".repeat(560)}LONG-END-${long}` };
      if (prompt.includes("show second")) return { text: `![Second](${second})\n\nSECOND-END` };
      if (prompt.includes("name the animation")) return { text: `It is ${gif}\n\nGIF-END` };
      if (prompt.includes("one more")) return { text: `![](${second})\n\nARRIVED` };
      return { text: prompt.includes("the last one") ? "LAST-END" : "FIRST-END" };
    },
  });
  let run: ReturnType<typeof runXcuiTest> | undefined;
  try {
    await createNamedThread(rig.window, "Alpha");
    await sendAndWait(rig, `see ${first}`, "FIRST-END");
    for (let n = 1; n <= 10; n += 1) await sendAndWait(rig, `long ${n}`, `LONG-END-${n}`);
    await sendAndWait(rig, "show second", "SECOND-END");
    await sendAndWait(rig, "name the animation", "GIF-END");
    await stubNextOpenDialog(rig.harness, [last]);
    await rig.window.getByRole("button", { name: "Attach files" }).click();
    await expect(rig.window.locator(".composer-attachment")).toHaveCount(1);
    await sendAndWait(rig, "the last one", "LAST-END");

    await holdGifReads(rig, 1_975_500);
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);
    run = runXcuiTest("testShowsLargeImageProgressAndSwipesImages", payload, [
      "--env",
      `PI_E2E_WANT_FILE=${want}`,
      "--env",
      `PI_E2E_GIF=${gif}`,
    ]);

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await Promise.race([expect(dialog).toBeVisible({ timeout: 420_000 }), failsEarly(run)]);
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    // The XCUITest writes the step it wants; removing the file tells it the step is done.
    const step = async (wanted: string, act: () => Promise<void>) => {
      await expect
        .poll(() => readFile(want, "utf8").catch(() => ""), { timeout: 600_000 })
        .toBe(wanted);
      await act();
      await rm(want);
    };
    const steps = async () => {
      await step("further", () => holdGifReads(rig, 3_975_500));
      await step("release", () => holdGifReads(rig, Number.MAX_SAFE_INTEGER));
      await step("reply", () => sendAndWait(rig, "one more", "ARRIVED"));
    };
    await Promise.race([steps(), failsEarly(run)]);

    const code = await Promise.race([
      run.exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 600_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}\n${xcuiReport(run)}`);
    }
  } catch (error) {
    throw new Error(`${String(error)}\n${xcuiReport(run)}`);
  } finally {
    await holdGifReads(rig, Number.MAX_SAFE_INTEGER).catch(() => undefined);
    run?.stop();
    await rig.close().catch(() => undefined);
  }
});
