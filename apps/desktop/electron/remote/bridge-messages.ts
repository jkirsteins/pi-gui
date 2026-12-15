import type {
  BridgeConfig,
  BridgeInput,
  BridgeOutput,
} from "../../../../crates/pi-remote-node/generated/pi-remote-node";

/** What main posts to the bridge utility process. */
export type BridgeInbound =
  | { readonly type: "start"; readonly config: BridgeConfig }
  | { readonly type: "input"; readonly input: BridgeInput };

/** The bridge outputs that go to main; the others stay between the Rust bridge and its socket. */
export type BridgeToMain = Extract<
  BridgeOutput,
  { type: "status" | "phone" | "received" | "registry" | "pairing" }
>;

export function isBridgeToMain(output: BridgeOutput): output is BridgeToMain {
  return (
    output.type === "status" ||
    output.type === "phone" ||
    output.type === "received" ||
    output.type === "registry" ||
    output.type === "pairing"
  );
}
