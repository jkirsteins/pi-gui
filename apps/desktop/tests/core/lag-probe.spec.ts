import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type {
  LagBlockRecord,
  LagInteractionRecord,
  LagFrameRecord,
  LagRecord,
  LagSummaryRecord,
} from "../../electron/diagnostics/lag-probe-format";
import {
  makeGitWorkspace,
  seedLongSessionFixture,
  selectSession,
  startThreadFromSurface,
  type DesktopHarness,
} from "../helpers/electron-app";
import { readRecordings } from "../helpers/lag-probe-records";
import { startStopWorkRig, type StopWorkRig } from "../helpers/stop-work-rig";

const PROBE_ENV = { PI_GUI_LAG_PROBE: "1", PI_APP_TEST_LAG_PROBE_INTERVAL_MS: "500" } as const;
const SEEDED_TITLE = "Alpha thread";
const SECOND_SEEDED_TITLE = "Beta thread";

interface Scene {
  readonly rig: StopWorkRig;
  readonly window: Page;
  readonly harness: DesktopHarness;
  readonly userDataDir: string;
  records(): Promise<LagRecord[]>;
}

async function withScene(
  env: Readonly<Record<string, string | undefined>>,
  body: (scene: Scene) => Promise<void>,
  options: { readonly pairs?: number } = {},
): Promise<void> {
  const workspacePath = await makeGitWorkspace("lag-probe");
  const rig = await startStopWorkRig({
    workspacePath,
    reply: () => ({ text: "Scripted answer." }),
    envOverrides: env,
    seed: async (agentDir) => {
      for (const title of [SEEDED_TITLE, SECOND_SEEDED_TITLE]) {
        await seedLongSessionFixture(agentDir, workspacePath, { title, pairs: options.pairs ?? 3 });
      }
    },
  });
  let closed = false;
  try {
    await body({
      rig,
      window: rig.window,
      harness: rig.harness,
      userDataDir: rig.userDataDir,
      records: () => readRecordings(rig.userDataDir),
    });
    closed = true;
    await rig.close();
  } finally {
    if (!closed) await rig.close().catch(() => undefined);
  }
}

const withProbe = (body: (scene: Scene) => Promise<void>, options?: { pairs?: number }) =>
  withScene(PROBE_ENV, body, options);

const ofType = <T extends LagRecord["type"]>(records: readonly LagRecord[], type: T) =>
  records.filter((record): record is Extract<LagRecord, { type: T }> => record.type === type);

const summariesOf = (records: readonly LagRecord[], process: "main" | "renderer") =>
  ofType(records, "summary").filter((summary: LagSummaryRecord) => summary.process === process);

/**
 * With the summary interval this long, no periodic summary is written during a test, so the
 * summary the app writes when it quits is the one next summary and covers the whole scenario.
 */
const ONE_SUMMARY_ENV = {
  PI_GUI_LAG_PROBE: "1",
  PI_APP_TEST_LAG_PROBE_INTERVAL_MS: "3600000",
} as const;

/** Runs the scenario, quits the app, and returns the one summary each process wrote at quit. */
async function summariesAfterQuit(
  body: (scene: Scene) => Promise<void>,
  options?: { pairs?: number },
): Promise<{ main: LagSummaryRecord; renderer: LagSummaryRecord }> {
  let userDataDir = "";
  await withScene(
    ONE_SUMMARY_ENV,
    async (scene) => {
      userDataDir = scene.userDataDir;
      await body(scene);
    },
    options,
  );
  const records = await readRecordings(userDataDir);
  const main = summariesOf(records, "main");
  const renderer = summariesOf(records, "renderer");
  expect(main, "one main summary").toHaveLength(1);
  // A window's page that unloads before the app is used also writes one; the last is the quit one.
  expect(renderer.length, "a renderer summary").toBeGreaterThan(0);
  return { main: main[0] as LagSummaryRecord, renderer: renderer.at(-1) as LagSummaryRecord };
}

/** Fails unless this one summary holds every wanted section with at least one call. */
function expectSections(summary: LagSummaryRecord, wanted: readonly string[]): void {
  const missing = wanted.filter((name) => (summary.sections[name]?.calls ?? 0) < 1);
  expect(missing, "sections missing from the summary").toEqual([]);
}

