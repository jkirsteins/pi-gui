export const SESSION_BUSY_ERROR_CODE = "SESSION_BUSY";

export function isSessionBusyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === SESSION_BUSY_ERROR_CODE
  );
}
