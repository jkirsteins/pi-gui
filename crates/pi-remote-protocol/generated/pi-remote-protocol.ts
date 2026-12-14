/** An inclusive range of protocol versions a peer supports. */
export interface VersionRange {
	min: number;
	max: number;
}

/** The payload of the first handshake message, sent by the phone. */
export interface Hello {
	versions: VersionRange;
	pairing_secret?: string;
}

/** The payload of the desktop's handshake reply. */
export type HelloReply = 
	| { type: "accepted", content: {
	version: number;
}}
	| { type: "incompatible", content: {
	versions: VersionRange;
}}
	| { type: "refused", content?: undefined };

/** A message sent through an open session. */
export type Message = 
	| { type: "presence", content: {
	online: boolean;
}}
	| { type: "state_snapshot", content: {
	seq: number;
}}
	| { type: "state_change", content: {
	seq: number;
}}
	| { type: "command", content: {
	id: string;
}}
	| { type: "command_result", content: {
	id: string;
	ok: boolean;
}}
	| { type: "push_registration", content: {
	token: string;
}};

