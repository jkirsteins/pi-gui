import { access, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createNamedThread,
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  createStubPup,
  pathWithoutPup,
  type StubPup,
  type StubPupSkill,
} from "../helpers/stub-pup";

interface Fixture {
  readonly agentDir: string;
  readonly pup: StubPup;
  /** Starts the app with the stub pup on PATH, or with no pup at all. */
  readonly launch: (options?: { readonly withoutPup?: boolean }) => Promise<DesktopHarness>;
}

async function setUp(skills: Readonly<Record<string, StubPupSkill>>): Promise<Fixture> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("bundled-skills-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const pup = await createStubPup(skills);
  return {
    agentDir,
    pup,
    launch: async (options = {}) =>
      launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: [workspacePath],
        scrubProviderEnv: true,
        testMode: "background",
        envOverrides: options.withoutPup ? { ...pup.env, PATH: await pathWithoutPup() } : pup.env,
      }),
  };
}

async function openSkillsSettings(window: Page): Promise<Locator> {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "Skills and extensions", exact: true }).click();
  const surface = window.getByTestId("skills-surface");
  await expect(surface).toBeVisible();
  return surface;
}

/** The skills list rows of a skill; pi-gui titles `dd-logs` as "Dd Logs". */
function skillRows(window: Page, title: string): Locator {
  return window
    .getByTestId("skills-list")
    .locator(".resource-row__main")
    .filter({ has: window.locator(".resource-row__title", { hasText: new RegExp(`^${title}$`) }) });
}

function pupBadge(window: Page): Locator {
  return window.getByTestId("pup-attention-badge");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

test("skills installed by pup show up in settings", async () => {
  test.setTimeout(210_000);
  const fixture = await setUp({
    "dd-logs": { description: "Log management with pup." },
    "dd-pup": { description: "Datadog CLI (pup)." },
  });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openSkillsSettings(window);
    await expect(skillRows(window, "Dd Logs")).toHaveCount(1);
    await expect(skillRows(window, "Dd Logs")).toContainText("Log management with pup.");
    await expect(skillRows(window, "Dd Pup")).toHaveCount(1);
    await expect(skillRows(window, "Dd Pup")).toContainText("Datadog CLI (pup).");
    expect(await exists(join(fixture.agentDir, "skills"))).toBe(false);

    // Threads load them too: the composer offers their slash commands.
    await window.getByRole("button", { name: "Back to app" }).click();
    await createNamedThread(window, "Datadog skills thread");
    await window.getByTestId("composer").fill("/skill:dd");
    await expect(window.getByTestId("slash-menu")).toContainText("Dd Logs");
    await expect(window.getByTestId("slash-menu")).toContainText("Dd Pup");
  } finally {
    await harness.close();
  }
});

test("the datadog skills follow the installed pup after a restart", async () => {
  test.setTimeout(360_000);
  const fixture = await setUp({ "dd-logs": { description: "Logs v1" } });
  const first = await fixture.launch();
  try {
    const window = await first.firstWindow();
    await openSkillsSettings(window);
    await expect(skillRows(window, "Dd Logs")).toContainText("Logs v1");
  } finally {
    await first.close();
  }

  await fixture.pup.setSkills({ "dd-logs": { description: "Logs v2" } });
  const second = await fixture.launch();
  try {
    const window = await second.firstWindow();
    await openSkillsSettings(window);
    await expect(skillRows(window, "Dd Logs")).toHaveCount(1);
    await expect(skillRows(window, "Dd Logs")).toContainText("Logs v2");
  } finally {
    await second.close();
  }
});

test("without pup the sidebar warns and settings says how to install it", async () => {
  test.setTimeout(360_000);
  const fixture = await setUp({ "dd-logs": { description: "Log management with pup." } });
  const first = await fixture.launch();
  try {
    const window = await first.firstWindow();
    await openSkillsSettings(window);
    await expect(skillRows(window, "Dd Logs")).toHaveCount(1);
    // The next start opens where this one left off, so it shows the sidebar.
    await window.getByRole("button", { name: "Back to app" }).click();
    await expect(window.locator("aside.sidebar")).toBeVisible();
  } finally {
    await first.close();
  }

  const second = await fixture.launch({ withoutPup: true });
  try {
    const window = await second.firstWindow();
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await expect(pupBadge(window)).toHaveText("Datadog skills need pup");
    await pupBadge(window).click();
    const surface = window.getByTestId("skills-surface");
    await expect(surface).toBeVisible();
    const notice = window.getByTestId("pup-skills-notice");
    await expect(notice).toContainText("brew tap datadog-labs/pack");
    await expect(notice).toContainText("brew install pup");
    await expect(surface.locator(".resource-row__title", { hasText: /^Dd Logs$/ })).toHaveCount(0);
  } finally {
    await second.close();
  }
});

test("a failing pup install shows its error in the notice", async () => {
  test.setTimeout(210_000);
  const fixture = await setUp({ "dd-logs": { description: "Log management with pup." } });
  await fixture.pup.setFailure("pup exploded");
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(pupBadge(window)).toHaveText("Datadog skills need pup");
    await openSkillsSettings(window);
    const notice = window.getByTestId("pup-skills-notice");
    await expect(notice).toContainText("pup exploded");
    await expect(notice).toContainText("brew install pup");
  } finally {
    await harness.close();
  }
});

test("no pup warning when pup installs the skills", async () => {
  test.setTimeout(210_000);
  const fixture = await setUp({ "dd-logs": { description: "Log management with pup." } });
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await expect(window.locator("aside.sidebar")).toBeVisible();
    await openSkillsSettings(window);
    await expect(skillRows(window, "Dd Logs")).toHaveCount(1);
    await expect(window.getByTestId("pup-skills-notice")).toHaveCount(0);
    await window.getByRole("button", { name: "Back to app" }).click();
    await expect(window.locator("aside.sidebar")).toBeVisible();
    // The sidebar mounted again on the way back; its pup state must be the loaded one.
    await expect(window.locator("aside.sidebar")).toHaveAttribute("data-pup-state", "ok");
    await expect(pupBadge(window)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a user's skill with a pup skill's name replaces it", async () => {
  test.setTimeout(210_000);
  const fixture = await setUp({ "dd-logs": { description: "Pup's logs skill" } });
  await mkdir(join(fixture.agentDir, "skills", "dd-logs"), { recursive: true });
  await writeFile(
    join(fixture.agentDir, "skills", "dd-logs", "SKILL.md"),
    "---\nname: dd-logs\ndescription: My own logs skill\n---\n\n# dd-logs\n",
  );
  const harness = await fixture.launch();
  try {
    const window = await harness.firstWindow();
    await openSkillsSettings(window);
    await expect(skillRows(window, "Dd Logs")).toHaveCount(1);
    await expect(skillRows(window, "Dd Logs")).toContainText("My own logs skill");
    await expect(window.getByTestId("skills-list")).not.toContainText("Pup's logs skill");
  } finally {
    await harness.close();
  }
});
