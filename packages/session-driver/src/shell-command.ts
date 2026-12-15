/** A composer draft that starts with `!` (shared with the agent) or `!!` (kept from it). */
export type ShellDraftMode = "shared" | "not-shared";

export interface ParsedShellCommand {
  readonly command: string;
  /** `!!`: the output is recorded but never sent to the model. */
  readonly excludeFromContext: boolean;
}

/** Whether a draft is in shell mode, even before a command has been typed after the `!`. */
export function shellDraftMode(text: string): ShellDraftMode | undefined {
  const draft = text.trimStart();
  if (draft.startsWith("!!")) return "not-shared";
  return draft.startsWith("!") ? "shared" : undefined;
}

/** The command a `!cmd` or `!!cmd` message runs, or undefined when it is not one or is empty. */
export function parseShellCommand(text: string): ParsedShellCommand | undefined {
  const mode = shellDraftMode(text);
  if (!mode) return undefined;
  const excludeFromContext = mode === "not-shared";
  const command = text
    .trimStart()
    .slice(excludeFromContext ? 2 : 1)
    .trim();
  return command ? { command, excludeFromContext } : undefined;
}

/** Whether a message runs a shell command. A literal message (a card's text) never does. */
export function isShellMessage(message: {
  readonly text: string;
  readonly literal?: boolean;
}): boolean {
  return !message.literal && parseShellCommand(message.text) !== undefined;
}
