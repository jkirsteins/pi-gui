import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { DesktopAppState } from "../../contracts/desktop-state";
import type { LagSummaryRecord } from "../../electron/diagnostics/lag-probe-format";
import {
  getDesktopState,
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openExtensionsViaPalette,
  openNewThread,
  openSkillsViaPalette,
  seedAgentDir,
  seedLongSessionFixture,
  triggerWindowActivation,
  type DesktopHarness,
} from "../helpers/electron-app";
import { readRecordings } from "../helpers/lag-probe-records";
import { appendMessagesToSessionFile, sessionFilePathFromCatalog } from "../helpers/session-file";

const ONE_SUMMARY_ENV = {
  PI_GUI_LAG_PROBE: "1",
  PI_APP_TEST_LAG_PROBE_INTERVAL_MS: "3600000",
} as const;

const NAMED_FOLDERS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
type FolderName = (typeof NAMED_FOLDERS)[number];
const EXTRA_FOLDERS = 33;

interface Folder {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly threadTitle: string;
}

interface LaunchedCatalog {
  readonly harness: DesktopHarness;
  readonly window: Page;
  readonly userDataDir: string;
  readonly folders: Readonly<Record<FolderName, Folder>>;
}

async function writeProjectSkill(workspacePath: string, name: string): Promise<void> {
  const dir = join(workspacePath, ".pi", "skills", name);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "SKILL.md"),
    `---\nname: ${name}\ndescription: Project skill ${name}.\n---\n\n# ${name}\n\nUse this skill when the user asks for ${name}.\n`,
    "utf8",
  );
}

async function launchFromSavedCatalog(
  envOverrides?: Readonly<Record<string, string | undefined>>,
): Promise<LaunchedCatalog> {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);

  const folders: { name: string; path: string; threadTitle: string }[] = [];
  const names = [
    ...NAMED_FOLDERS.map((name) => `lean-${name}`),
    ...Array.from({ length: EXTRA_FOLDERS }, (_, index) => `lean-extra-${index}`),
  ];
  for (const name of names) {
    const path = await makeWorkspace(name);
    const threadTitle = `Thread of ${name}`;
    await seedLongSessionFixture(agentDir, path, { title: threadTitle, pairs: 1 });
    folders.push({ name, path, threadTitle });
  }
  const byName = (name: FolderName) => folders[NAMED_FOLDERS.indexOf(name)]!;
  await writeProjectSkill(byName("D").path, "d-skill");
  await writeProjectSkill(byName("E").path, "e-skill");

  const first = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: folders.map((folder) => folder.path),
    testMode: "background",
  });
  let ids: Record<string, string> = {};
  try {
    const window = await first.firstWindow();
    await expect
      .poll(
        async () => {
          const state = await getDesktopState(window);
          ids = Object.fromEntries(state.workspaces.map((entry) => [entry.path, entry.id]));
          return state.workspaces.reduce((total, entry) => total + entry.sessions.length, 0);
        },
        { timeout: 60_000 },
      )
      .toBe(folders.length);
    const aId = ids[byName("A").path];
    if (!aId) throw new Error("Workspace A was not listed");
    await selectThread(window, aId, byName("A").threadTitle);
  } finally {
    await first.close();
  }

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [],
    testMode: "background",
    ...(envOverrides ? { envOverrides } : {}),
  });
  const window = await harness.firstWindow();
  const resolved = Object.fromEntries(
    NAMED_FOLDERS.map((name) => {
      const folder = byName(name);
      const id = ids[folder.path];
      if (!id) throw new Error(`Workspace ${folder.path} was not listed`);
      return [name, { ...folder, id }];
    }),
  ) as Record<FolderName, Folder>;
  return { harness, window, userDataDir, folders: resolved };
}

async function selectThread(window: Page, workspaceId: string, title: string): Promise<void> {
  const state = await getDesktopState(window);
  const session = state.workspaces
    .find((entry) => entry.id === workspaceId)
    ?.sessions.find((entry) => entry.title === title);
  if (!session) throw new Error(`Thread "${title}" is not listed`);
  await window.evaluate((target) => globalThis.window.piApp!.selectSession(target), {
    workspaceId,
    sessionId: session.id,
  });
  await expect(window.locator(".chat-header__title")).toHaveText(title);
}

async function pollState<T>(
  window: Page,
  read: (state: DesktopAppState) => T,
  timeout = 60_000,
): Promise<T> {
  let value: T | undefined;
  await expect
    .poll(
      async () => {
        value = read(await getDesktopState(window));
        return Boolean(value);
      },
      { timeout },
    )
    .toBe(true);
  return value as T;
}

