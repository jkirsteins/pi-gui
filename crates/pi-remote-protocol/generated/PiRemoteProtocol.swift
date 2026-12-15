import Foundation

/// An inclusive range of protocol versions a peer supports.
public struct VersionRange: Codable {
	public let min: UInt16
	public let max: UInt16

	public init(min: UInt16, max: UInt16) {
		self.min = min
		self.max = max
	}
}

/// The payload of the first handshake message, sent by the phone.
public struct Hello: Codable {
	public let versions: VersionRange
	public let pairing_secret: String?
	public let name: String?

	public init(versions: VersionRange, pairing_secret: String?, name: String?) {
		self.versions = versions
		self.pairing_secret = pairing_secret
		self.name = name
	}
}

/// A project that groups threads.
public struct Project: Codable {
	public let id: String
	public let name: String

	public init(id: String, name: String) {
		self.id = id
		self.name = name
	}
}

/// The run state of a thread.
public enum ThreadStatus: String, Codable {
	case idle
	case running
	case failed
}

/// One row of the thread list.
public struct ThreadSummary: Codable {
	public let id: String
	public let project_id: String
	public let title: String
	public let status: ThreadStatus
	public let stage: String?
	public let backlog_task: String?
	public let needs_you: Bool

	public init(id: String, project_id: String, title: String, status: ThreadStatus, stage: String?, backlog_task: String?, needs_you: Bool) {
		self.id = id
		self.project_id = project_id
		self.title = title
		self.status = status
		self.stage = stage
		self.backlog_task = backlog_task
		self.needs_you = needs_you
	}
}

/// Who wrote a transcript entry.
public enum EntryKind: String, Codable {
	case user
	case assistant
	case tool
}

/// One numbered entry of a thread transcript.
public struct TranscriptEntry: Codable {
	public let index: UInt32
	public let kind: EntryKind
	public let text: String
	public let streaming: Bool

	public init(index: UInt32, kind: EntryKind, text: String, streaming: Bool) {
		self.index = index
		self.kind = kind
		self.text = text
		self.streaming = streaming
	}
}

/// A run of transcript entries; `entries[i].index == start + i`.
public struct TranscriptPage: Codable {
	public let thread: String
	public let start: UInt32
	public let entries: [TranscriptEntry]

	public init(thread: String, start: UInt32, entries: [TranscriptEntry]) {
		self.thread = thread
		self.start = start
		self.entries = entries
	}
}

/// A numbered change that applies to the push numbered `base`.
public struct StateChange: Codable {
	public let seq: UInt32
	public let base: UInt32
	public let projects: [Project]?
	public let threads: [ThreadSummary]?
	public let removed_threads: [String]?
	public let thread_order: [String]?
	public let transcript: TranscriptPage?

	public init(seq: UInt32, base: UInt32, projects: [Project]?, threads: [ThreadSummary]?, removed_threads: [String]?, thread_order: [String]?, transcript: TranscriptPage?) {
		self.seq = seq
		self.base = base
		self.projects = projects
		self.threads = threads
		self.removed_threads = removed_threads
		self.thread_order = thread_order
		self.transcript = transcript
	}
}

/// The full projection, sent for every `subscribe`.
public struct StateSnapshot: Codable {
	public let seq: UInt32
	public let projects: [Project]
	public let threads: [ThreadSummary]
	public let transcript: TranscriptPage?

	public init(seq: UInt32, projects: [Project], threads: [ThreadSummary], transcript: TranscriptPage?) {
		self.seq = seq
		self.projects = projects
		self.threads = threads
		self.transcript = transcript
	}
}


/// Generated type representing the anonymous struct variant `Accepted` of the `HelloReply` Rust enum
public struct HelloReplyAcceptedInner: Codable {
	public let version: UInt16

	public init(version: UInt16) {
		self.version = version
	}
}

/// Generated type representing the anonymous struct variant `Incompatible` of the `HelloReply` Rust enum
public struct HelloReplyIncompatibleInner: Codable {
	public let versions: VersionRange

