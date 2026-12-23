import CryptoKit
import Foundation
import UserNotifications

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

    private struct Notice: Decodable {
        let title: String
        let body: String
    }

    /// A copy of `content` with the notice's title and body, or `content` itself when the notice does not open.
    static func content(for content: UNNotificationContent, pairing: Data?) -> UNNotificationContent {
        guard let pairing,
            let thread = content.userInfo["thread"] as? String,
            let sealed = content.userInfo["sealed"] as? String,
            let notice = open(sealed: sealed, thread: thread, pairing: pairing),
            let copy = content.mutableCopy() as? UNMutableNotificationContent
        else { return content }
        copy.title = notice.title
        copy.body = notice.body
        return copy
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
