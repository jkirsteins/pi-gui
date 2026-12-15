/** What main gives the bridge at start. Keys are unpadded base64url. */
export interface BridgeConfig {
	relay_url: string;
	/** The 32-byte X25519 private key. */
	noise_key: string;
	/** The 32-byte Ed25519 seed. */
	relay_key: string;
	/** A `DeviceRegistry` as JSON. None means an empty registry. */
	registry?: string;
}

/** An event for the bridge. */
export type BridgeInput = 
	| { type: "start", content?: undefined }
	| { type: "opened", content: {
	conn: number;
}}
	| { type: "text", content: {
	conn: number;
	text: string;
}}
	| { type: "binary", content: {
	conn: number;
	bytes: string;
}}
	| { type: "closed", content: {
	conn: number;
	code: number;
}}
	| { type: "timer", content: {
	id: number;
}}
	| { type: "resume", content?: undefined }
	/** The JSON of a `pi_remote_protocol::Message`. */
	| { type: "send", content: {
	message: string;
}}
	| { type: "create_pairing", content?: undefined };

/** What the bridge wants done. The first five are for the JS shell, the rest go to main. */
export type BridgeOutput = 
	| { type: "connect", content: {
	conn: number;
	url: string;
}}
	| { type: "send_text", content: {
	conn: number;
	text: string;
}}
	| { type: "send_binary", content: {
	conn: number;
	bytes: string;
}}
	| { type: "close", content: {
	conn: number;
}}
	| { type: "timer", content: {
	id: number;
	ms: number;
}}
	| { type: "status", content: {
	status: RelayStatus;
}}
	| { type: "phone", content: {
	connected: boolean;
}}
	/** The JSON of the decrypted `pi_remote_protocol::Message`. */
	| { type: "received", content: {
	message: string;
}}
	| { type: "registry", content: {
	registry: string;
}}
	/** The `PIR:...` pairing text. */
	| { type: "pairing", content: {
	payload: string;
}};

/** How far the relay connection has got. */
export enum RelayStatus {
	Connecting = "connecting",
	Connected = "connected",
	Reconnecting = "reconnecting",
}

