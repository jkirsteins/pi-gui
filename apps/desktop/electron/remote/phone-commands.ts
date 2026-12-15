import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { expectPhoneCommand } from "../ipc/request-validation";
import { findSessionByKey } from "./phone-projection";

export interface PhoneCommandHost {
  snapshot(): DesktopAppState;
  sendBlock(sessionRef: SessionRef): string | undefined;
  submit(
    sessionRef: SessionRef,
    text: string,
    deliverAs: "steer" | "followUp" | undefined,
  ): Promise<unknown>;
  stop(sessionRef: SessionRef): Promise<unknown>;
}

export const MAX_COMMAND_ID_CHARS = 128;

function result(id: string, error?: string): Message {
  return {
    type: "command_result",
    content: error === undefined ? { id, ok: true } : { id, ok: false, error },
  };
}

function run(task: () => Promise<unknown>): void {
  const failed = (error: unknown) => console.error("[phone] command failed", error);
  try {
    task().catch(failed);
  } catch (error) {
    failed(error);
  }
}

/** Checks one command from the phone like the matching window request, then hands it on. */
export function handlePhoneCommand(raw: unknown, host: PhoneCommandHost): Message | undefined {
  const id = (raw as { id?: unknown } | null | undefined)?.id;
  if (typeof id !== "string" || id.trim() === "" || Array.from(id).length > MAX_COMMAND_ID_CHARS) {
    return undefined;
  }
  let command: ReturnType<typeof expectPhoneCommand>;
  try {
    command = expectPhoneCommand(raw);
  } catch (error) {
    return result(id, error instanceof TypeError ? error.message : "Invalid command");
  }
  const found = findSessionByKey(host.snapshot(), command.thread);
  if (!found) return result(id, "Unknown thread");
  if (found.session.archivedAt) return result(id, "The thread is archived");

  const { action } = command;
  if (action.type === "stop") {
    run(() => host.stop(found.ref));
    return result(id);
  }
  const text = action.content.text;
  if (text.trim() === "") return result(id, "The message is empty");
  if (/^[/!]/.test(text.trimStart())) return result(id, "Commands cannot be sent from the phone");
  const blocked = host.sendBlock(found.ref);
  if (blocked) return result(id, blocked);
  const deliverAs =
    action.type === "steer" ? "steer" : action.type === "queue" ? "followUp" : undefined;
  run(() => host.submit(found.ref, text, deliverAs));
  return result(id);
}
