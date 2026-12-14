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

	public init(versions: VersionRange, pairing_secret: String?) {
		self.versions = versions
		self.pairing_secret = pairing_secret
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

/// Generated type representing the anonymous struct variant `StateSnapshot` of the `Message` Rust enum
public struct MessageStateSnapshotInner: Codable {
	public let seq: UInt32

	public init(seq: UInt32) {
		self.seq = seq
	}
}

/// Generated type representing the anonymous struct variant `StateChange` of the `Message` Rust enum
public struct MessageStateChangeInner: Codable {
	public let seq: UInt32

	public init(seq: UInt32) {
		self.seq = seq
	}
}

/// Generated type representing the anonymous struct variant `Command` of the `Message` Rust enum
public struct MessageCommandInner: Codable {
	public let id: String

	public init(id: String) {
		self.id = id
	}
}

/// Generated type representing the anonymous struct variant `CommandResult` of the `Message` Rust enum
public struct MessageCommandResultInner: Codable {
	public let id: String
	public let ok: Bool

	public init(id: String, ok: Bool) {
		self.id = id
		self.ok = ok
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
	case stateSnapshot(MessageStateSnapshotInner)
	case stateChange(MessageStateChangeInner)
	case command(MessageCommandInner)
	case commandResult(MessageCommandResultInner)
	case pushRegistration(MessagePushRegistrationInner)

	enum CodingKeys: String, CodingKey, Codable {
		case presence,
			stateSnapshot = "state_snapshot",
			stateChange = "state_change",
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
			case .stateSnapshot:
				if let content = try? container.decode(MessageStateSnapshotInner.self, forKey: .content) {
					self = .stateSnapshot(content)
					return
				}
			case .stateChange:
				if let content = try? container.decode(MessageStateChangeInner.self, forKey: .content) {
					self = .stateChange(content)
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
		case .stateSnapshot(let content):
			try container.encode(CodingKeys.stateSnapshot, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stateChange(let content):
			try container.encode(CodingKeys.stateChange, forKey: .type)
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
