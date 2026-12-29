import CryptoKit
import Foundation
@preconcurrency import UserNotifications

/// Opens a push's sealed notice with the stored pairing.
enum NoticeOpener {
    private struct Pairing: Decodable {
        let phoneKey: String
        let desktopKey: String
    }

    private static var snakeCaseDecoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    /// The card a notice can answer.
    struct Quick: Decodable {
        let thread: String
        let card: String
        let options: [String]
    }

    private struct Notice: Decodable {
        let title: String
        let body: String
        let quick: Quick?
    }

    /// The prepared content and, for a quick answer, the category it needs.
    static func prepare(_ content: UNNotificationContent, pairing: Data?) -> (
        content: UNNotificationContent, category: UNNotificationCategory?
    ) {
        guard let pairing,
            let thread = content.userInfo["thread"] as? String,
            let sealed = content.userInfo["sealed"] as? String,
            let notice = open(sealed: sealed, thread: thread, pairing: pairing),
            let copy = content.mutableCopy() as? UNMutableNotificationContent
        else { return (content, nil) }
        copy.title = notice.title
        copy.body = notice.body
        guard let quick = notice.quick, !quick.options.isEmpty else { return (copy, nil) }
        let category = category(for: quick.options)
        copy.categoryIdentifier = category.identifier
        return (copy, category)
    }

    /// The card of the sealed notice, only when the shown title, body and category match that notice.
    static func quick(content: UNNotificationContent, pairing: Data?) -> Quick? {
        guard let pairing,
            let thread = content.userInfo["thread"] as? String,
            let sealed = content.userInfo["sealed"] as? String,
            let notice = open(sealed: sealed, thread: thread, pairing: pairing),
            let quick = notice.quick,
            content.title == notice.title, content.body == notice.body,
            content.categoryIdentifier == category(for: quick.options).identifier
        else { return nil }
        return quick
    }

    /// The category of a quick answer with these options.
    static func category(for options: [String]) -> UNNotificationCategory {
        let digest = SHA256.hash(data: Data(options.map { "\($0.utf8.count):\($0)" }.joined().utf8))
            .map { String(format: "%02x", $0) }.joined().prefix(16)
        let actions = options.enumerated().map { index, option in
            UNNotificationAction(identifier: "pi.option.\(index)", title: option, options: [.authenticationRequired])
        }
        return UNNotificationCategory(
            identifier: "pi.quick." + digest, actions: actions, intentIdentifiers: [], options: [])
    }

    /// Adds `category` to the app's categories, then calls `done` once iOS has them.
    static func register(_ category: UNNotificationCategory, then done: @escaping @Sendable () -> Void) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationCategories { existing in
            var categories = existing.filter { $0.identifier != category.identifier }
            categories.insert(category)
            center.setNotificationCategories(categories)
            // A second read is a round trip to the notification daemon, so the set has landed.
            center.getNotificationCategories { _ in done() }
        }
    }

    private static func open(sealed: String, thread: String, pairing: Data) -> Notice? {
        guard let stored = try? snakeCaseDecoder.decode(Pairing.self, from: pairing),
            let phone = bytes(stored.phoneKey), let desktop = bytes(stored.desktopKey),
            let box = bytes(sealed),
            let privateKey = try? Curve25519.KeyAgreement.PrivateKey(rawRepresentation: phone),
            let publicKey = try? Curve25519.KeyAgreement.PublicKey(rawRepresentation: desktop),
            let secret = try? privateKey.sharedSecretFromKeyAgreement(with: publicKey),
            let sealedBox = try? ChaChaPoly.SealedBox(combined: box),
            let plain = try? ChaChaPoly.open(
                sealedBox,
                using: secret.hkdfDerivedSymmetricKey(
                    using: SHA256.self, salt: Data(), sharedInfo: Data("pi-gui-notice-v1".utf8),
                    outputByteCount: 32),
                authenticating: Data(thread.utf8))
        else { return nil }
        return try? JSONDecoder().decode(Notice.self, from: plain)
    }

    /// Decodes unpadded base64url.
    private static func bytes(_ text: String) -> Data? {
        var standard = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        standard += String(repeating: "=", count: (4 - standard.count % 4) % 4)
        return Data(base64Encoded: standard)
    }
}
