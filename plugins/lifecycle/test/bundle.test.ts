import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const pluginRoot = fileURLToPath(new URL("..", import.meta.url));

const OPENSPEC_SKILLS = [
  "openspec",
  "openspec-apply-change",
  "openspec-archive-change",
  "openspec-explore",
  "openspec-propose",
  "openspec-sync-specs",
  "openspec-update-change",
];

test("the lifecycle loads its assets from the folder it is given", async () => {
  const out = mkdtempSync(join(tmpdir(), "lifecycle-bundle-"));
  try {
    const outfile = join(out, "lifecycle.mjs");
    await build({
      entryPoints: [join(pluginRoot, "src", "factories.ts")],
      outfile,
      bundle: true,
      format: "esm",
      platform: "node",
      logLevel: "silent",
    });

    const mod = (await import(pathToFileURL(outfile).href)) as {
      lifecycleFactories: (root: string) => {
        lifecycle: (pi: unknown) => void;
        usageWarning: (pi: unknown) => void;
      };
    };
    const tools: string[] = [];
    const events: string[] = [];
    const pi = {
      registerTool: (tool: { name: string }) => tools.push(tool.name),
      registerFlag: () => {},
      registerCommand: () => {},
      setModel: async () => true,
      getThinkingLevel: () => "medium",
      setThinkingLevel: () => {},
      on: (name: string) => events.push(name),
      events: { on: () => () => {}, emit: () => {} },
    };
    const { lifecycle, usageWarning } = mod.lifecycleFactories(pluginRoot);
    lifecycle(pi);
    usageWarning(pi);

    assert.deepEqual([...tools].sort(), [
      "amend_contract",
      "ask_user",
      "backlog_init",
      "check_gate",
      "join_merge_queue",
      "lifecycle_setup",
      "set_stage",
      "switch_task_kind",
      "switch_worker_model",
      "waive_checks",
    ]);
    assert.ok(events.includes("before_agent_start"));
    assert.ok(events.includes("after_provider_response"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("the package manifest declares the bundled OpenSpec skills", () => {
  const manifest = JSON.parse(readFileSync(join(pluginRoot, "package.json"), "utf8")) as {
    pi: { skills?: string[] };
  };
  assert.deepEqual(manifest.pi.skills, ["./skills"]);
  for (const name of OPENSPEC_SKILLS) {
    assert.ok(existsSync(join(pluginRoot, "skills", name, "SKILL.md")), `missing skill ${name}`);
  }
});
