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
  const [subcommand, ...rest] = args;
  if (subcommand !== "add" && subcommand !== "push") return false;
  let options = true;
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i]!;
    if (subcommand === "push" && word.startsWith("+")) return true;
    if (!options) continue;
    if (word === "--") options = false;
    else if (
      word === "--force" ||
      word.startsWith("--force-with-lease") ||
      word === "--force-if-includes"
    ) {
      return true;
    } else if (subcommand === "push" && (word === "-o" || word === "--push-option")) i += 1;
    else if (/^-[A-Za-z]+$/.test(word)) {
      // In `git push`, `o` takes the rest of the group as its value.
      const flags = subcommand === "push" ? word.slice(1).split("o")[0]! : word.slice(1);
      if (flags.includes("f")) return true;
    }
  }
  return false;
}

/** A Markdown code block that no backtick run inside `text` can close. */
function codeBlock(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${text}\n${fence}`;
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
    `Allow a forced git command?\n\nAn agent wants to run this command:\n\n${codeBlock(command)}\n\nFolder:\n\n${codeBlock(ctx.cwd)}`,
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