async function selectSeeded(window: Page): Promise<void> {
  await selectSession(window, SEEDED_TITLE);
  await expect(window.getByTestId("composer")).toBeVisible();
}

test.describe("lag probe in the app", () => {
  test("invoke reply encoding is timed by channel", async () => {
    test.setTimeout(120_000);
    const TAG = "ipc.encode:app:ping";
    const expectedLast = (n: number) => ({
      id: `id-${n - 1}`,
      title: `thread title number ${n - 1}`,
      tags: ["a", "b", "c"],
      nested: { at: (n - 1) * 1.5, ok: (n - 1) % 2 === 0, text: "x".repeat(40) },
    });
    await withProbe(async ({ window, harness, records }) => {
      const useItems = async (n: number) => {
        await harness.electronApp.evaluate(({ ipcMain }, count) => {
          const workspaces = [];
          for (let i = 0; i < count; i++)
            workspaces.push({
              id: `id-${i}`,
              title: `thread title number ${i}`,
              tags: ["a", "b", "c"],
              nested: { at: i * 1.5, ok: i % 2 === 0, text: "x".repeat(40) },
            });
          (globalThis as Record<string, unknown>).__lagProbeTestPayload = { workspaces };
          ipcMain.removeHandler("app:ping");
          ipcMain.handle(
            "app:ping",
            () => (globalThis as Record<string, unknown>).__lagProbeTestPayload,
          );
        }, n);
      };
      const pingCount = () =>
        window.evaluate(async () => {
          const r = (await (
            globalThis.window.piApp as unknown as { ping(): Promise<unknown> }
          ).ping()) as {
            workspaces: unknown[];
          };
          return { count: r.workspaces.length, last: r.workspaces.at(-1) };
        });
      const encodeTotalAfter = async (before: number) => {
        let total = 0;
        await expect
          .poll(async () => {
            const found = summariesOf(await records(), "main")
              .slice(before)
              .find((summary) => summary.sections[TAG]);
            total = found?.sections[TAG]?.total ?? 0;
            return found !== undefined;
          })
          .toBe(true);
        return total;
      };
      const results: number[] = [];
      for (const n of [50_000, 400_000]) {
        await useItems(n);
        const before = summariesOf(await records(), "main").length;
        const reply = await pingCount();
        expect(reply.count).toBe(n);
        expect(reply.last).toEqual(expectedLast(n));
        results.push(await encodeTotalAfter(before));
      }
      const [small, large] = results as [number, number];
      expect(small).toBeGreaterThan(0);
      expect(large).toBeGreaterThanOrEqual(3 * small);

      await harness.electronApp.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler("app:ping");
        ipcMain.handle("app:ping", () => {
          throw new Error("lag probe test error");
        });
      });
      const beforeError = summariesOf(await records(), "main").length;
      const message = await window.evaluate(async () => {
        try {
          await (globalThis.window.piApp as unknown as { ping(): Promise<unknown> }).ping();
          return "resolved";
        } catch (error) {
          return error instanceof Error ? error.message : String(error);
        }
      });
      expect(message).toContain("lag probe test error");
      await expect
        .poll(async () =>
          summariesOf(await records(), "main")
            .slice(beforeError)
            .some((summary) => (summary.sections[TAG]?.calls ?? 0) >= 1),
        )
        .toBe(true);
      await harness.electronApp.evaluate(() => {
        (globalThis as Record<string, unknown>).__lagProbeTestPayload = undefined;
      });

      await expect
        .poll(async () =>
          ofType(await records(), "block").some(
            (block: LagBlockRecord) =>
              block.process === "main" &&
              block.sections.some(
                ([tag, self]) => tag === TAG && self >= 100 && self >= block.delay / 2,
              ),
          ),
        )
        .toBe(true);
      const copies = summariesOf(await records(), "main").reduce(
        (sum, summary) => sum + (summary.sections["state.copy"]?.calls ?? 0),
        0,
      );
      expect(copies).toBeGreaterThanOrEqual(1);
    });
  });

  test("the reply path is left alone when the probe is off", async () => {
    await withScene({ PI_GUI_LAG_PROBE: undefined }, async ({ window, harness }) => {
      await harness.electronApp.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler("app:ping");
        ipcMain.handle("app:ping", (event) =>
          String(
            (event as unknown as { _replyChannel: { sendReply: unknown } })._replyChannel.sendReply,
          ),
        );
      });
      const reply = await window.evaluate(() =>
        (globalThis.window.piApp as unknown as { ping(): Promise<unknown> }).ping(),
      );
      expect(reply).toBe("function sendReply() { [native code] }");
    });
  });
  test("the app records nothing when the probe is off", async () => {
    for (const value of [undefined, "0"]) {
      let userDataDir = "";
      await withScene({ PI_GUI_LAG_PROBE: value }, async (scene) => {
        userDataDir = scene.userDataDir;
        await startThreadFromSurface(scene.window, { prompt: "Probe off" });
        await selectSeeded(scene.window);
        expect(
          await scene.window.evaluate(() => globalThis.window.piApp?.lagProbe),
        ).toBeUndefined();
      });
      expect(userDataDir).not.toBe("");
      expect(existsSync(join(userDataDir, "lag-probe"))).toBe(false);
    }
  });

  test("startup milestones are recorded from process start", async () => {
    await withProbe(async ({ window, userDataDir, harness }) => {
      const creationTime = await harness.electronApp.evaluate(() => process.getCreationTime());
      await selectSeeded(window);
      const names = [
        "app-ready",
        "store-ready",
        "window-created",
        "window-shown",
        "first-paint",
        "first-state",
        "first-transcript",
      ] as const;
      const milestones = async () => ofType(await readRecordings(userDataDir), "milestone");
      await expect
        .poll(async () => new Set((await milestones()).map((record) => record.name)).size, {
          timeout: 30_000,
        })
        .toBe(names.length);
      const windowIds = await harness.electronApp.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((window) => window.webContents.id),
      );
      expect(windowIds).toHaveLength(1);
      const records = await readRecordings(userDataDir);
      const start = ofType(records, "start")[0];
      if (!start) throw new Error("no start record");
      expect(start.processStartAt).toBe(creationTime);
      expect(start.processStartAt as number).toBeLessThan(start.at);
      const all = await milestones();
      expect(all).toHaveLength(names.length);
      const byName = new Map(all.map((record) => [record.name, record]));
      for (const name of names) {
        const record = byName.get(name);
        if (!record) throw new Error(`no ${name} milestone`);
        expect(record.sinceProcessStart, name).toBeGreaterThanOrEqual(0);
        expect(
          Math.abs((record.sinceProcessStart ?? NaN) - (record.at - (start.processStartAt ?? 0))),
          name,
        ).toBeLessThanOrEqual(0.01);
      }
      const at = (name: (typeof names)[number]) => byName.get(name)?.at ?? NaN;
      expect(at("app-ready")).toBeLessThanOrEqual(at("store-ready"));
      expect(at("store-ready")).toBeLessThanOrEqual(at("window-created"));
      expect(at("window-created")).toBeLessThanOrEqual(at("window-shown"));
      for (const name of ["first-paint", "first-state", "first-transcript"] as const) {
        expect(byName.get(name)?.windowId, name).toBe(windowIds[0]);
      }
    });
  });

  test("a block during startup is attributed to its startup section", async () => {
    let userDataDir = "";
    await withScene({ ...ONE_SUMMARY_ENV, PI_APP_TEST_STARTUP_BLOCK_MS: "300" }, async (scene) => {
      userDataDir = scene.userDataDir;
      await scene.window.getByTestId("sidebar-toggle").waitFor();
    });
    const records = await readRecordings(userDataDir);
    const mainBlocks = ofType(records, "block").filter((block) => block.process === "main");
    const startupSelf = mainBlocks.flatMap((block) =>
      block.sections.filter(([tag]) => tag === "startup.store").map(([, self]) => self),
    );
    expect(
      Math.max(0, ...startupSelf),
      "startup.store self time in a main block",
    ).toBeGreaterThanOrEqual(300);
    const summaries = summariesOf(records, "main");
    expect(summaries, "one main summary").toHaveLength(1);
    expectSections(summaries[0] as LagSummaryRecord, [
      "startup.services",
      "startup.store",
      "startup.owners",
      "startup.ipc",
      "startup.window",
    ]);
  });

  test("the probe turned on writes a start record", async () => {
    await withProbe(async ({ window, userDataDir, harness }) => {
      const pid = await harness.electronApp.evaluate(() => process.pid);
      await expect
        .poll(async () => (await readdir(join(userDataDir, "lag-probe")).catch(() => [])).length)
        .toBe(1);
      const [name] = await readdir(join(userDataDir, "lag-probe"));
      expect(name).toMatch(
        new RegExp(`^\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}-${pid}\\.jsonl$`),
      );
      await expect.poll(async () => (await readRecordings(userDataDir)).length).toBeGreaterThan(0);
      const first = (await readRecordings(userDataDir))[0];
      expect(first).toMatchObject({
        type: "start",
        formatVersion: 1,
        platform: process.platform,
        pid,
      });
      if (first?.type !== "start") throw new Error("not a start record");
      expect(first.appVersion).toMatch(/\d/);
      expect(first.electronVersion).toMatch(/\d/);
      expect(first.cores).toBeGreaterThan(0);
      expect(first.sectionCostNs).toBeGreaterThan(0);
      expect(typeof first.load.load1).toBe("number");
      expect(await window.evaluate(() => globalThis.window.piApp?.lagProbe?.enabled)).toBe(true);
    });
  });

  test("a closed app leaves a complete recording", async () => {
    let userDataDir = "";
    await withProbe(async (scene) => {
      userDataDir = scene.userDataDir;
      await selectSeeded(scene.window);
      await expect
        .poll(async () => (await scene.records()).some((record) => record.windowId !== undefined))
        .toBe(true);
    });
    const text = await readFile(
      join(userDataDir, "lag-probe", (await readdir(join(userDataDir, "lag-probe")))[0] ?? ""),
      "utf8",
    );
    const lines = text.trim().split("\n");
    const records = lines.map((line) => JSON.parse(line) as LagRecord);
    expect(records.every((record) => typeof record.type === "string")).toBe(true);
    expect(records[0]?.type).toBe("start");
    expect(records.at(-1)?.type).toBe("end");
    expect(records.some((record) => record.windowId !== undefined)).toBe(true);
  });

  test("an untagged block is recorded as untagged", async () => {
    await withProbe(async ({ harness, records }) => {
      await harness.electronApp.evaluate(() => {
        const end = performance.now() + 300;
        while (performance.now() < end) {
          // Hold main outside any section.
        }
      });
      await expect
        .poll(async () =>
          ofType(await records(), "block").find(
            (block) => block.process === "main" && block.delay >= 250 && block.untagged >= 200,
          ),
        )
        .toBeTruthy();
      const block = ofType(await records(), "block").find(
        (candidate) => candidate.process === "main" && candidate.delay >= 250,
      ) as LagBlockRecord;
      expect(block.sections.reduce((total, [, self]) => total + self, 0)).toBeLessThanOrEqual(50);
      expect(block.untagged).toBeGreaterThanOrEqual(200);
    });
  });

  test("a block inside a state push is attributed to it", async () => {
    await withProbe(async ({ harness, window, records }) => {
      await window.getByTestId("sidebar-toggle").waitFor();
      await harness.electronApp.evaluate(({ BrowserWindow }) => {
        for (const browserWindow of BrowserWindow.getAllWindows()) {
          const contents = browserWindow.webContents;
          const send = contents.send.bind(contents) as (
            channel: string,
            ...args: unknown[]
          ) => void;
          let armed = true;
          contents.send = (channel: string, ...args: unknown[]) => {
            if (armed && channel === "pi-gui:state-changed") {
              armed = false;
              const end = performance.now() + 300;
              while (performance.now() < end) {
                // Hold main inside the push.
              }
            }
            send(channel, ...args);
          };
        }
      });
      await window.getByTestId("sidebar-toggle").click();
      await expect
        .poll(async () =>
          ofType(await records(), "block").some(
            (block) =>
              block.process === "main" &&
              block.sections.some(([tag, self]) => tag === "state.push" && self >= 300),
          ),
        )
        .toBe(true);
    });
  });

  test("IPC, driver, catalog and state work is timed", async () => {
    const { main } = await summariesAfterQuit(async ({ window }) => {
      await startThreadFromSurface(window, { prompt: "Probe thread" });
      await selectSeeded(window);
    });
    expectSections(main, [
      "ipc:pi-gui:select-session",
      "driver:createSession",
      "catalog:sessions.upsertSession",
      "state.emit",
      "state.project",
      "state.refresh",
      "state.push",
    ]);
  });

  test("persistence, git, orchestration and probe work is timed", async () => {
    const { main: summary } = await summariesAfterQuit(async ({ window, rig }) => {
      await startThreadFromSurface(window, { prompt: "Say hello" });
      await expect(
        window
          .locator(".timeline-item--assistant .message__content")
          .filter({ hasText: "Scripted answer." }),
      ).toBeVisible();
      expect(rig.server.requests.length).toBeGreaterThan(0);
    });
    expectSections(summary, [
      "ui-state.write",
      "git.capture",
      "orchestration.project",
      "workspace.sync",
      "probe.flush",
    ]);
    const sessionEvents = Object.entries(summary.sections).filter(
      ([name, entry]) => name.startsWith("session-event:") && entry.calls > 0,
    );
    expect(sessionEvents.length).toBeGreaterThan(0);
  });

  test("runtime messages are timed by kind", async () => {
    const { main } = await summariesAfterQuit(async ({ window }) => {
      await startThreadFromSurface(window, { prompt: "Say hello" });
      await expect(
        window
          .locator(".timeline-item--assistant .message__content")
          .filter({ hasText: "Scripted answer." }),
      ).toBeVisible();
    });
    expectSections(main, [
      "runtime.receive:ready",
      "runtime.receive:response",
      "runtime.receive:call",
      "runtime.receive:event",
    ]);
    const deliveries = Object.entries(main.sections).filter(
      ([name, entry]) => name.startsWith("runtime.receive:event:") && entry.calls > 0,
    );
    expect(deliveries.length).toBeGreaterThan(0);
  });

  test("garbage collection pauses in main are recorded", async () => {
    const { main } = await summariesAfterQuit(async ({ harness }) => {
      await harness.electronApp.evaluate(() => {
        let kept: Array<{ index: number; text: string }> = [];
        for (let i = 0; i < 2_000_000; i += 1) {
          kept.push({ index: i, text: "x" + i });
          if (kept.length >= 100_000) kept = [];
        }
        return kept.length;
      });
    });
    expect(main.gc, "gc field").toBeDefined();
    expect(main.gc?.count ?? 0).toBeGreaterThan(0);
    expect(main.gc?.total ?? 0).toBeGreaterThan(0);
    expect(Object.keys(main.sections).some((name) => name.startsWith("gc:"))).toBe(true);
  });

  test("the main summary has event-loop delay and probe cost", async () => {
    await withProbe(async ({ window, records }) => {
      const since = Date.now();
      await startThreadFromSurface(window, { prompt: "Probe cost" });
      await expect
        .poll(async () =>
          summariesOf(await records(), "main").some(
            (summary) => summary.at >= since && summary.sectionCalls > 0,
          ),
        )
        .toBe(true);
      for (const summary of summariesOf(await records(), "main").filter(
        (candidate) => candidate.at >= since,
      )) {
        expect(summary.loopDelay.p50).toBeGreaterThanOrEqual(0);
        expect(summary.loopDelay.p50).toBeLessThanOrEqual(summary.loopDelay.p99);
        expect(summary.loopDelay.p99).toBeLessThanOrEqual(summary.loopDelay.max);
        expect(summary.probeMs).toBeGreaterThanOrEqual(0);
      }
    });
  });

  test("a slow hover is recorded once", async () => {
    await withProbe(async ({ window, records }) => {
      await window.evaluate(() => {
        const target = document.createElement("div");
        target.dataset.testid = "lag-hover-target";
        target.style.cssText =
          "position:fixed;left:300px;top:300px;width:120px;height:80px;z-index:99999";
        target.addEventListener("pointerover", () => {
          const end = performance.now() + 300;
          while (performance.now() < end) {
            // busy-wait
          }
        });
        document.body.append(target);
      });
      await window.mouse.move(100, 100);
      await window.mouse.move(360, 340);
      const hovers = async () =>
        ofType(await records(), "interaction").filter(
          (record) => record.name === "pointerover" && record.target === "lag-hover-target",
        );
      await expect.poll(async () => (await hovers()).length).toBeGreaterThan(0);
      const found = await hovers();
      expect(found).toHaveLength(1);
      expect(found[0]?.processing).toBeGreaterThanOrEqual(300);
      expect(found[0]?.duration).toBeGreaterThanOrEqual(250);
      const others = ofType(await records(), "interaction").filter((record) =>
        [
          "pointerenter",
          "pointerleave",
          "pointerout",
          "mouseover",
          "mouseout",
          "mouseenter",
          "mouseleave",
        ].includes(record.name),
      );
      expect(others).toEqual([]);
    });
  });

  test("load samples are recorded", async () => {
    await withProbe(async ({ records }) => {
      await expect.poll(async () => ofType(await records(), "load").length).toBeGreaterThan(0);
      const load = ofType(await records(), "load")[0];
      if (!load) throw new Error("no load record");
      for (const value of [
        load.load1,
        load.cores,
        load.machineCpuPct,
        load.appCpuPct,
        load.otherCpuPct,
      ]) {
        expect(typeof value).toBe("number");
      }
      for (const percent of [load.machineCpuPct, load.appCpuPct, load.otherCpuPct]) {
        expect(percent).toBeGreaterThanOrEqual(0);
        expect(percent).toBeLessThanOrEqual(100);
      }
    });
  });

  test("a block inside a pushed IPC listener is attributed to its channel", async () => {
    await withProbe(async ({ window, records }) => {
      await window.evaluate((ms) => {
        let first = true;
        globalThis.window.piApp?.onStateChanged(() => {
          if (!first) return;
          first = false;
          const end = performance.now() + ms;
          while (performance.now() < end) {
            // Hold the renderer inside the listener.
          }
        });
      }, 300);
      await window.getByTestId("sidebar-toggle").click();
      await expect
        .poll(async () =>
          ofType(await records(), "block").some(
            (block) =>
              block.process === "renderer" &&
              block.sections.some(
                ([tag, self]) => tag === "ipc:pi-gui:state-changed" && self >= 300,
              ),
          ),
        )
        .toBe(true);
    });
  });

  test("render and transcript sections are recorded", async () => {
    const { main, renderer } = await summariesAfterQuit(
      async ({ window }) => {
        const selected = await window.locator(".chat-header__title").innerText();
        await selectSession(window, selected === SEEDED_TITLE ? SECOND_SEEDED_TITLE : SEEDED_TITLE);
      },
      { pairs: 20 },
    );
    expectSections(renderer, [
      "render:app",
      "render:sidebar",
      "render:timeline",
      "render:composer",
      "ipc:pi-gui:selected-transcript-changed",
    ]);
    expectSections(main, ["transcript.build", "transcript.push"]);
  });

  test("a slow key press is recorded with its target", async () => {
    await withProbe(async ({ window, records }) => {
      await selectSeeded(window);
      const composer = window.getByTestId("composer");
      await composer.click();
      await composer.evaluate((element, ms) => {
        element.addEventListener("keydown", () => {
          const end = performance.now() + ms;
          while (performance.now() < end) {
            // Hold the renderer inside the key handler.
          }
        });
      }, 300);
      await window.keyboard.type("a");
      await expect
        .poll(async () =>
          ofType(await records(), "interaction").some(
            (interaction: LagInteractionRecord) =>
              interaction.name === "keydown" &&
              interaction.target === "composer" &&
              interaction.processing >= 300 &&
              interaction.duration >= 250,
          ),
        )
        .toBe(true);
    });
  });

  test("a slow frame is recorded with its script time", async () => {
    await withProbe(async ({ window, records }) => {
      await window.evaluate((ms) => {
        setTimeout(() => {
          const end = performance.now() + ms;
          while (performance.now() < end) {
            // Hold the renderer inside a timer.
          }
          document.body.dataset.lagProbeTouched = "1";
          // A long animation frame is reported only once a frame is rendered after the work.
          requestAnimationFrame(() => undefined);
        }, 100);
      }, 200);
      await expect
        .poll(async () =>
          ofType(await records(), "frame").some(
            (frame: LagFrameRecord) => frame.duration >= 200 && frame.script >= 190,
          ),
        )
        .toBe(true);
    });
  });
});
