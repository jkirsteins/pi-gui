import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  openNewThread,
  seedAgentDir,
} from "../helpers/electron-app";
import { startScriptedOpenAiServer, type ScriptedReply } from "../helpers/scripted-openai-server";

const DRAFT = "add a refine button";
const REFINED = "Goal: Add a Refine button.";

const MODEL_ENTRY = {
  reasoning: false,
  input: ["text"],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128000,
  maxTokens: 4096,
};

const ANTHROPIC_AUTH = { anthropic: { type: "api_key", key: "test-anthropic-key" } };

const refineAnswer = (questions: readonly { question: string; options: string[] }[] = []) =>
  JSON.stringify({ prompt: REFINED, questions });

/** A desktop whose cheap model (`anthropic/claude-haiku-5-5`) is a scripted local server. */
async function launchRefineDesktop(options: {
  readonly credentials: boolean;
  readonly secondWorkspace?: boolean;
  readonly reply: () => ScriptedReply | Promise<ScriptedReply>;
}) {
  const server = await startScriptedOpenAiServer(options.reply);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeGitWorkspace("prompt-refine-workspace");
  const secondPath = options.secondWorkspace
    ? await makeGitWorkspace("prompt-refine-workspace-b")
    : undefined;
  await seedAgentDir(agentDir, { withOpenAiAuth: false });
  const writeAuth = (credentials: boolean) =>
    writeFile(join(agentDir, "auth.json"), JSON.stringify(credentials ? ANTHROPIC_AUTH : {}));
  await writeAuth(options.credentials);
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        anthropic: {
          baseUrl: server.baseUrl,
          api: "openai-completions",
          models: [{ id: "claude-haiku-5-5", name: "claude-haiku-5-5", ...MODEL_ENTRY }],
        },
      },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: secondPath ? [workspacePath, secondPath] : [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await openNewThread(window);
  return {
    harness,
    server,
    window,
    writeAuth,
    projects: [workspacePath, secondPath].map((path) => (path ? basename(path) : "")),
    close: async () => {
      await harness.close();
      await server.close();
    },
  };
}

const refineButton = (window: Page) => window.getByRole("button", { name: "Refine prompt" });
const undoButton = (window: Page) => window.getByRole("button", { name: "Undo refine" });
const composerOf = (window: Page) => window.getByTestId("new-thread-composer");
const cards = (window: Page) => window.getByTestId("extension-dialog");

test("the refine button is disabled for an empty draft and busy while the model runs", async () => {
  test.setTimeout(90_000);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { window, close } = await launchRefineDesktop({
    credentials: true,
    reply: async () => {
      await held;
      return { text: refineAnswer() };
    },
  });

  try {
    const composer = composerOf(window);
    for (const environment of ["Worktree", "Local"]) {
      const environmentButton = window.getByRole("button", { name: environment, exact: true });
      await environmentButton.click();
      await expect(environmentButton).toHaveClass(/new-thread__environment--active/);
      await expect(refineButton(window)).toBeVisible();
      await expect(refineButton(window)).toBeDisabled();
      await composer.fill("   ");
      await expect(refineButton(window)).toBeDisabled();
      await composer.fill("");
    }

    await composer.fill(DRAFT);
    await expect(refineButton(window)).toBeEnabled();
    await refineButton(window).click();
    await expect(refineButton(window)).toBeDisabled();
    await expect(refineButton(window)).toHaveAttribute("aria-busy", "true");

    release();
    await expect(composer).toHaveValue(REFINED);
    await expect(refineButton(window)).toBeEnabled();
    await expect(refineButton(window)).not.toHaveAttribute("aria-busy", "true");
  } finally {
    release();
    await close();
  }
});

test("refine replaces the draft and undo brings the original back", async () => {
  test.setTimeout(90_000);
  const { window, server, close } = await launchRefineDesktop({
    credentials: true,
    reply: () => ({ text: refineAnswer() }),
  });

  try {
    const composer = composerOf(window);
    const sessionIds = async () =>
      (await getDesktopState(window)).workspaces
        .flatMap((workspace) => workspace.sessions.map((session) => session.id))
        .sort();
    const before = await sessionIds();
    await composer.fill(DRAFT);
    await refineButton(window).click();

    await expect(composer).toHaveValue(REFINED);
    expect(await sessionIds()).toEqual(before);
    await expect(undoButton(window)).toBeVisible();
    expect(server.requests).toHaveLength(1);
    expect(
      server.requests[0]?.messages.some(
        (message) => message.role === "user" && message.content.includes(DRAFT),
      ),
    ).toBe(true);
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    expect((await getDesktopState(window)).activeView).toBe("new-thread");

    await undoButton(window).click();
    await expect(composer).toHaveValue(DRAFT);
    await expect(undoButton(window)).toHaveCount(0);
    expect(await sessionIds()).toEqual(before);
    expect((await getDesktopState(window)).activeView).toBe("new-thread");
  } finally {
    await close();
  }
});

