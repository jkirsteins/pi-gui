/** An inclusive range of protocol versions a peer supports. */
export interface VersionRange {
	min: number;
	max: number;
}

/** The payload of the first handshake message, sent by the phone. */
export interface Hello {
	versions: VersionRange;
	pairing_secret?: string;
	name?: string;
}

/** A project that groups threads. */
export interface Project {
	id: string;
	name: string;
}

/** The run state of a thread. */
export enum ThreadStatus {
	Idle = "idle",
	Running = "running",
	Failed = "failed",
}

/** One row of the thread list. */
export interface ThreadSummary {
	id: string;
	project_id: string;
	title: string;
	status: ThreadStatus;
	stage?: string;
	backlog_task?: string;
	needs_you: boolean;
}

/** Who wrote a transcript entry. */
export enum EntryKind {
	User = "user",
	Assistant = "assistant",
	Tool = "tool",
}

/** One numbered entry of a thread transcript. */
export interface TranscriptEntry {
	index: number;
	kind: EntryKind;
	text: string;
	streaming: boolean;
}

/** A run of transcript entries; `entries[i].index == start + i`. */
export interface TranscriptPage {
	thread: string;
	start: number;
	entries: TranscriptEntry[];
}

/** A numbered change that applies to the push numbered `base`. */
export interface StateChange {
	seq: number;
	base: number;
	projects?: Project[];
	threads?: ThreadSummary[];
	removed_threads?: string[];
	thread_order?: string[];
	transcript?: TranscriptPage;
}

/** The full projection, sent for every `subscribe`. */
export interface StateSnapshot {
	seq: number;
	projects: Project[];
	threads: ThreadSummary[];
	transcript?: TranscriptPage;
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
	| { type: "subscribe", content: {
	thread?: string;
}}
	| { type: "state_snapshot", content: StateSnapshot }
	| { type: "state_change", content: StateChange }
	| { type: "page_request", content: {
	thread: string;
	before: number;
}}
	| { type: "transcript_page", content: TranscriptPage }
	| { type: "command", content: {
	id: string;
	thread: string;
	action: ThreadAction;
}}
	| { type: "command_result", content: {
	id: string;
	ok: boolean;
	error?: string;
}}
	| { type: "push_registration", content: {
	token: string;
}};

/** What the phone asks a thread to do. */
export type ThreadAction = 
	| { type: "send", content: {
	text: string;
}}
	| { type: "steer", content: {
	text: string;
}}
	| { type: "queue", content: {
	text: string;
}}
	| { type: "stop", content?: undefined };

