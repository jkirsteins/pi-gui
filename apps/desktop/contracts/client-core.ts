import { ClientCore, initSync } from "../../../crates/pi-client-wasm/pkg/pi_client_wasm.js";
import { bytes } from "../../../crates/pi-client-wasm/pkg/pi_client_wasm_bytes.js";

initSync({ module: bytes });

/** The one client core of this window. */
export const windowCore = new ClientCore();
