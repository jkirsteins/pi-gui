import { appendFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Test extension: blocks its own event loop on every thread start, to show that main stays free. */
export default function blockOnNewThread(pi: ExtensionAPI): void {
  pi.on("session_start", (event) => {
    const blockedMs = Number(process.env.PI_GUI_BLOCK_EXTENSION_MS ?? 1000);
    const until = Date.now() + blockedMs;
    while (Date.now() < until) {
      // busy wait
    }
    const out = process.env.PI_GUI_LAG_WORKLOAD_OUT;
    if (out) {
      const line = { pid: process.pid, reason: event.reason, blockedMs, at: Date.now() };
      appendFileSync(join(out, "block-on-new-thread.log"), `${JSON.stringify(line)}\n`);
    }
  });
}
