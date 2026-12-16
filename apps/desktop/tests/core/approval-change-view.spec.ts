import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  waitForTimelineLayout,
} from "../helpers/electron-app";
import { askWithRecord } from "../helpers/question-cards";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

async function selectedSessionRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function ask(
  harness: Harness,
  sessionRef: SessionRef,
  request: Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"],
): Promise<void> {
  await askWithRecord(harness, sessionRef, request);
}

async function launchWithThread() {
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("approval-change-view")],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await createNamedThread(window, "Asking thread");
  return { harness, window };
}

const diffBlock = (lines: string[]) => ["```diff", ...lines, "```"].join("\n");

const WHEN = "- **WHEN** Ann opens the app";
const VERIFIED = "- **Verified by:** `node --test greeting`";
const AND_NEW = "- **AND** the file `apps/desktop/src/greeting.ts` holds the text";

const itemChange = {
  note: "Moved from ADDED to MODIFIED.",
  before: "The system SHALL handle cases.",
  after: "The system SHALL handle all cases.",
};
const detailChange = {
  before: [WHEN, "- **THEN** it says hello", "- **AND** the log is empty", VERIFIED].join("\n"),
  after: [WHEN, "- **THEN** it says good morning", AND_NEW, VERIFIED].join("\n"),
};

function changesTab(detailChangeValue: { before: string; after: string }, detailDiff: string) {
  return {
    label: "Changes",
    markdown: "Changes markdown",
    outline: {
      detailNoun: { one: "scenario", other: "scenarios" },
      groups: [
        {
          title: "greeting",
          markdown: "",
          items: [
            {
              title: "Cases",
              badge: "Changed",
              badgeTone: "changed" as const,
              change: itemChange,
              markdown: `${itemChange.note}\n\n${diffBlock([
                "-The system SHALL handle cases.",
                "+The system SHALL handle all cases.",
              ])}`,
              details: [
                {
                  title: "Edited",
                  badge: "Changed",
                  badgeTone: "changed" as const,
                  change: detailChangeValue,
                  markdown: detailDiff,
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

test("a changed step and an added step show as rendered rows with marked words", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread();
  try {
    const detailDiff = diffBlock([
      ` ${WHEN}`,
      "-- **THEN** it says hello",
      "+- **THEN** it says good morning",
      "-- **AND** the log is empty",
      `+${AND_NEW}`,
      ` ${VERIFIED}`,
    ]);
    await ask(harness, await selectedSessionRef(window), {
      kind: "confirm",
      requestId: "approve-change",
      title: "Approve design change",
      message: "The fallback summary",
      tabs: [
        changesTab(detailChange, detailDiff),
        { label: "Proposal", markdown: "Proposal text" },
      ],
    });
    const card = window.getByTestId("question-record");
    const panel = card.getByRole("tabpanel");
    await panel.getByRole("button", { name: "Expand all" }).click();

    const item = panel.locator(".tab-outline__item");
    const detail = panel.locator(".tab-outline__detail");
    await expect(item.locator(".text-change__note").first()).toHaveText(itemChange.note);
    const itemRows = item.locator(".text-change").first().locator("[data-row]");
    await expect(itemRows).toHaveCount(1);
    await expect(itemRows.first()).toHaveAttribute("data-row", "changed");
    await expect(itemRows.first().locator("ins")).toHaveText("all");
    const itemNoteBefore = await item.evaluate((el) => {
      const note = el.querySelector(".text-change__note");
      const row = el.querySelector("[data-row]");
      return (
        !!note && !!row && !!(note.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    });
    expect(itemNoteBefore).toBe(true);

    const rows = detail.locator("[data-row]");
    await expect(rows).toHaveCount(5);
    expect(await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-row")))).toEqual([
      "same",
      "changed",
      "removed",
      "added",
      "same",
    ]);
    const then = rows.nth(1);
    await expect(then.locator("del")).toHaveText("hello");
    await expect(then.locator("ins")).toHaveText("good morning");
    await expect(then).toContainText("it says");
    expect(
      await then.evaluate((el) => {
        const marked = [...el.querySelectorAll("del, ins")]
          .map((m) => m.textContent ?? "")
          .join(" ");
        return marked.includes("it says");
      }),
    ).toBe(false);
    const removedText = (await rows.nth(2).innerText()).trim();
    const addedText = (await rows.nth(3).innerText()).trim();
    expect((await rows.nth(2).locator("del").innerText()).trim()).toBe(removedText);
    expect((await rows.nth(3).locator("ins").innerText()).trim()).toBe(addedText);
    for (const at of [0, 4]) await expect(rows.nth(at).locator("del, ins")).toHaveCount(0);

    const marks = await panel.evaluate((el) => {
      const style = (node: Element) => {
        const computed = getComputedStyle(node);
        return { line: computed.textDecorationLine, background: computed.backgroundColor };
      };
      return {
        del: [...el.querySelectorAll("del")].map(style),
        ins: [...el.querySelectorAll("ins")].map(style),
      };
    });
    expect(marks.del.length).toBeGreaterThan(0);
    expect(marks.ins.length).toBeGreaterThan(0);
    for (const m of marks.del) {
      expect(m.line).toContain("line-through");
      expect(m.background).not.toBe("rgba(0, 0, 0, 0)");
    }
    for (const m of marks.ins) {
      expect(m.line).toContain("underline");
      expect(m.background).not.toBe("rgba(0, 0, 0, 0)");
    }
    expect(marks.del[0]!.background).not.toBe(marks.ins[0]!.background);

    const bold = await detail.locator("strong").allInnerTexts();
    for (const word of ["WHEN", "THEN", "AND", "Verified by:"]) expect(bold).toContain(word);
    const code = await detail.locator("code").allInnerTexts();
    expect(code).toContain("apps/desktop/src/greeting.ts");
    expect(code).toContain("node --test greeting");
    const text = await panel.innerText();
    expect(text).not.toContain("**");
    expect(text).not.toContain("`");
    expect(text.split("\n").filter((line) => /^[+-]/.test(line))).toEqual([]);

    const toggle = card.getByRole("button", { name: "Source diff" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(item).toContainText("+The system SHALL handle all cases.");
    await expect(detail).toContainText(`+${AND_NEW}`);
    await expect(panel.locator("[data-row]")).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(detail.locator("[data-row]")).toHaveCount(5);

    await card.getByRole("tab", { name: "Proposal" }).click();
    await expect(card.getByRole("button", { name: "Source diff" })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a long identifier in a changed row wraps inside the card", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread();
  try {
    await harness.electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setSize(640, 800),
    );
    if (await window.locator(".sidebar").count())
      await window.getByTestId("sidebar-toggle").click();
    await expect(window.locator(".sidebar")).toHaveCount(0);
    const step =
      "- **AND** the approval card lists `apps/desktop/src/features/extensions/a-file-name-that-is-much-too-long-for-one-line-of-the-card.tsx` for approval";
    const key = "LongIdentifier".repeat(16);
    const keyStep = `- **AND** the key \`${key}\` is kept`;
    await ask(harness, await selectedSessionRef(window), {
      kind: "confirm",
      requestId: "approve-long",
      title: "Approve design change",
      message: "The fallback summary",
      tabs: [
        changesTab(
          { before: WHEN, after: [WHEN, step, keyStep].join("\n") },
          diffBlock([` ${WHEN}`, `+${step}`, `+${keyStep}`]),
        ),
      ],
    });
    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    await expect(panel).toBeVisible();
    await waitForTimelineLayout(window);
    await panel.getByRole("button", { name: "Expand all" }).click();
    const rows = panel.locator(".tab-outline__detail [data-row='added']");
    await expect(rows).toHaveCount(2);

    const measured = await rows.evaluateAll((els) => {
      const panelEl = els[0]!.closest("[role='tabpanel']") as HTMLElement;
      const words: number[] = [];
      const walker = document.createTreeWalker(els[0]!, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? "";
        for (let at = text.indexOf("approval"); at >= 0; at = text.indexOf("approval", at + 1)) {
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + "approval".length);
          words.push(range.getClientRects().length);
        }
      }
      return {
        codeLines: els.map((el) => el.querySelector("code")!.getClientRects().length),
        rowScroll: els.map((el) => [el.scrollWidth, el.clientWidth]),
        panelScroll: [panelEl.scrollWidth, panelEl.clientWidth],
        words,
      };
    });
    for (const lines of measured.codeLines) expect(lines).toBeGreaterThan(1);
    for (const [scroll, client] of measured.rowScroll) expect(scroll).toBeLessThanOrEqual(client!);
    expect(measured.panelScroll[0]).toBeLessThanOrEqual(measured.panelScroll[1]!);
    expect(measured.words).toEqual([1, 1]);
  } finally {
    await harness.close();
  }
});

test("a changed task item shows checkbox states, not raw markers", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread();
  try {
    await ask(harness, await selectedSessionRef(window), {
      kind: "confirm",
      requestId: "approve-task-item",
      title: "Approve design change",
      message: "The fallback summary",
      tabs: [
        changesTab(
          { before: "- [ ] Run tests", after: "- [x] Run tests" },
          diffBlock(["-- [ ] Run tests", "+- [x] Run tests"]),
        ),
      ],
    });
    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    await panel.getByRole("button", { name: "Expand all" }).click();
    const row = panel.locator(".tab-outline__detail [data-row='changed']");
    await expect(row).toHaveCount(1);
    expect((await row.innerText()).trim()).toBe("Run tests");
    const open = row.locator("del input[type='checkbox']");
    const done = row.locator("ins input[type='checkbox']");
    await expect(open).toHaveCount(1);
    await expect(open).not.toBeChecked();
    await expect(open).toBeDisabled();
    await expect(done).toHaveCount(1);
    await expect(done).toBeChecked();
    await expect(done).toBeDisabled();
  } finally {
    await harness.close();
  }
});
