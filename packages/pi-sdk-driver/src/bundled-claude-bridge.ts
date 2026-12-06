import { accessSync, constants, readFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DefaultPackageManager,
  SettingsManager,
  type LoadExtensionsResult,
} from "@earendil-works/pi-coding-agent";
import type { BuiltinExtension, BuiltinExtensionEnabled } from "./builtin-extensions.js";

export const BUNDLED_CLAUDE_BRIDGE_NAME = "pi-gui-claude-bridge";
const BRIDGE_PACKAGE = "pi-claude-bridge";
const CLAUDE_EXECUTABLE_ENV = "PI_GUI_CLAUDE_EXECUTABLE";

/** The pinned `pi-claude-bridge` as a built-in pi loads by path, so pi compiles it like a user's install. */
export function bundledClaudeBridge(): BuiltinExtension {
  const packageJson = fileURLToPath(import.meta.resolve(`${BRIDGE_PACKAGE}/package.json`));
  return {
    name: BUNDLED_CLAUDE_BRIDGE_NAME,
    displayName: "Claude bridge",
    description:
      "Claude models through the Claude Code installed on this machine. A pi-claude-bridge you install yourself replaces it.",
    extensionPath: join(dirname(packageJson), "src", "index.ts"),
  };
}

/** The first executable `claude` on `searchPath`. */
export function findClaudeExecutable(
  searchPath: string | undefined = process.env.PATH,
): string | undefined {
  const names = process.platform === "win32" ? ["claude.exe", "claude.cmd"] : ["claude"];
  for (const directory of (searchPath ?? "").split(delimiter)) {
    if (!directory) continue;
    for (const name of names) {
      const candidate = join(directory, name);
      try {
        accessSync(candidate, constants.X_OK);
        return candidate;
      } catch {
        // not here
      }
    }
  }
  return undefined;
}

function packageNameOf(extensionPath: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(
      readFileSync(join(dirname(dirname(extensionPath)), "package.json"), "utf8"),
    );
    return typeof parsed === "object" && parsed !== null && "name" in parsed
      ? String(parsed.name)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Paths pi should load in addition to what the user's settings list. A bundled bridge that is
 * switched off, or that a user's own copy replaces, is left out so its factory never runs: it
 * sets a process-wide key that makes the user's copy skip registering its provider.
 */
export async function additionalBuiltinExtensionPaths(
  builtins: readonly BuiltinExtension[],
  isEnabled: BuiltinExtensionEnabled,
  packageManager: Pick<DefaultPackageManager, "resolve">,
): Promise<string[]> {
  const candidates = builtins.filter((builtin) => builtin.extensionPath && isEnabled(builtin.name));
  if (candidates.length === 0) return [];
  let userPaths: string[] = [];
  try {
    const resolved = await packageManager.resolve(() => Promise.resolve("skip"));
    userPaths = resolved.extensions
      .filter((resource) => resource.enabled)
      .map((resource) => resource.path);
  } catch {
    // The override still drops the bundled copy after loading when a user copy is found.
  }
  return candidates.flatMap((builtin) => {
    const own = builtin.extensionPath as string;
    const packageName = packageNameOf(own);
    const replaced = userPaths.some((path) => path !== own && packageNameOf(path) === packageName);
    return replaced ? [] : [own];
  });
}

/** A package manager over the user's settings for a folder, for deciding what to add. */
export function settingsPackageManager(cwd: string, agentDir: string): DefaultPackageManager {
  return new DefaultPackageManager({
    cwd,
    agentDir,
    settingsManager: SettingsManager.create(cwd, agentDir),
  });
}

/**
 * Drops a path built-in that is switched off or that a user's own copy of the same package
 * replaces, and points the bridge at the `claude` on `PATH` for the load that follows.
 */
export function builtinExtensionsOverride(
  builtins: readonly BuiltinExtension[],
  isEnabled: BuiltinExtensionEnabled,
): ((base: LoadExtensionsResult) => LoadExtensionsResult) | undefined {
  const pathBuiltins = builtins.filter((builtin) => builtin.extensionPath);
  if (pathBuiltins.length === 0) return undefined;
  return (base) => {
    const claude = findClaudeExecutable();
    if (claude) process.env[CLAUDE_EXECUTABLE_ENV] = claude;
    else delete process.env[CLAUDE_EXECUTABLE_ENV];
    const dropped = new Set<string>();
    for (const builtin of pathBuiltins) {
      const own = builtin.extensionPath as string;
      const packageName = packageNameOf(own);
      const replaced = base.extensions.some(
        (extension) =>
          extension.resolvedPath !== own && packageNameOf(extension.resolvedPath) === packageName,
      );
      if (replaced || !isEnabled(builtin.name)) dropped.add(own);
    }
    if (dropped.size === 0) return base;
    // A dropped extension has already queued its providers while loading; pi would still apply them.
    const runtime = base.runtime;
    runtime.pendingProviderRegistrations = runtime.pendingProviderRegistrations.filter(
      (entry) => !dropped.has(entry.extensionPath),
    );
    runtime.pendingNativeProviderRegistrations = runtime.pendingNativeProviderRegistrations.filter(
      (entry) => !dropped.has(entry.extensionPath),
    );
    return {
      ...base,
      extensions: base.extensions.filter((extension) => !dropped.has(extension.resolvedPath)),
    };
  };
}