	public init(versions: VersionRange) {
		self.versions = versions
	}
}
/// The payload of the desktop's handshake reply.
public enum HelloReply: Codable {
	case accepted(HelloReplyAcceptedInner)
	case incompatible(HelloReplyIncompatibleInner)
	case refused

	enum CodingKeys: String, CodingKey, Codable {
		case accepted,
			incompatible,
			refused
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .accepted:
				if let content = try? container.decode(HelloReplyAcceptedInner.self, forKey: .content) {
					self = .accepted(content)
					return
				}
			case .incompatible:
				if let content = try? container.decode(HelloReplyIncompatibleInner.self, forKey: .content) {
					self = .incompatible(content)
					return
				}
			case .refused:
				self = .refused
				return
			}
		}
		throw DecodingError.typeMismatch(HelloReply.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for HelloReply"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .accepted(let content):
			try container.encode(CodingKeys.accepted, forKey: .type)
			try container.encode(content, forKey: .content)
		case .incompatible(let content):
			try container.encode(CodingKeys.incompatible, forKey: .type)
			try container.encode(content, forKey: .content)
		case .refused:
			try container.encode(CodingKeys.refused, forKey: .type)
		}
	}
}


/// Generated type representing the anonymous struct variant `Presence` of the `Message` Rust enum
public struct MessagePresenceInner: Codable {
	public let online: Bool

	public init(online: Bool) {
		self.online = online
	}
}

/// Generated type representing the anonymous struct variant `Subscribe` of the `Message` Rust enum
public struct MessageSubscribeInner: Codable {
	public let thread: String?

	public init(thread: String?) {
		self.thread = thread
	}
}

/// Generated type representing the anonymous struct variant `PageRequest` of the `Message` Rust enum
public struct MessagePageRequestInner: Codable {
	public let thread: String
	public let before: UInt32

	public init(thread: String, before: UInt32) {
		self.thread = thread
		self.before = before
	}
}

/// Generated type representing the anonymous struct variant `Command` of the `Message` Rust enum
public struct MessageCommandInner: Codable {
	public let id: String
	public let thread: String
	public let action: ThreadAction

	public init(id: String, thread: String, action: ThreadAction) {
		self.id = id
		self.thread = thread
		self.action = action
	}
}

/// Generated type representing the anonymous struct variant `CommandResult` of the `Message` Rust enum
public struct MessageCommandResultInner: Codable {
	public let id: String
	public let ok: Bool
	public let error: String?

	public init(id: String, ok: Bool, error: String?) {
		self.id = id
		self.ok = ok
		self.error = error
	}
}

/// Generated type representing the anonymous struct variant `PushRegistration` of the `Message` Rust enum
public struct MessagePushRegistrationInner: Codable {
	public let token: String

	public init(token: String) {
		self.token = token
	}
}
/// A message sent through an open session.
public enum Message: Codable {
	case presence(MessagePresenceInner)
	case subscribe(MessageSubscribeInner)
	case stateSnapshot(StateSnapshot)
	case stateChange(StateChange)
	case pageRequest(MessagePageRequestInner)
	case transcriptPage(TranscriptPage)
	case command(MessageCommandInner)
	case commandResult(MessageCommandResultInner)
	case pushRegistration(MessagePushRegistrationInner)

