import { basename } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import {
  getOpenDialogInvocationCount,
  stubNextOpenDialog,
  stubNextOpenDialogResult,
} from "../helpers/native-input";

function pickerButton(window: Page) {
  return window.getByTestId("new-thread-project-picker");
}

function pickerMenu(window: Page) {
  return window.getByRole("menu", { name: "Project" });
}

async function launchWithProjects(names: readonly string[]) {
  const userDataDir = await makeUserDataDir();
  const paths: string[] = [];
  for (const name of names) {
    paths.push(await makeWorkspace(name));
  }
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: paths,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  for (const path of paths) {
    await waitForWorkspaceByPath(window, path);
  }
  return { harness, window, paths };
}

async function openNewThreadIn(window: Page, projectPath: string) {
  await window.getByRole("button", { name: `New thread in ${basename(projectPath)}` }).click();
  await expect(window.getByTestId("new-thread-composer")).toBeVisible();
  await expect(pickerButton(window)).toHaveText(basename(projectPath));
}

async function moveFocusTo(window: Page, label: string) {
  for (let step = 0; step < 4; step += 1) {
    if ((await window.locator(":focus").textContent())?.trim() === label) return;
    await window.keyboard.press("ArrowDown");
  }
  await expect(window.locator(":focus")).toHaveText(label);
}

async function openPickerWithKeyboard(window: Page) {
  await pickerButton(window).focus();
  await window.keyboard.press("ArrowDown");
  await expect(pickerMenu(window)).toBeVisible();
}

async function expectProjectCount(window: Page, count: number) {
  await expect.poll(async () => (await getDesktopState(window)).workspaces.length).toBe(count);
}

test("lists every project and marks the selected one", async () => {
  test.setTimeout(60_000);
  const { harness, window, paths } = await launchWithProjects([
    "picker-list-a",
    "picker-list-b",
  ]);

  try {
    await openNewThreadIn(window, paths[0]!);
    await expect(pickerButton(window)).toHaveAccessibleName(`Project: ${basename(paths[0]!)}`);

    await pickerButton(window).click();
    const menu = pickerMenu(window);
    await expect(menu).toBeVisible();
    const items = menu.getByRole("menuitemradio");
    await expect(items).toHaveCount(2);
    expect([...(await items.allTextContents())].sort()).toEqual(
      paths.map((path) => basename(path)).sort(),
    );
    await expect(menu.getByRole("menuitemradio", { checked: true })).toHaveCount(1);
    await expect(
      menu.getByRole("menuitemradio", { name: basename(paths[0]!), checked: true }),
    ).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Add folder..." })).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("choosing a project starts the new thread in it", async () => {
  test.setTimeout(90_000);
  const { harness, window, paths } = await launchWithProjects([
    "picker-choose-a",
    "picker-choose-b",
  ]);

  try {
    await openNewThreadIn(window, paths[0]!);
    await pickerButton(window).click();
    await pickerMenu(window).getByRole("menuitemradio", { name: basename(paths[1]!) }).click();

    await expect(pickerMenu(window)).toHaveCount(0);
    await expect(pickerButton(window)).toHaveText(basename(paths[1]!));

    await startThreadFromSurface(window, { prompt: "Start in the second project" });
    const second = await waitForWorkspaceByPath(window, paths[1]!);
    await expect
      .poll(async () => (await getDesktopState(window)).selectedWorkspaceId)
      .toBe(second.id);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.selectedSessionId !== "";
      })
      .toBe(true);
  } finally {
    await harness.close();
  }
});

test("add folder adds the chosen folder as a project and selects it", async () => {
  test.setTimeout(60_000);
  const { harness, window, paths } = await launchWithProjects(["picker-add-existing"]);
  const addedPath = await makeWorkspace("picker-add-new");

  try {
    await openNewThreadIn(window, paths[0]!);
    await expect(pickerButton(window)).toHaveText(basename(paths[0]!));

    await stubNextOpenDialog(harness, [addedPath]);
    await pickerButton(window).click();
    await pickerMenu(window).getByRole("menuitem", { name: "Add folder..." }).click();

    const added = await waitForWorkspaceByPath(window, addedPath);
    await expect(pickerButton(window)).toHaveText(basename(addedPath));
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    await expect(window.getByTestId("workspace-list")).toContainText(basename(addedPath));
    expect(added.name).toBe(basename(addedPath));
    expect(await getOpenDialogInvocationCount(harness)).toBe(1);
  } finally {
    await harness.close();
  }
});

