import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { discoverProjectScripts } from "../../electron/project-runs/script-discovery";

async function folder(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "project-scripts-"));
  for (const [name, text] of Object.entries(files)) {
    await mkdir(join(root, name, ".."), { recursive: true });
    await writeFile(join(root, name), text);
  }
  return root;
}

function summary(groups: Awaited<ReturnType<typeof discoverProjectScripts>>) {
  return groups.map((group) => ({
    label: group.label,
    scripts: group.scripts.map((s) => [s.name, s.displayCommand, s.argv]),
  }));
}

test("scripts come from the root, the pnpm workspace packages and the makefile", async () => {
  const root = await folder({
    "package.json": JSON.stringify({
      packageManager: "pnpm@10.0.0",
      scripts: { build: "tsc -b", dev: "vite" },
    }),
    "pnpm-workspace.yaml": "packages:\n  - 'packages/*'\n  - tools\n",
    "packages/web/package.json": JSON.stringify({
      name: "@acme/web",
      scripts: { dev: "vite --port 4173" },
    }),
    "tools/package.json": JSON.stringify({ name: "tools", scripts: { gen: "node gen.js" } }),
    "packages/empty/readme.md": "nothing",
    Makefile: [
      "PBXPROJ := App.xcodeproj/project.pbxproj",
      ".PHONY: build test",
      "build: deps",
      "\tcc -o x: y",
      "test lint: build",
      "%.o: %.c",
      ".hidden:",
      "",
    ].join("\n"),
  });

  expect(summary(await discoverProjectScripts(root))).toEqual([
    {
      label: "package.json",
      scripts: [
        ["build", "tsc -b", ["pnpm", "run", "build"]],
        ["dev", "vite", ["pnpm", "run", "dev"]],
      ],
    },
    {
      label: "@acme/web",
      scripts: [["dev", "vite --port 4173", ["pnpm", "--filter", "@acme/web", "run", "dev"]]],
    },
    {
      label: "tools",
      scripts: [["gen", "node gen.js", ["pnpm", "--filter", "tools", "run", "gen"]]],
    },
    {
      label: "Makefile",
      scripts: [
        ["build", "make build", ["make", "build"]],
        ["test", "make test", ["make", "test"]],
        ["lint", "make lint", ["make", "lint"]],
      ],
    },
  ]);

  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      packageManager: "pnpm@10.0.0",
      scripts: { build: "tsc -b", dev: "vite", lint: "eslint ." },
    }),
  );
  const second = await discoverProjectScripts(root);
  expect(second[0]?.scripts.map((s) => s.name)).toEqual(["build", "dev", "lint"]);
});

test("pnpm is used when the folder says so, npm otherwise", async () => {
  const scripts = JSON.stringify({ scripts: { x: "echo x" } });
  const byField = await folder({
    "package.json": JSON.stringify({ packageManager: "pnpm@10.0.0", scripts: { x: "echo x" } }),
  });
  const byLock = await folder({ "package.json": scripts, "pnpm-lock.yaml": "" });
  const byNpm = await folder({ "package.json": scripts, "package-lock.json": "{}" });
  const makeOnly = await folder({ Makefile: "lint:\n\techo lint\n" });

  const argvOf = async (root: string) =>
    (await discoverProjectScripts(root)).flatMap((g) => g.scripts.map((s) => s.argv));
  expect(await argvOf(byField)).toEqual([["pnpm", "run", "x"]]);
  expect(await argvOf(byLock)).toEqual([["pnpm", "run", "x"]]);
  expect(await argvOf(byNpm)).toEqual([["npm", "run", "x"]]);
  expect(await argvOf(makeOnly)).toEqual([["make", "lint"]]);
  expect((await discoverProjectScripts(makeOnly)).map((g) => g.label)).toEqual(["Makefile"]);
});

test("a script name that starts with a dash runs as that script", async () => {
  const npmFolder = await folder({
    "package.json": JSON.stringify({ scripts: { "-v": "echo v" } }),
  });
  const pnpmFolder = await folder({
    "package.json": JSON.stringify({ packageManager: "pnpm@10.0.0" }),
    "pnpm-workspace.yaml": "packages:\n  - 'packages/*'\n",
    "packages/w/package.json": JSON.stringify({ name: "w", scripts: { "-v": "echo v" } }),
  });
  const argvOf = async (root: string) =>
    (await discoverProjectScripts(root)).flatMap((g) => g.scripts.map((s) => s.argv));
  expect(await argvOf(npmFolder)).toEqual([["npm", "run", "--", "-v"]]);
  expect(await argvOf(pnpmFolder)).toEqual([["pnpm", "--filter", "w", "run", "--", "-v"]]);
});
