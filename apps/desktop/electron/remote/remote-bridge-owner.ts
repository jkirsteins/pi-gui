import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { PhoneAccessStatus } from "../../contracts/desktop-state";
import type { RelayStatus } from "../../../../crates/pi-remote-node/generated/pi-remote-node";
import type { BridgeToMain } from "./bridge-messages";
import type { BridgeProcess } from "./bridge-process";
import type { RemoteIdentity } from "./remote-identity";

const RELAY_STATUS_TO_PHONE_ACCESS: Record<`${RelayStatus}`, PhoneAccessStatus> = {
  connecting: "connecting",
  connected: "connected",
  reconnecting: "reconnecting",
};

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
  /** Reports each start or stop problem, such as an unreadable identity. */
  readonly log?: (message: string, error?: unknown) => void;
  /** The phone's connection and its messages; `disconnected` also follows a stop or a crash. */
  readonly phone?: {
    connected(): void;
    disconnected(): void;
    received(message: Message): void;
  };
}

/**
 * Runs the remote bridge utility process only while phone access is on. It keeps the device
 * registry in memory, shows a crash as "stopped" and never restarts the process by itself.
 */
export class RemoteBridgeOwner {
  private child: BridgeProcess | undefined;
  private starting = false;
  /** True after a crash until the switch goes off, so the crash is not restarted. */
  private stopped = false;
  private disposed = false;
  private phoneConnected = false;
  private registry: string | undefined;
  private pairing: { resolve: (payload: string) => void; reject: (error: Error) => void }[] = [];

  constructor(private readonly options: RemoteBridgeOwnerOptions) {}

  /** Call after the store's phone access setting may have changed, and once at launch. */
  sync(): void {
    if (this.disposed || this.options.platform !== "darwin") return;
    const { enabled } = this.options.settings();
    if (enabled && !this.child && !this.starting && !this.stopped) {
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

  createPairing(): Promise<string> {
    const child = this.child;
    if (!child) return Promise.reject(new Error("The remote bridge is not running"));
    return new Promise((resolve, reject) => {
      this.pairing.push({ resolve, reject });
      child.postMessage({ type: "input", input: { type: "create_pairing" } });
    });
  }

  private async start(): Promise<void> {
    this.starting = true;
    try {
      const { relayUrl } = this.options.settings();
      const identity = await this.options.loadIdentity(this.options.userDataDir);
      if (this.disposed || !this.options.settings().enabled) return;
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
          ...(this.registry === undefined ? {} : { registry: this.registry }),
        },
      });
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
        return;
      case "phone":
        this.setPhoneConnected(output.content.connected);
        return;
      case "registry":
        this.registry = output.content.registry;
        return;
      case "pairing":
        this.pairing.shift()?.resolve(output.content.payload);
        return;
      case "received":
        this.receive(output.content.message);
        return;
    }
  }

  private setPhoneConnected(connected: boolean): void {
    this.phoneConnected = connected;
    if (connected) this.options.phone?.connected();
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
    if (this.phoneConnected) this.setPhoneConnected(false);
    this.rejectPairings();
    this.stopped = true;
    this.options.setStatus("stopped");
  }

  /** Ends the process without a status change, for app quit. */
  dispose(): void {
    this.disposed = true;
    if (this.phoneConnected) this.setPhoneConnected(false);
    this.rejectPairings();
    const child = this.child;
    this.child = undefined;
    child?.kill();
  }

  private stop(): void {
    const child = this.child;
    this.child = undefined;
    if (this.phoneConnected) this.setPhoneConnected(false);
    this.rejectPairings();
    child?.kill();
    this.options.setStatus("off");
  }

  private rejectPairings(): void {
    for (const waiting of this.pairing.splice(0)) {
      waiting.reject(new Error("The remote bridge stopped"));
    }
  }
}
