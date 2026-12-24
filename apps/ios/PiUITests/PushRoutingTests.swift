import PiRemoteTypes
import XCTest

@MainActor
private final class RecordingCenter: PushCenter {
    let grants: Bool
    var calls: [String] = []

    init(grants: Bool) { self.grants = grants }

    func requestAuthorization() async -> Bool {
        calls.append("request")
        return grants
    }

    func registerForRemoteNotifications() {
        calls.append("register")
    }
}

@MainActor
final class PushRoutingTests: XCTestCase {
    func testTokenAndTapBecomeCoreEventsInOrderAfterAttach() {
        let token = PushRouting.tokenEvent(Data([0x00, 0xAB, 0xFF, 0x10]))
        XCTAssertEqual(token, Event.pushToken(token: "00abff10"))
        let tap = PushRouting.tapEvent(userInfo: ["aps": ["alert": ["title": "pi-gui"]], "thread": "w1:s1"])
        XCTAssertEqual(tap, Event.notificationOpened(thread: "w1:s1"))
        XCTAssertNil(PushRouting.tapEvent(userInfo: ["aps": [:] as [String: Any]]))
        XCTAssertNil(PushRouting.tapEvent(userInfo: ["thread": 5]))

        let buffer = PushEventBuffer()
        var received: [Event] = []
        buffer.send(token)
        if let tap { buffer.send(tap) }
        XCTAssertEqual(received, [])
        buffer.attach { received.append($0) }
        let second = Event.notificationOpened(thread: "w2:s2")
        buffer.send(second)
        XCTAssertEqual(received, [token, Event.notificationOpened(thread: "w1:s1"), second])
    }

    func testPermissionIsAskedOnceWhenPairedAndRegistrationFollowsOnlyAYes() async {
        let granting = RecordingCenter(grants: true)
        let registrar = PushRegistrar(center: granting, environment: [:])
        await registrar.viewChanged(screen: .pairing(busy: false), connection: .unpaired)
        await registrar.viewChanged(screen: .threads, connection: .demo)
        XCTAssertEqual(granting.calls, [])
        await registrar.viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(granting.calls, ["request", "register"])
        await registrar.viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(granting.calls, ["request", "register"])

        let refusing = RecordingCenter(grants: false)
        await PushRegistrar(center: refusing, environment: [:])
            .viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(refusing.calls, ["request"])

        let seams = RecordingCenter(grants: true)
        await PushRegistrar(center: seams, environment: ["PI_TEST_SEAMS": "1"])
            .viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(seams.calls, [])
    }

    private struct SealedFixture: Decodable {
        let pairing: String
        let thread: String
        let sealed: String
    }

    private func fixture(_ name: String) throws -> SealedFixture {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: name, withExtension: "json"))
        return try JSONDecoder().decode(SealedFixture.self, from: Data(contentsOf: url))
    }

    func testQuickAnswerComesOnlyFromTheSealedNotice() throws {
        let quick = try fixture("sealed-quick-notice")
        let plain = try fixture("sealed-notice")
        let pairing = try XCTUnwrap(Data(base64Encoded: quick.pairing))
        let forged: [String: Any] = ["thread": "w9:x", "card": "forged", "options": ["A", "B", "C"]]
        let sealedInfo: [AnyHashable: Any] = ["thread": quick.thread, "sealed": quick.sealed]
        func answer(_ action: String, _ info: [AnyHashable: Any], _ pairing: Data?, _ unsealed: Bool = false)
            -> QuickAnswer?
        {
            PushRouting.quickAnswer(actionIdentifier: action, userInfo: info, pairing: pairing, allowUnsealed: unsealed)
        }

        let expected = QuickAnswer(thread: "w1:l", card: "r1", option: 1, label: "Merge, keep open")
        XCTAssertEqual(answer("pi.option.1", sealedInfo, pairing), expected)
        XCTAssertEqual(answer("pi.option.1", sealedInfo.merging(["quick": forged]) { $1 }, pairing), expected)

        var changed = Array(quick.sealed)
        changed[40] = changed[40] == "A" ? "B" : "A"
        let tampered: [AnyHashable: Any] = ["thread": quick.thread, "sealed": String(changed), "quick": forged]
        let noQuick: [AnyHashable: Any] = ["thread": plain.thread, "sealed": plain.sealed, "quick": forged]
        XCTAssertNil(answer("pi.option.1", ["thread": "w1:f", "quick": forged], pairing))
        XCTAssertNil(answer("pi.option.1", tampered, pairing))
        XCTAssertNil(answer("pi.option.1", noQuick, pairing))
        XCTAssertNil(answer("pi.option.1", sealedInfo, nil))
        XCTAssertNil(answer("pi.option.3", sealedInfo, pairing))

        XCTAssertEqual(
            answer("pi.option.1", ["thread": "w1:f", "quick": forged], pairing, true),
            QuickAnswer(thread: "w9:x", card: "forged", option: 1, label: "B"))
        XCTAssertNil(answer("pi.option.1", tampered, pairing, true))
    }
}