test("launch with many saved workspaces touches only the selected one", async () => {
  test.setTimeout(240_000);
  const { harness, window, userDataDir, folders } = await launchFromSavedCatalog(ONE_SUMMARY_ENV);
  const { A, B, C } = folders;
  let closed = false;
  try {
    const launched = await pollState(window, (state) =>
      (state.runtimeByWorkspace[A.id]?.models.length ?? 0) > 0 ? state : undefined,
    );
    expect(Object.keys(launched.runtimeByWorkspace)).toEqual([A.id]);

    await window.evaluate((id) => globalThis.window.piApp!.selectWorkspace(id), B.id);
    const opened = await pollState(window, (state) =>
      state.selectedWorkspaceId === B.id ? state : undefined,
    );
    expect(Object.keys(opened.runtimeByWorkspace).sort()).toEqual([A.id, B.id].sort());

    const known = await getDesktopState(window);
    const cPath = known.workspaces.find((entry) => entry.id === C.id)?.path;
    expect(cPath).toBeTruthy();
    await window.evaluate((path) => globalThis.window.piApp!.addWorkspacePath(path), cPath!);
    await pollState(window, (state) => (state.selectedWorkspaceId === C.id ? state : undefined));
    await selectThread(window, C.id, C.threadTitle);
    const cState = await getDesktopState(window);
    const sessionFile = await sessionFilePathFromCatalog(userDataDir, {
      workspaceId: C.id,
      sessionId: cState.selectedSessionId,
    });
    await appendMessagesToSessionFile(sessionFile, [{ role: "user", text: "Focus check" }]);
    await triggerWindowActivation(harness);
    await expect(window.getByTestId("transcript")).toContainText("Focus check", {
      timeout: 30_000,
    });

    closed = true;
    await harness.close();
    const summaries = (await readRecordings(userDataDir)).filter(
      (record): record is LagSummaryRecord =>
        record.type === "summary" && record.process === "main",
    );
    expect(summaries.length).toBeGreaterThan(0);
    const calls = (section: string) =>
      summaries.reduce((total, record) => total + (record.sections[section]?.calls ?? 0), 0);
    expect(calls("driver:syncWorkspace")).toBe(0);
    expect(calls("driver:reconcileWorkspace")).toBe(0);
  } finally {
    if (!closed) await harness.close();
  }
});

async function expectNotLoaded(window: Page, workspaceId: string): Promise<void> {
  expect((await getDesktopState(window)).runtimeByWorkspace[workspaceId]).toBeUndefined();
}

async function expectLoadedWithModels(window: Page, workspaceId: string): Promise<void> {
  await pollState(window, (state) =>
    (state.runtimeByWorkspace[workspaceId]?.models.length ?? 0) > 0 ? state : undefined,
  );
}

function surfaceWorkspacePicker(window: Page, surface: "skills" | "extensions" | "settings") {
  return window.getByTestId(`${surface}-surface`).getByLabel("Workspace", { exact: true });
}

test("selecting a thread in another workspace loads its runtime", async () => {
  test.setTimeout(240_000);
  const { harness, window, folders } = await launchFromSavedCatalog();
  const { D } = folders;
  try {
    await expectNotLoaded(window, D.id);
    await selectThread(window, D.id, D.threadTitle);
    const state = await pollState(window, (next) => {
      const runtime = next.runtimeByWorkspace[D.id];
      return runtime &&
        runtime.models.length > 0 &&
        runtime.skills.some((skill) => skill.name === "d-skill")
        ? next
        : undefined;
    });
    expect(state.runtimeByWorkspace[D.id]).toBeDefined();
    await expect(window.getByTestId("composer")).not.toContainText("Starting pi...");
  } finally {
    await harness.close();
  }
});

test("the settings, skills, extensions and new thread screens load the project they show", async () => {
  test.setTimeout(240_000);
  const { harness, window, folders } = await launchFromSavedCatalog();
  const { E, F, G, H } = folders;
  try {
    await expectNotLoaded(window, E.id);
    await openSkillsViaPalette(window);
    await surfaceWorkspacePicker(window, "skills").selectOption({ label: E.name });
    await expect(window.getByTestId("skills-list")).toContainText(/e[-\s]skill/i);
    await expectLoadedWithModels(window, E.id);

    await expectNotLoaded(window, H.id);
    await openExtensionsViaPalette(window);
    await surfaceWorkspacePicker(window, "extensions").selectOption({ label: H.name });
    await expectLoadedWithModels(window, H.id);

    await window.keyboard.press(desktopShortcut(","));
    await expect(window.getByTestId("settings-surface")).toBeVisible();
    await window.getByRole("button", { name: "General", exact: true }).click();
    await window.getByRole("button", { name: "Per repo" }).click();
    await window.getByRole("button", { name: "Models", exact: true }).click();
    await expect(window.locator(".view-header__title")).toContainText("Models");
    await expectNotLoaded(window, G.id);
    await surfaceWorkspacePicker(window, "settings").selectOption({ label: G.name });
    await expectLoadedWithModels(window, G.id);
    await window.getByRole("button", { name: "Back to app", exact: true }).click();

    await openNewThread(window);
    await expectNotLoaded(window, F.id);
    await window.getByTestId("new-thread-project-picker").click();
    await window
      .getByRole("menu", { name: "Project" })
      .getByRole("menuitemradio", { name: basename(F.path) })
      .click();
    await expectLoadedWithModels(window, F.id);
    await expect(window.getByTestId("new-thread-composer")).not.toContainText("Starting pi...");
  } finally {
    await harness.close();
  }
});