test("cancelling the folder dialog leaves the selection and projects unchanged", async () => {
  test.setTimeout(60_000);
  const { harness, window, paths } = await launchWithProjects(["picker-cancel-a"]);

  try {
    await openNewThreadIn(window, paths[0]!);
    await expectProjectCount(window, 1);

    await stubNextOpenDialogResult(harness, { canceled: true, filePaths: [] });
    await pickerButton(window).click();
    await pickerMenu(window).getByRole("menuitem", { name: "Add folder..." }).click();

    await expect.poll(() => getOpenDialogInvocationCount(harness)).toBe(1);
    await expectProjectCount(window, 1);
    await expect(pickerButton(window)).toHaveText(basename(paths[0]!));
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("adding a folder that is already a project selects it without a duplicate", async () => {
  test.setTimeout(60_000);
  const { harness, window, paths } = await launchWithProjects([
    "picker-dup-a",
    "picker-dup-b",
  ]);

  try {
    await openNewThreadIn(window, paths[0]!);
    await expect(pickerButton(window)).toHaveText(basename(paths[0]!));

    await stubNextOpenDialog(harness, [paths[1]!]);
    await pickerButton(window).click();
    await pickerMenu(window).getByRole("menuitem", { name: "Add folder..." }).click();

    await expect(pickerButton(window)).toHaveText(basename(paths[1]!));
    expect(await getOpenDialogInvocationCount(harness)).toBe(1);
    await expectProjectCount(window, 2);
  } finally {
    await harness.close();
  }
});

test("arrow keys move through entries without opening the folder dialog", async () => {
  test.setTimeout(60_000);
  const { harness, window, paths } = await launchWithProjects([
    "picker-keys-a",
    "picker-keys-b",
  ]);

  try {
    await openNewThreadIn(window, paths[0]!);
    await stubNextOpenDialog(harness, [await makeWorkspace("picker-keys-unused")]);
    await openPickerWithKeyboard(window);

    const menu = pickerMenu(window);
    const labels = [
      ...(await menu.getByRole("menuitemradio").allTextContents()),
      "Add folder...",
    ].map((label) => label.trim());
    expect(labels).toHaveLength(3);
    const start = labels.indexOf(basename(paths[0]!));

    await expect(window.locator(":focus")).toHaveText(labels[start]!);
    for (let step = 1; step <= labels.length; step += 1) {
      await window.keyboard.press("ArrowDown");
      await expect(window.locator(":focus")).toHaveText(labels[(start + step) % labels.length]!);
    }
    await window.keyboard.press("ArrowUp");
    await expect(window.locator(":focus")).toHaveText(
      labels[(start - 1 + labels.length) % labels.length]!,
    );

    expect(await getOpenDialogInvocationCount(harness)).toBe(0);
    await expectProjectCount(window, 2);
    await window.keyboard.press("Escape");
    await expect(pickerButton(window)).toHaveText(basename(paths[0]!));
  } finally {
    await harness.close();
  }
});

test("Escape closes the menu without changing the selection", async () => {
  test.setTimeout(60_000);
  const { harness, window, paths } = await launchWithProjects([
    "picker-escape-a",
    "picker-escape-b",
  ]);

  try {
    await openNewThreadIn(window, paths[0]!);
    await openPickerWithKeyboard(window);

    await moveFocusTo(window, basename(paths[1]!));
    await expect(window.locator(":focus")).toHaveAttribute("aria-checked", "false");

    await window.keyboard.press("Escape");
    await expect(pickerMenu(window)).toHaveCount(0);
    await expect(pickerButton(window)).toBeFocused();
    await expect(pickerButton(window)).toHaveText(basename(paths[0]!));
  } finally {
    await harness.close();
  }
});

test("Enter on add folder opens the folder dialog and adds the folder", async () => {
  test.setTimeout(60_000);
  const { harness, window, paths } = await launchWithProjects([
    "picker-enter-a",
    "picker-enter-b",
  ]);
  const addedPath = await makeWorkspace("picker-enter-new");

  try {
    await openNewThreadIn(window, paths[0]!);
    await stubNextOpenDialog(harness, [addedPath]);
    await openPickerWithKeyboard(window);
    await moveFocusTo(window, "Add folder...");
    expect(await getOpenDialogInvocationCount(harness)).toBe(0);

    await window.keyboard.press("Enter");

    await waitForWorkspaceByPath(window, addedPath);
    await expect(pickerButton(window)).toHaveText(basename(addedPath));
    expect(await getOpenDialogInvocationCount(harness)).toBe(1);
  } finally {
    await harness.close();
  }
});

test("the no-projects screen adds a folder and shows the composer", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const addedPath = await makeWorkspace("picker-empty-new");
  const harness = await launchDesktop(userDataDir, { testMode: "background" });

  try {
    const window = await harness.firstWindow();
    await expect(window.getByTestId("empty-state")).toBeVisible();
    await window.evaluate(async () => {
      const app = globalThis.window.piApp;
      if (!app) throw new Error("piApp IPC bridge is unavailable");
      await app.setActiveView("new-thread");
    });

    const addButton = window.getByRole("button", { name: "Add folder..." });
    await expect(addButton).toBeVisible();
    await expect(window.getByTestId("new-thread-composer")).toHaveCount(0);

    await stubNextOpenDialog(harness, [addedPath]);
    await addButton.click();

    await waitForWorkspaceByPath(window, addedPath);
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    await expect(pickerButton(window)).toHaveText(basename(addedPath));
    await expectProjectCount(window, 1);
  } finally {
    await harness.close();
  }
});
