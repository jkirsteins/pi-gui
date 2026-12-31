import { hostname } from "node:os";
import type { SessionLeasedError } from "@pi-gui/pi-sdk-driver";

/**
 * Convert an error into the message shown to the user. A SessionLeasedError
 * means another live pi surface holds the session file, so binding a runtime is
 * refused to avoid forking the conversation; turn its raw internal string into
 * a user-readable explanation of who holds it and what to do.
 */
export function describeStoreError(error: unknown): string {
  if (isSessionLeasedError(error)) {
    const { holder } = error;
    const where = holder.surface === "pi-cli" ? "the pi CLI" : "another pi instance";
    // A holder on this machine keeps its lease while it runs; one elsewhere
    // may have crashed, and its lease then expires after a few minutes.
    const next =
      holder.hostname === hostname() ? "Close it there" : "Close it there or wait a few minutes";
    return `This session is currently open in ${where} (pid ${holder.pid} on host ${holder.hostname}). ${next} to continue here.`;
  }
  return error instanceof Error ? error.message : String(error);
}

function isSessionLeasedError(error: unknown): error is SessionLeasedError {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "SESSION_LEASED"
  );
}
