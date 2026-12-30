import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { PhoneAccessStatus } from "../../contracts/desktop-state";
import type {
  PhoneRecord,
  RelayStatus,
} from "../../../../crates/pi-remote-node/generated/pi-remote-node";
import { LIMIT_PUSH_THREAD, type PhonePush } from "../platform/thread-notifier";
import type { PhoneBadgeUpdate } from "./phone-badge";
import type { BridgeToMain } from "./bridge-messages";
import type { BridgeProcess } from "./bridge-process";
import type { RemoteIdentity } from "./remote-identity";
import { decodeRemotePhonesFile, type RemotePhonesFile } from "./remote-phones-file";

const RELAY_STATUS_TO_PHONE_ACCESS: Record<`${RelayStatus}`, PhoneAccessStatus> = {
  connecting: "connecting",
  connected: "connected",
  reconnecting: "reconnecting",
  unreachable: "unreachable",
  outdated: "outdated",
};

/** A limit warns once, so its push waits this long for the relay instead of getting lost. */
const HELD_PUSH_MAX_AGE_MS = 5 * 60_000;

/** The phone records main shows, and whether the paired phone's session is connected. */
export interface ShownPhones {
  readonly phone?: PhoneRecord;
  readonly awaiting?: PhoneRecord;
  readonly connected: boolean;
}

export interface RemoteBridgeSettings {
  readonly enabled: boolean;
  readonly relayUrl: string;
}

export interface RemoteBridgeOwnerOptions {
  readonly platform: NodeJS.Platform;
  readonly userDataDir: string;
  readonly settings: () => RemoteBridgeSettings;
  readonly setStatus: (status: PhoneAccessStatus) => void;
  readonly launch: () => BridgeProcess;
  readonly loadIdentity: (userDataDir: string) => Promise<RemoteIdentity>;
  /** The saved phones, or undefined when none were saved. Throws when they cannot be read. */
  readonly loadPhones: (userDataDir: string) => Promise<RemotePhonesFile | undefined>;
  readonly savePhones: (userDataDir: string, file: RemotePhonesFile) => Promise<void>;
  /** The phones to show; undefined while no bridge runs. */
  readonly setPhones: (phones: ShownPhones | undefined) => void;
  /** Test only: how long a pairing secret is valid. */
  readonly pairingTtlMs?: number;
  /** Reports each start or stop problem, such as an unreadable identity. */
  readonly log?: (message: string, error?: unknown) => void;
  /** The phone's connection and its messages; `disconnected` also follows a stop or a crash. */
  readonly phone?: {
    connected(version: number | undefined): void;
    disconnected(): void;
    received(message: Message): void;
  };
}

/** The thread notifier's phone sink: pushes through the running bridge, if any. */
export function phonePushSink(
  owner: () => RemoteBridgeOwner | undefined,
): (push: PhonePush) => void {
  return (push) => owner()?.pushToPhone(push);
}

/**
 * Runs the remote bridge utility process only while phone access is on. It saves the bridge's
 * phones before showing them, restarts the process when the relay URL changes, shows a crash as
 * "stopped" and never restarts the process by itself.
 */
export class RemoteBridgeOwner {
  private child: BridgeProcess | undefined;
  private starting = false;
  /** True after a crash until the switch goes off, so the crash is not restarted. */
  private stopped = false;
  private disposed = false;
  private phoneConnected = false;
  private badgeCount: number | undefined;
  /** The bridge drops a push while its relay connection is not ready. */
  private relayReady = false;
  private heldLimitPushes: { readonly push: PhonePush; readonly at: number }[] = [];
  private runningRelayUrl: string | undefined;
  private records: { phone?: PhoneRecord; awaiting?: PhoneRecord } | undefined;
  private saveQueue: Promise<void> = Promise.resolve();
  private pairing: {
    resolve: (code: { payload: string; expiresInMs: number; phoneId: string }) => void;
    reject: (error: Error) => void;
  }[] = [];

  constructor(private readonly options: RemoteBridgeOwnerOptions) {}

