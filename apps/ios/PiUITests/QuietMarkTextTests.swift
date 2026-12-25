import PiRemoteTypes
import XCTest

final class QuietMarkTextTests: XCTestCase {
    func testLabelsSayWhenTheThreadWakes() throws {
        let now = try XCTUnwrap(ISO8601DateFormatter().date(from: "2026-12-24T09:00:00Z"))
        let locale = Locale(identifier: "en_GB")
        let utc = try XCTUnwrap(TimeZone(identifier: "UTC"))
        func label(_ indicator: ThreadIndicatorView, _ wakesAt: String?) -> String? {
            QuietMarkText.label(indicator, wakesAt: wakesAt, now: now, locale: locale, timeZone: utc)
        }
        let today = "2026-12-24T14:30:00.000Z"
        XCTAssertEqual(label(.sleeping, today), "Sleeping - wakes 14:30")
        XCTAssertEqual(label(.sleeping, "2026-12-26T14:30:00.000Z"), "Sleeping - wakes 26 Dec at 14:30")
        XCTAssertEqual(label(.ciWaiting, today), "Waiting for CI checks - next check 14:30")
        XCTAssertEqual(label(.ciWaiting, nil), "Waiting for CI checks")
        XCTAssertEqual(label(.ciWaitingRolledUp, nil), "Waiting for CI checks in subthreads")
        XCTAssertEqual(label(.sleepingRolledUp, today), "Sleeping in subthreads - wakes 14:30")
        XCTAssertNil(label(.running, nil))
    }
}
