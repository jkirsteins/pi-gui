import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { BuiltinExtension } from "@pi-gui/pi-sdk-driver";
import { gitCalls } from "../../../../plugins/lifecycle/src/git-commands";

export const ALLOW_ONCE = "Allow once";
export const REFUSE = "Refuse";
export const USER_REFUSED =
  "The user refused this forced git command. Nothing ran. Do not run it again and do not look for another way to force git; carry on without it, or ask the user what to do.";
export const NO_USER =
  "Refused: a forced git command needs the user's approval, and this thread cannot ask the user. Nothing ran. Ask the user to run the command in their own terminal.";

function forces(args: readonly string[]): boolean {
  const subcommand = args[0];
  if (subcommand !== "add" && subcommand !== "push") return false;
  for (const word of args.slice(1)) {
    if (word === "--") return false;
    if (
      word === "--force" ||
      word.startsWith("--force-with-lease") ||
      word === "--force-if-includes" ||
      (/^-[A-Za-z]+$/.test(word) && word.includes("f")) ||
      (subcommand === "push" && word.startsWith("+"))
    ) {
      return true;
    }
  }
  return false;
}

export function isForcedGit(command: string, cwd: string): boolean {
  return gitCalls(command, cwd).some((call) => forces(call.args));
}

/** The reason to refuse a shell command, or undefined when it may run. */
export async function forcedGitVerdict(
  command: string,
  ctx: Pick<ExtensionContext, "cwd" | "hasUI" | "ui" | "signal">,
): Promise<string | undefined> {
  if (!isForcedGit(command, ctx.cwd)) return undefined;
  if (!ctx.hasUI) return NO_USER;
  const answer = await ctx.ui.select(
    `Allow a forced git command?\n\nAn agent wants to run this command:\n\n\`\`\`\n${command}\n\`\`\`\n\nFolder: \`${ctx.cwd}\``,
    [ALLOW_ONCE, REFUSE],
    { signal: ctx.signal },
  );
  return answer === ALLOW_ONCE ? undefined : USER_REFUSED;
}

export function createGitForceGuardBuiltin(): BuiltinExtension {
  return {
    name: "pi-gui-git-safety",
    displayName: "Git safety",
    description: "Asks the user before an agent runs a forced git add or a forced push",
    factory: (pi) => {
      pi.on("tool_call", async (event, ctx) => {
        if (event.toolName !== "bash") return undefined;
        const command = (event.input as { command?: unknown }).command;
        if (typeof command !== "string") return undefined;
        const reason = await forcedGitVerdict(command, ctx);
        return reason ? { block: true, reason } : undefined;
      });
    },
  };
}
