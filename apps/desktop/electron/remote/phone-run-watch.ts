import {
  RunState,
  type Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState } from "../../contracts/desktop-state";
import {
  scriptRunEndLabel,
  type ScriptRunOutputChunk,
  type ScriptRunOutputSnapshot,
  type ScriptRunRecord,
} from "../../contracts/project-runs";
import { MAX_PLAINTEXT_BYTES, messageBytes } from "./phone-projection";
import { cutChars } from "./phone-questions";

export interface PhoneRunHost {
  snapshot(): DesktopAppState;
  subscribe(listener: (state: DesktopAppState) => void): () => void;
  runOutput(runId: string): Promise<ScriptRunOutputSnapshot>;
  subscribeToOutput(listener: (chunk: ScriptRunOutputChunk) => void): () => void;
}

export interface RunWatchClock {
  readonly now: () => number;
  readonly setTimer: (callback: () => void, ms: number) => unknown;
  readonly clearTimer: (handle: unknown) => void;
}

export const RUN_OUTPUT_INTERVAL_MS = 250;
const NAME_MAX_CHARS = 120;
const COMMAND_MAX_CHARS = 200;

const RUN_STATE: Record<ScriptRunRecord["state"], RunState> = {
  running: RunState.Running,
  succeeded: RunState.Succeeded,
  failed: RunState.Failed,
  stopped: RunState.Stopped,
};

type Header = Omit<Extract<Message, { type: "run_output" }>["content"], "text" | "replace">;

function headerOf(record: ScriptRunRecord): Header {
  const ended = scriptRunEndLabel(record);
  return {
    run: record.id,
    name: cutChars(record.scriptName, NAME_MAX_CHARS),
    command: cutChars(record.argv.join(" "), COMMAND_MAX_CHARS),
    state: RUN_STATE[record.state],
    ...(ended !== undefined ? { ended } : {}),
  };
}

function outputMessage(header: Header, text: string, replace: boolean): Message {
  return { type: "run_output", content: { ...header, text, replace } };
}

/** The longest end of `text`, cut at a whole character, whose message fits one frame. */
function fittingEnd(header: Header, text: string): string {
  const fits = (start: number) =>
    messageBytes(outputMessage(header, text.slice(start), true)) <= MAX_PLAINTEXT_BYTES;
  const aligned = (start: number) => {
    const code = text.charCodeAt(start);
    return start < text.length && code >= 0xdc00 && code <= 0xdfff ? start + 1 : start;
  };
  if (fits(0)) return text;
  let low = 0;
  let high = text.length;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (fits(aligned(middle))) high = middle;
    else low = middle;
  }
  return text.slice(aligned(high));
}

interface Watching {
  readonly run: string;
  readonly unsubscribers: (() => void)[];
  held: ScriptRunOutputChunk[] | undefined;
  sent: number;
  pending: string;
  lastHeader: string | undefined;
  replaceNext: boolean;
  headerChanged: boolean;
  timer: unknown;
}

/** Follows one run for the phone: its header and output, each piece once and paced. */
export class PhoneRunWatch {
  private current: Watching | undefined;
  private disposed = false;
  private lastSentAt: number | undefined;

  constructor(
    private readonly host: PhoneRunHost,
    private readonly send: (message: Message) => void,
    private readonly clock: RunWatchClock,
  ) {}

  watch(run: string | undefined): void {
    this.end();
    if (this.disposed || run === undefined) return;
    if (!this.record(run)) {
      this.send({ type: "run_missing", content: { run } });
      return;
    }
    const watching: Watching = {
      run,
      unsubscribers: [],
      held: [],
      sent: 0,
      pending: "",
      lastHeader: undefined,
      replaceNext: false,
      headerChanged: false,
      timer: undefined,
    };
    this.current = watching;
    watching.unsubscribers.push(
      this.host.subscribeToOutput((chunk) => {
        if (this.current !== watching || chunk.runId !== run) return;
        if (watching.held) watching.held.push(chunk);
        else this.take(watching, chunk);
      }),
      this.host.subscribe(() => this.onState(watching)),
    );
    this.host.runOutput(run).then(
      (snapshot) => {
        if (this.current !== watching) return;
        this.firstOutput(watching, snapshot);
      },
      (error: unknown) => {
        console.error("[phone] run output failed", error);
        if (this.current === watching) this.end();
      },
    );
  }

  dispose(): void {
    this.disposed = true;
    this.end();
  }

  private record(run: string): ScriptRunRecord | undefined {
    return this.host.snapshot().scriptRuns.find((entry) => entry.id === run);
  }

  private end(): void {
    const watching = this.current;
    if (!watching) return;
    this.current = undefined;
    for (const unsubscribe of watching.unsubscribers) unsubscribe();
    if (watching.timer !== undefined) this.clock.clearTimer(watching.timer);
  }

  private firstOutput(watching: Watching, snapshot: ScriptRunOutputSnapshot): void {
    const record = this.record(watching.run);
    if (!record) {
      this.missing(watching);
      return;
    }
    const held = watching.held ?? [];
    watching.held = undefined;
    watching.pending = snapshot.text;
    watching.replaceNext = true;
    watching.sent = snapshot.end;
    this.schedule(watching);
    for (const chunk of held) this.take(watching, chunk);
  }

  private take(watching: Watching, chunk: ScriptRunOutputChunk): void {
    if (chunk.start + chunk.data.length <= watching.sent) return;
    watching.pending += chunk.data.slice(Math.max(0, watching.sent - chunk.start));
    watching.sent = chunk.start + chunk.data.length;
    this.schedule(watching);
  }

  private onState(watching: Watching): void {
    if (this.current !== watching) return;
    const record = this.record(watching.run);
    if (!record) {
      this.missing(watching);
      return;
    }
    if (watching.held) return;
    if (JSON.stringify(headerOf(record)) !== watching.lastHeader) {
      watching.headerChanged = true;
      this.schedule(watching);
    }
  }

  private missing(watching: Watching): void {
    this.end();
    this.send({ type: "run_missing", content: { run: watching.run } });
  }

  private schedule(watching: Watching): void {
    if (watching.held || watching.timer !== undefined) return;
    const due = (this.lastSentAt ?? -Infinity) + RUN_OUTPUT_INTERVAL_MS;
    const wait = due - this.clock.now();
    if (wait <= 0) {
      this.flush(watching);
      return;
    }
    watching.timer = this.clock.setTimer(() => {
      watching.timer = undefined;
      if (this.current === watching) this.flush(watching);
    }, wait);
  }

  private flush(watching: Watching): void {
    const record = this.record(watching.run);
    if (!record) {
      this.missing(watching);
      return;
    }
    const header = headerOf(record);
    const text = watching.pending;
    watching.pending = "";
    if (watching.replaceNext) {
      watching.replaceNext = false;
      this.transmit(watching, header, fittingEnd(header, text), true);
    } else if (messageBytes(outputMessage(header, text, false)) <= MAX_PLAINTEXT_BYTES) {
      this.transmit(watching, header, text, false);
    } else {
      this.transmit(watching, header, fittingEnd(header, text), true);
    }
  }

  private transmit(watching: Watching, header: Header, text: string, replace: boolean): void {
    watching.lastHeader = JSON.stringify(header);
    watching.headerChanged = false;
    this.lastSentAt = this.clock.now();
    this.send(outputMessage(header, text, replace));
  }
}