test("the user picks, types and dismisses answers on question cards", async () => {
  test.setTimeout(90_000);
  const questions = [
    { question: "Where should the button go?", options: ["Composer footer", "Toolbar"] },
    { question: "Which label?", options: ["Refine", "Improve"] },
    { question: "Any shortcut?", options: ["Yes", "No"] },
  ];
  const { window, server, close } = await launchRefineDesktop({
    credentials: true,
    reply: () => ({ text: refineAnswer(questions) }),
  });

  try {
    const composer = composerOf(window);
    const title = () => cards(window).locator(".question-card__title");
    await composer.fill(DRAFT);
    await refineButton(window).click();

    await expect(cards(window)).toHaveCount(1);
    await expect(title()).toHaveText("Where should the button go?");
    await cards(window).getByRole("button", { name: "Composer footer" }).click();

    await expect(cards(window)).toHaveCount(1);
    await expect(title()).toHaveText("Which label?");
    await cards(window).getByLabel("Your answer").fill("Refine prompt");
    await cards(window).getByRole("button", { name: "Use answer" }).click();

    await expect(cards(window)).toHaveCount(1);
    await expect(title()).toHaveText("Any shortcut?");
    await cards(window).getByRole("button", { name: "Dismiss" }).click();

    await expect(cards(window)).toHaveCount(0);
    const answered =
      `${REFINED}\n\nAnswers to open questions:\n` +
      "- Where should the button go? -> Composer footer\n" +
      "- Which label? -> Refine prompt";
    await expect(composer).toHaveValue(answered);
    expect(server.requests).toHaveLength(1);

    await refineButton(window).click();
    await expect.poll(() => server.requests.length).toBe(2);
    expect(
      server.requests[1]?.messages.some(
        (message) =>
          message.role === "user" && message.content.includes("Answers to open questions:"),
      ),
    ).toBe(true);
    await expect(composer).toHaveValue(REFINED);
    await expect(cards(window)).toHaveCount(1);
    await expect(title()).toHaveText("Where should the button go?");
    await undoButton(window).click();
    await expect(cards(window)).toHaveCount(0);
    await expect(composer).toHaveValue(answered);
  } finally {
    await close();
  }
});

test("a refine that cannot run keeps the draft and says why", async () => {
  test.setTimeout(90_000);
  const { window, server, writeAuth, close } = await launchRefineDesktop({
    credentials: false,
    reply: () => ({ status: 500, error: "stub failure" }),
  });

  try {
    const composer = composerOf(window);
    await composer.fill(DRAFT);
    await refineButton(window).click();

    await expect(window.getByTestId("composer-error-banner")).toContainText(
      "Refine needs an Anthropic, OpenAI, Google or GitHub Copilot sign-in.",
    );
    await expect(composer).toHaveValue(DRAFT);
    expect(server.requests).toHaveLength(0);
    await expect(undoButton(window)).toHaveCount(0);

    await writeAuth(true);
    await refineButton(window).click();
    await expect(window.getByTestId("composer-error-banner")).toContainText(
      "Refine failed. Your draft is unchanged.",
    );
    await expect(composer).toHaveValue(DRAFT);
    expect(server.requests).toHaveLength(1);
  } finally {
    await close();
  }
});

test("the draft reaches the model as typed", async () => {
  test.setTimeout(90_000);
  const { window, server, close } = await launchRefineDesktop({
    credentials: true,
    reply: () => ({ text: refineAnswer() }),
  });

  try {
    const composer = composerOf(window);
    await composer.fill("  add a refine button  ");
    await refineButton(window).click();
    await expect(composer).toHaveValue(REFINED);
    expect(server.requests).toHaveLength(1);
    expect(
      server.requests[0]?.messages.some(
        (message) =>
          message.role === "user" &&
          message.content.includes("<user_message>\n  add a refine button  \n</user_message>"),
      ),
    ).toBe(true);
  } finally {
    await close();
  }
});

test("a refine result from another project is dropped", async () => {
  test.setTimeout(90_000);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { window, projects, close } = await launchRefineDesktop({
    credentials: true,
    secondWorkspace: true,
    reply: async () => {
      await held;
      return {
        text: refineAnswer([
          { question: "Where should the button go?", options: ["Footer", "Toolbar"] },
        ]),
      };
    },
  });

  try {
    const picker = window.getByTestId("new-thread-project-picker");
    const choose = async (name: string) => {
      await picker.click();
      await window
        .getByRole("menu", { name: "Project" })
        .getByRole("menuitemradio", { name, exact: true })
        .click();
      await expect(picker).toHaveText(name);
    };
    const composer = composerOf(window);
    const first = await picker.innerText();
    const second = projects.find((name) => name !== first) ?? "";
    await composer.fill(DRAFT);
    await refineButton(window).click();
    await expect(refineButton(window)).toHaveAttribute("aria-busy", "true");

    await choose(second);
    await composer.fill("project b draft");
    release();
    await choose(first);
    await expect(refineButton(window)).toBeEnabled();
    await expect(refineButton(window)).not.toHaveAttribute("aria-busy", "true");

    await expect(composer).toHaveValue("project b draft");
    await expect(cards(window)).toHaveCount(0);
    await expect(undoButton(window)).toHaveCount(0);
  } finally {
    release();
    await close();
  }
});

test("a new refine run shows an empty typed answer", async () => {
  test.setTimeout(90_000);
  let calls = 0;
  const { window, close } = await launchRefineDesktop({
    credentials: true,
    reply: () => {
      calls += 1;
      return {
        text:
          calls === 1
            ? refineAnswer([
                {
                  question: "Where should the button go?",
                  options: ["Composer footer", "Toolbar"],
                },
              ])
            : JSON.stringify({
                prompt: "Goal: second.",
                questions: [{ question: "Any shortcut?", options: ["Yes", "No"] }],
              }),
      };
    },
  });

  try {
    const composer = composerOf(window);
    await composer.fill(DRAFT);
    await refineButton(window).click();
    await expect(cards(window).locator(".question-card__title")).toHaveText(
      "Where should the button go?",
    );
    await cards(window).getByLabel("Your answer").fill("The button label");

    await refineButton(window).click();
    await expect(composer).toHaveValue("Goal: second.");
    await expect(cards(window).locator(".question-card__title")).toHaveText("Any shortcut?");
    await expect(cards(window).getByLabel("Your answer")).toHaveValue("");
    await expect(cards(window).getByRole("button", { name: "Use answer" })).toBeDisabled();
  } finally {
    await close();
  }
});