  /** Call after the store's phone access setting may have changed, and once at launch. */
  sync(): void {
    if (this.disposed || this.options.platform !== "darwin") return;
    const { enabled, relayUrl } = this.options.settings();
    if (enabled && this.child && this.runningRelayUrl !== relayUrl) {
      this.endChild();
      this.options.setStatus("connecting");
      if (!this.starting && !this.child) {
        this.start().catch((error: unknown) => this.options.log?.("[remote-bridge] start", error));
      }
    } else if (enabled && !this.child && !this.starting && !this.stopped) {
      this.start().catch((error: unknown) => this.options.log?.("[remote-bridge] start", error));
    } else if (!enabled) {
      this.stopped = false;
      this.stop();
    }
  }

  get pid(): number | undefined {
    return this.child?.pid;
  }

  get connectedPhone(): boolean {
    return this.phoneConnected;
  }

  /** Forwards wake from sleep. */
  resume(): void {
    this.child?.postMessage({ type: "input", input: { type: "resume" } });
  }

  /** Sends one message to the connected phone through the bridge. */
  sendToPhone(message: Message): void {
    this.child?.postMessage({
      type: "input",
      input: { type: "send", content: { message: JSON.stringify(message) } },
    });
  }

  confirmPhone(key: string): void {
    // The bridge pushes to the phone confirmed last, so an older push would reach the wrong one.
    this.heldLimitPushes = [];
    this.child?.postMessage({
      type: "input",
      input: { type: "confirm", content: { device: key } },
    });
  }

  /** Asks the bridge to push a notification for the thread to the confirmed phone. */
  pushToPhone(push: PhonePush): void {
    if (push.thread === LIMIT_PUSH_THREAD && !this.relayReady) {
      if (this.options.settings().enabled) this.heldLimitPushes.push({ push, at: Date.now() });
      return;
    }
    const { thread, title, body, quick } = push;
    this.child?.postMessage({
      type: "input",
      input: {
        type: "push",
        content: {
          thread,
          title,
          body,
          ...(quick ? { quick: { ...quick, options: [...quick.options] } } : {}),
        },
      },
    });
  }

  /** Tells the bridge the waiting count and the threads that stopped waiting. */
  setBadge({ count, done }: PhoneBadgeUpdate): void {
    this.badgeCount = count;
    this.child?.postMessage({
      type: "input",
      input: { type: "badge", content: { count, done: [...done] } },
    });
  }

  revokePhone(key: string): void {
    this.child?.postMessage({ type: "input", input: { type: "revoke", content: { device: key } } });
  }

  createPairing(): Promise<{ payload: string; expiresInMs: number; phoneId: string }> {
    const child = this.child;
    if (!child) return Promise.reject(new Error("The remote bridge is not running"));
    return new Promise((resolve, reject) => {
      this.pairing.push({ resolve, reject });
      child.postMessage({ type: "input", input: { type: "create_pairing" } });
    });
  }

  cancelPairing(phoneId: string): void {
    this.child?.postMessage({
      type: "input",
      input: { type: "cancel_pairing", content: { phone: phoneId } },
    });
  }

  private async start(): Promise<void> {
    this.starting = true;
    try {
      const identity = await this.options.loadIdentity(this.options.userDataDir);
      let phones: RemotePhonesFile | undefined;
      try {
        await this.saveQueue;
        phones = await this.options.loadPhones(this.options.userDataDir);
      } catch (error) {
        this.options.log?.("[remote-bridge] saved phones cannot be read", error);
        this.stopped = true;
        this.options.setStatus("unreadable");
        return;
      }
      if (this.disposed || !this.options.settings().enabled) return;
      const { relayUrl } = this.options.settings();
      this.runningRelayUrl = relayUrl;
      this.records = { phone: phones?.saved.phone, awaiting: phones?.saved.awaiting };
      const child = this.options.launch();
      this.child = child;
      child.onMessage((output) => this.onOutput(child, output));
      child.onExit(() => this.onExit(child));
      child.postMessage({
        type: "start",
        config: {
          relay_url: relayUrl,
          noise_key: identity.noiseKey,
          relay_key: identity.relayKey,
          ...(phones === undefined ? {} : { saved: JSON.stringify(phones.saved) }),
          ...(this.options.pairingTtlMs === undefined
            ? {}
            : { pairing_ttl_ms: this.options.pairingTtlMs }),
        },
      });
      if (this.badgeCount !== undefined) {
        child.postMessage({
          type: "input",
          input: { type: "badge", content: { count: this.badgeCount, done: [] } },
        });
      }
      this.publishPhones();
      this.options.setStatus("connecting");
    } catch (error) {
      this.options.log?.("[remote-bridge] could not start", error);
      this.stopped = true;
      this.options.setStatus("stopped");
    } finally {
      this.starting = false;
    }
  }

