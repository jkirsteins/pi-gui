import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { type CompareSide, renderLagCompare } from "../../electron/diagnostics/lag-compare";
import { loadRuns } from "../../scripts/lag-probe/load-runs";

const fixtures = resolve(__dirname, "../fixtures");
const runsDir = join(fixtures, "lag-probe/runs");
const afterDir = join(fixtures, "lag-compare/after");
const noisyDir = join(fixtures, "lag-compare/noisy");
const expectedPath = join(fixtures, "lag-compare/compare.expected.md");
const desktopDir = resolve(__dirname, "../..");

async function side(name: string, dir: string): Promise<CompareSide> {
  return { name, runs: await loadRuns([dir]) };
}

function compareCli(...args: string[]) {
  return spawnSync("pnpm", ["--silent", "--dir", desktopDir, "run", "lag-compare", "--", ...args], {
    encoding: "utf8",
  });
}

test.describe("lag compare", () => {
  test("the comparison gives per-tag deltas for main and the renderer", async () => {
    const output = renderLagCompare(await side("runs", runsDir), await side("after", afterDir));
    expect(output).toBe(readFileSync(expectedPath, "utf8"));
    const lines = output.split("\n");
    for (const line of [
      "| Main blocked ms | 600 | 250 | -350, -58.3% |",
      "Untagged: 50 -> 20 ms (-30, -60.0%)",
      "| state.push |  | 1 -> 1 (0) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) |",
      "| ipc:pi-gui:get-turn-changes | new | 0 -> 1 (+1) | 0 -> 90 (+90) | 0 -> 90 (+90) | 0 -> 90 (+90) |",
      "| render:sidebar | new | 0 -> 20 (+20) | 0 -> 1240 (+1240) | 0 -> 60 (+60) | 0 -> 100 (+100) |",
      "| render:timeline |  | 1 -> 1 (0) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) |",
      "| keydown on composer | new | 0 -> 2 (+2) | 0 -> 130 (+130) |",
    ]) {
      expect(lines).toContain(line);
    }
    const gone = lines.find((line) => line.startsWith("| session-event:assistantDelta |"));
    expect(gone?.split(" | ")[1]).toBe("gone");
  });

  test("a tag with a pipe stays in its table cell", async () => {
    const after = await side("after", afterDir);
    const rename: Record<string, string> = {
      "state.push": "A|B",
      "ipc:pi-gui:get-turn-changes": "C\\|D",
    };
    const piped: CompareSide = {
      name: "piped",
      runs: after.runs.map((run) => ({
        ...run,
        records: run.records.map((record) => {
          if (record.type === "block" && record.process === "main") {
            return {
              ...record,
              sections: record.sections.map(
                ([tag, ms]) => [rename[tag] ?? tag, ms] as [string, number],
              ),
            };
          }
          if (record.type === "interaction") return { ...record, target: "x|y" };
          return record;
        }),
      })),
    };
    const lines = renderLagCompare(after, piped).split("\n");
    const expected: [string, number][] = [
      ["| A\\|B | new | 0 -> 1 (+1) | 0 -> 140 (+140) | 0 -> 140 (+140) | 0 -> 140 (+140) |", 6],
      ["| C\\\\\\|D | new | 0 -> 1 (+1) | 0 -> 90 (+90) | 0 -> 90 (+90) | 0 -> 90 (+90) |", 6],
      ["| keydown on x\\|y | new | 0 -> 2 (+2) | 0 -> 130 (+130) |", 4],
    ];
    for (const [line, cells] of expected) {
      expect(lines).toContain(line);
      expect(line.match(/(?:\\.|[^|\\])+/g)).toHaveLength(cells);
    }
  });

  test("a noisy side makes the comparison unreliable", async () => {
    const runs = await side("runs", runsDir);
    const after = await side("after", afterDir);
    const noisy = await side("noisy", noisyDir);
    const line = (sides: string) =>
      `Noisy: the machine was busy during the ${sides} runs. This comparison is unreliable.`;
    expect(renderLagCompare(runs, noisy).split("\n")).toContain(line("after"));
    expect(renderLagCompare(noisy, after).split("\n")).toContain(line("before"));
    expect(renderLagCompare(noisy, noisy).split("\n")).toContain(line("before and after"));
    expect(
      renderLagCompare(runs, after)
        .split("\n")
        .some((entry) => entry.startsWith("Noisy:")),
    ).toBe(false);
  });

  test("the compare command writes markdown and rejects a wrong number of inputs", () => {
    const expected = readFileSync(expectedPath, "utf8");
    const result = compareCli(runsDir, afterDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(expected);

    const temp = mkdtempSync(join(tmpdir(), "lag-compare-"));
    try {
      const out = join(temp, "compare.md");
      expect(compareCli(runsDir, afterDir, "--out", out).status).toBe(0);
      expect(readFileSync(out, "utf8")).toBe(expected);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }

    const usage = "Usage: lag-compare <before> <after> [--out <file>]";
    for (const args of [[runsDir], [runsDir, afterDir, noisyDir]]) {
      const bad = compareCli(...args);
      expect(bad.status).not.toBe(0);
      expect(bad.stderr).toContain(usage);
    }
  });
});
