/** What main gives the bridge at start. Keys are unpadded base64url. */
export interface BridgeConfig {
	/** The URL of the relay. */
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
	/** The phone's Noise public key, unpadded base64url. */
	key: string;
	/** The phone's display name, when it sent one. */
	name?: string;
	/** When the phone paired, in milliseconds since 1970. */
	paired_at_ms: number;
	/** When the phone was last connected, in milliseconds since 1970. */
	last_seen_ms: number;
	/** The phone's relay id, derived from its pairing secret. None for older records. */
	relay_id?: string;
	/** The phone's APNs device token, lowercase hex, when it sent one. */
	push_token?: string;
}

/** The card a push can answer: the thread that owns it, its request id and its options. */
export interface PushQuickAnswer {
	/** The owner thread id. */
	thread: string;
	/** The request id of the card. */
	card: string;
	/** The options, in order. */
	options: string[];
}

/** An event for the bridge. */
export type BridgeInput = 
	/** Start the bridge. */
	| { type: "start", content?: undefined }
	/** The WebSocket opened. */
	| { type: "opened", content: {
	/** The conn. */
	conn: number;
}}
	/** A text frame arrived. */
	| { type: "text", content: {
	/** The conn. */
	conn: number;
	/** The text. */
	text: string;
}}
	/** A binary frame arrived. */
	| { type: "binary", content: {
	/** The conn. */
	conn: number;
	/** The frame, as base64. */
	bytes: string;
}}
	/** The WebSocket closed. */
	| { type: "closed", content: {
	/** The conn. */
	conn: number;
	/** The code. */
	code: number;
}}
	/** A timer fired. */
	| { type: "timer", content: {
	/** The id of the timer. */
	id: number;
}}
	/** The computer woke up. */
	| { type: "resume", content?: undefined }
	/** The JSON of a `pi_remote_protocol::Message`. */
	| { type: "send", content: {
	/** The JSON of the message. */
	message: string;
}}
	/** Create a pairing code. */
	| { type: "create_pairing", content?: undefined }
	/** Cancel a pairing code. */
	| { type: "cancel_pairing", content: {
	/** The phone id of a pairing code to cancel. */
	phone: string;
}}
	/** Confirm a phone that waits for approval. */
	| { type: "confirm", content: {
	/** The key of the phone. */
	device: string;
}}
	/** Revoke a phone. */
	| { type: "revoke", content: {
	/** The key of the phone. */
	device: string;
}}
	/** Ask the relay to push a notification for a thread to the confirmed phone. */
	| { type: "push", content: {
	/** The thread id. */
	thread: string;
	/** The notification title. */
	title: string;
	/** The notification body. */
	body: string;
	/** The card the notification can answer, if any. */
	quick?: PushQuickAnswer;
}}
	/** Tell the bridge the current badge count and the threads that stopped waiting. */
	| { type: "badge", content: {
	/** The number of threads waiting for the user. */
	count: number;
	/** The ids of threads that stopped waiting, to dismiss from the phone. */
	done: string[];
}};

/** What the bridge wants done. The first five are for the JS shell, the rest go to main. */
export type BridgeOutput = 
	/** Open a WebSocket to the URL. */
	| { type: "connect", content: {
	/** The conn. */
	conn: number;
	/** The url. */
	url: string;
}}
	/** Send a text frame. */
	| { type: "send_text", content: {
	/** The conn. */
	conn: number;
	/** The text. */
	text: string;
}}
	/** Send a binary frame. */
	| { type: "send_binary", content: {
	/** The conn. */
	conn: number;
	/** The frame, as base64. */
	bytes: string;
}}
	/** Close the WebSocket. */
	| { type: "close", content: {
	/** The conn. */
	conn: number;
}}
	/** Start a timer. */
	| { type: "timer", content: {
	/** The id of the timer. */
	id: number;
	/** The delay in milliseconds. */
	ms: number;
}}
	/** The relay status changed. */
	| { type: "status", content: {
	/** The status. */
	status: RelayStatus;
}}
	/** The phone connected or left. */
	| { type: "phone", content: {
	/** Whether connected. */
	connected: boolean;
	/** The protocol version of the phone's session; set only while connected. */
	version?: number;
}}
	/** The JSON of the decrypted `pi_remote_protocol::Message`. */
	| { type: "received", content: {
	/** The JSON of the message. */
	message: string;
}}
	/** The JSON of the bridge's `SavedPhones`, sent each time it changes. */
	| { type: "saved", content: {
	/** The JSON of the saved phones. */
	saved: string;
}}
	/** The `PIR:...` pairing text, the milliseconds until its secret expires and its phone id. */
	| { type: "pairing", content: {
	/** The pairing text. */
	payload: string;
	/** The milliseconds until the pairing secret expires. */
	expires_in_ms: number;
	/** The phone id of the secret. */
	phone_id: string;
}};

/** How far the relay connection has got. */
export enum RelayStatus {
	/** The bridge is connecting to the relay. */
	Connecting = "connecting",
	/** The bridge is connected to the relay. */
	Connected = "connected",
	/** The bridge lost the relay and tries again. */
	Reconnecting = "reconnecting",
	/** The relay could not be reached. */
	Unreachable = "unreachable",
	/** Signed in to a relay that reports no handover `version`. */
	Outdated = "outdated",
}

