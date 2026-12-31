/** The format of the shared core's ids: see `crates/pi-client-core/src/message_id.rs`. */
export function isMessageId(value: unknown): value is string {
  return typeof value === "string" && /^m-[0-9a-f]{32}$/.test(value);
}