  private onOutput(child: BridgeProcess, output: BridgeToMain): void {
    if (child !== this.child) return;
    switch (output.type) {
      case "status":
        this.options.setStatus(RELAY_STATUS_TO_PHONE_ACCESS[output.content.status]);
        this.relayReady =
          output.content.status === "connected" || output.content.status === "outdated";
        if (this.relayReady) this.sendHeldLimitPushes();
        return;
      case "phone":
        this.setPhoneConnected(output.content.connected, output.content.version);
        return;
      case "saved":
        this.save(child, output.content.saved);
        return;
      case "pairing":
        this.pairing.shift()?.resolve({
          payload: output.content.payload,
          expiresInMs: output.content.expires_in_ms,
          phoneId: output.content.phone_id,
        });
        return;
      case "received":
        this.receive(output.content.message);
        return;
    }
  }

  private sendHeldLimitPushes(): void {
    for (const { push, at } of this.heldLimitPushes.splice(0)) {
      if (Date.now() - at <= HELD_PUSH_MAX_AGE_MS) this.pushToPhone(push);
    }
  }

  /** Writes the bridge's saved phones, and shows them only once they are on disk. */
  private save(child: BridgeProcess, saved: string): void {
    let file: RemotePhonesFile;
    try {
      file = decodeRemotePhonesFile({ version: 1, saved: JSON.parse(saved) as unknown });
    } catch (error) {
      this.options.log?.("[remote-bridge] the bridge sent unusable saved phones", error);
      return;
    }
    this.saveQueue = this.saveQueue.then(async () => {
      try {
        await this.options.savePhones(this.options.userDataDir, file);
      } catch (error) {
        this.options.log?.("[remote-bridge] saved phones could not be written", error);
        return;
      }
      if (child !== this.child) return;
      this.records = { phone: file.saved.phone, awaiting: file.saved.awaiting };
      this.publishPhones();
    });
  }

  private publishPhones(): void {
    this.options.setPhones(
      this.records === undefined ? undefined : { ...this.records, connected: this.phoneConnected },
    );
  }

  private setPhoneConnected(connected: boolean, version?: number): void {
    this.phoneConnected = connected;
    this.publishPhones();
    if (connected) this.options.phone?.connected(version);
    else this.options.phone?.disconnected();
  }

  private receive(text: string): void {
    let message: Message;
    try {
      message = JSON.parse(text) as Message;
    } catch (error) {
      this.options.log?.("[remote-bridge] unreadable message from the phone", error);
      return;
    }
    this.options.phone?.received(message);
  }

  private onExit(child: BridgeProcess): void {
    if (child !== this.child) return;
    this.child = undefined;
    this.stopped = true;
    this.clearPhones();
    this.rejectPairings();
    this.options.setStatus("stopped");
  }

  /** Ends the process without a status change, for app quit. */
  dispose(): void {
    this.disposed = true;
    this.endChild();
  }

  private stop(): void {
    this.heldLimitPushes = [];
    this.endChild();
    this.options.setStatus("off");
  }

  /** Kills the process and forgets its phones, without a status change. */
  private endChild(): void {
    const child = this.child;
    this.child = undefined;
    this.clearPhones();
    this.rejectPairings();
    child?.kill();
  }

  private clearPhones(): void {
    this.relayReady = false;
    if (this.phoneConnected) {
      this.phoneConnected = false;
      this.options.phone?.disconnected();
    }
    this.records = undefined;
    this.publishPhones();
  }

  private rejectPairings(): void {
    for (const waiting of this.pairing.splice(0)) {
      waiting.reject(new Error("The remote bridge stopped"));
    }
  }
}
