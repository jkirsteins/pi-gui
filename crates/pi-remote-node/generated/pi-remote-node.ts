/** What main gives the bridge at start. Keys are unpadded base64url. */
export interface BridgeConfig {
	relay_url: string;
	/** The 32-byte X25519 private key. */
	noise_key: string;
	/** The 32-byte Ed25519 seed. */
	relay_key: string;
	/** The bridge's saved phones (`SavedPhones`) as JSON. None means none. */
	saved?: string;
	/** How long a pairing secret is valid. None means 300000. */
	pairing_ttl_ms?: number;
}

/** A paired phone, or one that awaits confirmation. `key` is its Noise public key, unpadded base64url. */
export interface PhoneRecord {
	key: string;
	name?: string;
	paired_at_ms: number;
	last_seen_ms: number;
	/** The phone's relay id, derived from its pairing secret. None for older records. */
	relay_id?: string;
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
	| { type: "create_pairing", content?: undefined }
	| { type: "cancel_pairing", content: {
	/** The phone id of a pairing code to cancel. */
	phone: string;
}}
	| { type: "confirm", content: {
	device: string;
}}
	| { type: "revoke", content: {
	device: string;
}};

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
	/** The JSON of the bridge's `SavedPhones`, sent each time it changes. */
	| { type: "saved", content: {
	saved: string;
}}
	/** The `PIR:...` pairing text, the milliseconds until its secret expires and its phone id. */
	| { type: "pairing", content: {
	payload: string;
	expires_in_ms: number;
	/** The phone id of the secret. */
	phone_id: string;
}};

/** How far the relay connection has got. */
export enum RelayStatus {
	Connecting = "connecting",
	Connected = "connected",
	Reconnecting = "reconnecting",
	Unreachable = "unreachable",
	/** Signed in to a relay that reports no handover `version`. */
	Outdated = "outdated",
}

