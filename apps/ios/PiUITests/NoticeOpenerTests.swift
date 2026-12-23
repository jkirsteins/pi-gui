import CryptoKit
import UserNotifications
import XCTest

final class NoticeOpenerTests: XCTestCase {
    private struct Fixture: Decodable {
        let pairing: String
        let thread: String
        let sealed: String
        let title: String
        let body: String

        var pairingBytes: Data { Data(base64Encoded: pairing)! }
    }

    private struct Case {
        let name: String
        let content: UNNotificationContent
        let pairing: Data?

        init(_ name: String, _ content: UNNotificationContent, _ pairing: Data?) {
            self.name = name
            self.content = content
            self.pairing = pairing
        }
    }

    private func fixture() throws -> Fixture {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "sealed-notice", withExtension: "json"))
        return try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: url))
    }

    private func generic(thread: String, sealed: String?) -> UNNotificationContent {
        let content = UNMutableNotificationContent()
        content.title = "pi-gui"
        content.body = "A thread needs your attention."
        var info: [AnyHashable: Any] = ["thread": thread]
        if let sealed { info["sealed"] = sealed }
        content.userInfo = info
        return content
    }

    func testSealedNoticeShowsTitleAndReason() throws {
        let fixture = try fixture()
        let content = NoticeOpener.content(
            for: generic(thread: fixture.thread, sealed: fixture.sealed), pairing: fixture.pairingBytes)
        XCTAssertEqual(content.title, fixture.title)
        XCTAssertEqual(content.body, fixture.body)
        XCTAssertEqual(content.title, "Fix login")
        XCTAssertEqual(content.body, "Approve the design?")
        XCTAssertEqual(content.userInfo["thread"] as? String, fixture.thread)
    }

    func testUnopenableNoticeKeepsTheGenericText() throws {
        let fixture = try fixture()
        var changed = Array(fixture.sealed)
        changed[40] = changed[40] == "A" ? "B" : "A"
        var otherPhone = try XCTUnwrap(
            JSONSerialization.jsonObject(with: fixture.pairingBytes) as? [String: Any])
        let fresh = Curve25519.KeyAgreement.PrivateKey().rawRepresentation
        otherPhone["phone_key"] = fresh.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        let otherPairing = try JSONSerialization.data(withJSONObject: otherPhone)

        let thread = fixture.thread
        let cases = [
            Case("no sealed", generic(thread: thread, sealed: nil), fixture.pairingBytes),
            Case("one character changed", generic(thread: thread, sealed: String(changed)), fixture.pairingBytes),
            Case("another thread", generic(thread: "w2:s2", sealed: fixture.sealed), fixture.pairingBytes),
            Case("no pairing", generic(thread: thread, sealed: fixture.sealed), nil),
            Case("pairing not JSON", generic(thread: thread, sealed: fixture.sealed), Data("nope".utf8)),
            Case("another phone key", generic(thread: thread, sealed: fixture.sealed), otherPairing),
        ]
        for item in cases {
            let result = NoticeOpener.content(for: item.content, pairing: item.pairing)
            XCTAssertEqual(result.title, "pi-gui", item.name)
            XCTAssertEqual(result.body, "A thread needs your attention.", item.name)
            XCTAssertEqual(
                result.userInfo["thread"] as? String, item.content.userInfo["thread"] as? String, item.name)
        }
    }
}
