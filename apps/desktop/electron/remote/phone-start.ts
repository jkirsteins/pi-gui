import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState, StartThreadInput } from "../../contracts/desktop-state";
import { getEffectiveModelRuntime } from "../../contracts/model-runtime";
import {
  newThreadDefaults,
  newThreadStartInput,
  showsTaskKindChoice,
} from "../../contracts/new-thread";
import { buildThreadSidebarModel } from "../../contracts/thread-groups";
import { expectPhoneStartThread } from "../ipc/request-validation";
import { MAX_COMMAND_ID_CHARS, commandResult } from "./phone-commands";

export interface PhoneStartHost {
  snapshot(): DesktopAppState;
  startThread(input: StartThreadInput): Promise<SessionRef>;
}

/** Checks one `start_thread` like the New thread screen would, then starts the thread. */
export function handlePhoneStart(
  raw: unknown,
  host: PhoneStartHost,
): Message | Promise<Message> | undefined {
  const id = (raw as { id?: unknown } | null | undefined)?.id;
  if (typeof id !== "string" || id === "" || Array.from(id).length > MAX_COMMAND_ID_CHARS) {
    return undefined;
  }
  let start: ReturnType<typeof expectPhoneStartThread>;
  try {
    start = expectPhoneStartThread(raw);
  } catch (error) {
    return commandResult(id, error instanceof TypeError ? error.message : "Invalid start");
  }
  const state = host.snapshot();
  const folder = buildThreadSidebarModel(state).folders.find((entry) => entry.id === start.project);
  if (!folder) return commandResult(id, "Unknown project");
  const { environment, text } = start;
  if (text.trim() === "") return commandResult(id, "The message is empty");
  if (/^[/!]/.test(text.trimStart())) {
    return commandResult(id, "Commands cannot be sent from the phone");
  }
  if (environment === "worktree" && !folder.isGitRepository) {
    return commandResult(id, "This project is not a git repository, so it has no worktree");
  }
  const runtime = getEffectiveModelRuntime(state, folder);
  if (
    start.kind === "plan" &&
    !showsTaskKindChoice({ environment, usesOpenSpec: folder.usesOpenSpec, runtime })
  ) {
    return commandResult(
      id,
      "Plan is offered only for a worktree thread of an OpenSpec project with the lifecycle on",
    );
  }
  const defaults = newThreadDefaults(runtime);
  const input = newThreadStartInput({
    rootWorkspaceId: folder.id,
    environment,
    prompt: text,
    attachments: [],
    provider: defaults.provider,
    modelId: defaults.modelId,
    thinkingLevel: defaults.thinkingLevel,
    flags: state.extensionFlagsByWorkspace[folder.id] ?? {},
    plan: start.kind === "plan",
  });
  return host.startThread(input).then(
    (ref) => commandResult(id, undefined, { thread: sessionKey(ref) }),
    (error: unknown) => {
      console.error("[phone] start failed", error);
      return commandResult(
        id,
        error instanceof Error ? error.message : "The thread did not start.",
      );
    },
  );
}