	enum CodingKeys: String, CodingKey, Codable {
		case presence,
			subscribe,
			stateSnapshot = "state_snapshot",
			stateChange = "state_change",
			pageRequest = "page_request",
			transcriptPage = "transcript_page",
			command,
			commandResult = "command_result",
			pushRegistration = "push_registration"
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .presence:
				if let content = try? container.decode(MessagePresenceInner.self, forKey: .content) {
					self = .presence(content)
					return
				}
			case .subscribe:
				if let content = try? container.decode(MessageSubscribeInner.self, forKey: .content) {
					self = .subscribe(content)
					return
				}
			case .stateSnapshot:
				if let content = try? container.decode(StateSnapshot.self, forKey: .content) {
					self = .stateSnapshot(content)
					return
				}
			case .stateChange:
				if let content = try? container.decode(StateChange.self, forKey: .content) {
					self = .stateChange(content)
					return
				}
			case .pageRequest:
				if let content = try? container.decode(MessagePageRequestInner.self, forKey: .content) {
					self = .pageRequest(content)
					return
				}
			case .transcriptPage:
				if let content = try? container.decode(TranscriptPage.self, forKey: .content) {
					self = .transcriptPage(content)
					return
				}
			case .command:
				if let content = try? container.decode(MessageCommandInner.self, forKey: .content) {
					self = .command(content)
					return
				}
			case .commandResult:
				if let content = try? container.decode(MessageCommandResultInner.self, forKey: .content) {
					self = .commandResult(content)
					return
				}
			case .pushRegistration:
				if let content = try? container.decode(MessagePushRegistrationInner.self, forKey: .content) {
					self = .pushRegistration(content)
					return
				}
			}
		}
		throw DecodingError.typeMismatch(Message.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for Message"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .presence(let content):
			try container.encode(CodingKeys.presence, forKey: .type)
			try container.encode(content, forKey: .content)
		case .subscribe(let content):
			try container.encode(CodingKeys.subscribe, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stateSnapshot(let content):
			try container.encode(CodingKeys.stateSnapshot, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stateChange(let content):
			try container.encode(CodingKeys.stateChange, forKey: .type)
			try container.encode(content, forKey: .content)
		case .pageRequest(let content):
			try container.encode(CodingKeys.pageRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .transcriptPage(let content):
			try container.encode(CodingKeys.transcriptPage, forKey: .type)
			try container.encode(content, forKey: .content)
		case .command(let content):
			try container.encode(CodingKeys.command, forKey: .type)
			try container.encode(content, forKey: .content)
		case .commandResult(let content):
			try container.encode(CodingKeys.commandResult, forKey: .type)
			try container.encode(content, forKey: .content)
		case .pushRegistration(let content):
			try container.encode(CodingKeys.pushRegistration, forKey: .type)
			try container.encode(content, forKey: .content)
		}
	}
}


/// Generated type representing the anonymous struct variant `Send` of the `ThreadAction` Rust enum
public struct ThreadActionSendInner: Codable {
	public let text: String

	public init(text: String) {
		self.text = text
	}
}

/// Generated type representing the anonymous struct variant `Steer` of the `ThreadAction` Rust enum
public struct ThreadActionSteerInner: Codable {
	public let text: String

	public init(text: String) {
		self.text = text
	}
}

/// Generated type representing the anonymous struct variant `Queue` of the `ThreadAction` Rust enum
public struct ThreadActionQueueInner: Codable {
	public let text: String

	public init(text: String) {
		self.text = text
	}
}
/// What the phone asks a thread to do.
public enum ThreadAction: Codable {
	case send(ThreadActionSendInner)
	case steer(ThreadActionSteerInner)
	case queue(ThreadActionQueueInner)
	case stop

	enum CodingKeys: String, CodingKey, Codable {
		case send,
			steer,
			queue,
			stop
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .send:
				if let content = try? container.decode(ThreadActionSendInner.self, forKey: .content) {
					self = .send(content)
					return
				}
			case .steer:
				if let content = try? container.decode(ThreadActionSteerInner.self, forKey: .content) {
					self = .steer(content)
					return
				}
			case .queue:
				if let content = try? container.decode(ThreadActionQueueInner.self, forKey: .content) {
					self = .queue(content)
					return
				}
			case .stop:
				self = .stop
				return
			}
		}
		throw DecodingError.typeMismatch(ThreadAction.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for ThreadAction"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .send(let content):
			try container.encode(CodingKeys.send, forKey: .type)
			try container.encode(content, forKey: .content)
		case .steer(let content):
			try container.encode(CodingKeys.steer, forKey: .type)
			try container.encode(content, forKey: .content)
		case .queue(let content):
			try container.encode(CodingKeys.queue, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stop:
			try container.encode(CodingKeys.stop, forKey: .type)
		}
	}
}
