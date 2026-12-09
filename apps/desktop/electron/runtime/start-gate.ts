import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { START_GATE_ENV } from "./runtime-config";

/**
 * Test control: while the file named by the start gate variable exists, a runtime does not
 * report ready. It is honoured only in test mode, and is checked at every start.
 */
export async function waitForStartGate(options: {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly testMode: boolean;
  readonly exists?: (file: string) => boolean;
  readonly pause?: () => Promise<void>;
}): Promise<void> {
  const gate = options.env[START_GATE_ENV];
  if (!options.testMode || !gate) return;
  const exists = options.exists ?? existsSync;
  const pause = options.pause ?? (() => sleep(50));
  while (exists(gate)) await pause();
}
