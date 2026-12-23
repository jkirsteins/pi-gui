export type IntentOfThread =
  | { readonly kind: "understanding"; readonly text: string }
  | { readonly kind: "unconfirmed"; readonly text: string }
  | { readonly kind: "message"; readonly text: string }
  | { readonly kind: "empty" };

export const INTENT_NOT_CONFIRMED = "Not confirmed yet.";
export const INTENT_EMPTY = "No intent yet. It shows the first message once there is one.";

/** inTask: the thread's lead has a lifecycle task state. firstMessage: the lead's (in a task) or the thread's own first user message. */
export function threadIntentOf(input: {
  readonly inTask: boolean;
  readonly understanding?: string;
  readonly firstMessage?: string;
}): IntentOfThread {
  const understanding = input.understanding?.trim() ?? "";
  if (input.inTask && understanding) return { kind: "understanding", text: understanding };
  const first = input.firstMessage?.trim() ?? "";
  if (first) return { kind: input.inTask ? "unconfirmed" : "message", text: first };
  return { kind: "empty" };
}
