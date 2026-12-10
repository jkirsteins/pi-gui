import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import type { ProjectScript, ProjectScriptGroup } from "../../contracts/project-runs";

const MAKE_RULE =
  /^([A-Za-z0-9_][A-Za-z0-9_./-]*(?:[ \t]+[A-Za-z0-9_][A-Za-z0-9_./-]*)*)[ \t]*:(?![:=])/;

export function parseMakefileTargets(text: string): string[] {
  const targets: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("\t")) continue;
    const match = MAKE_RULE.exec(line);
    if (!match?.[1]) continue;
    for (const name of match[1].split(/[ \t]+/)) {
      if (!targets.includes(name)) targets.push(name);
    }
  }
  return targets;
}

async function readText(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return undefined;
  }
}

async function exists(filePath: string): Promise<boolean> {
  return (await readText(filePath)) !== undefined;
}

interface PackageJson {
  readonly name?: string;
  readonly packageManager?: string;
  readonly scripts: Record<string, string>;
}

async function readPackageJson(folderPath: string): Promise<PackageJson | undefined> {
  const text = await readText(join(folderPath, "package.json"));
  if (text === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const record = parsed as Record<string, unknown>;
    const scripts: Record<string, string> = {};
    if (record.scripts && typeof record.scripts === "object" && !Array.isArray(record.scripts)) {
      for (const [name, command] of Object.entries(record.scripts)) {
        if (typeof command === "string") scripts[name] = command;
      }
    }
    return {
      ...(typeof record.name === "string" ? { name: record.name } : {}),
      ...(typeof record.packageManager === "string"
        ? { packageManager: record.packageManager }
        : {}),
      scripts,
    };
  } catch (error) {
    console.warn(`[project-runs] skipped an unreadable package.json in ${folderPath}`, error);
    return undefined;
  }
}

async function expandPattern(root: string, segments: readonly string[]): Promise<string[]> {
  const [segment, ...rest] = segments;
  if (segment === undefined) return [root];
  if (segment !== "*") return expandPattern(join(root, segment), rest);
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const folders = entries
    .filter((entry) => entry.isDirectory() && entry.name !== "node_modules")
    .filter((entry) => !entry.name.startsWith("."))
    .map((entry) => join(root, entry.name));
  return (await Promise.all(folders.map((folder) => expandPattern(folder, rest)))).flat();
}

async function workspacePackageFolders(folderPath: string): Promise<string[]> {
  const text = await readText(join(folderPath, "pnpm-workspace.yaml"));
  if (text === undefined) return [];
  let patterns: string[] = [];
  try {
    const parsed: unknown = parseYaml(text);
    const packages = (parsed as { packages?: unknown } | null)?.packages;
    if (Array.isArray(packages)) {
      patterns = packages.filter((entry): entry is string => typeof entry === "string");
    }
  } catch (error) {
    console.warn(
      `[project-runs] skipped an unreadable pnpm-workspace.yaml in ${folderPath}`,
      error,
    );
    return [];
  }
  const found = new Set<string>();
  for (const pattern of patterns) {
    if (pattern.startsWith("!")) continue;
    const segments = pattern.split("/").filter((part) => part && part !== ".");
    for (const folder of await expandPattern(folderPath, segments)) found.add(folder);
  }
  return [...found].sort();
}

function scriptArgv(prefix: readonly string[], name: string): string[] {
  return name.startsWith("-") ? [...prefix, "--", name] : [...prefix, name];
}

function group(label: string, scripts: ProjectScript[]): ProjectScriptGroup[] {
  return scripts.length > 0 ? [{ label, scripts }] : [];
}

export async function discoverProjectScripts(folderPath: string): Promise<ProjectScriptGroup[]> {
  const root = await readPackageJson(folderPath);
  const usesPnpm =
    root?.packageManager?.startsWith("pnpm@") === true ||
    (await exists(join(folderPath, "pnpm-lock.yaml")));
  const manager = usesPnpm ? "pnpm" : "npm";
  const groups: ProjectScriptGroup[] = [];

  groups.push(
    ...group(
      "package.json",
      Object.entries(root?.scripts ?? {}).map(([name, command]) => ({
        id: `root:${name}`,
        source: "root" as const,
        name,
        displayCommand: command,
        argv: scriptArgv([manager, "run"], name),
      })),
    ),
  );

  for (const packageFolder of await workspacePackageFolders(folderPath)) {
    const pkg = await readPackageJson(packageFolder);
    if (!pkg?.name) continue;
    const packageName = pkg.name;
    groups.push(
      ...group(
        packageName,
        Object.entries(pkg.scripts).map(([name, command]) => ({
          id: `package:${packageName}:${name}`,
          source: "package" as const,
          name,
          displayCommand: command,
          argv: scriptArgv(["pnpm", "--filter", packageName, "run"], name),
        })),
      ),
    );
  }

  const makefile = await readText(join(folderPath, "Makefile"));
  if (makefile !== undefined) {
    groups.push(
      ...group(
        "Makefile",
        parseMakefileTargets(makefile).map((target) => ({
          id: `make:${target}`,
          source: "make" as const,
          name: target,
          displayCommand: `make ${target}`,
          argv: ["make", target],
        })),
      ),
    );
  }
  return groups;
}
