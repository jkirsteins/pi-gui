import PiRemoteTypes
import XCTest

final class ViewerPageSyncTests: XCTestCase {
    private func viewer(_ ids: [String], current: String) -> ViewerView {
        ViewerView(
            images: ids.map { ViewerImageView(id: $0, key: $0, name: $0) }, current: current,
            loadingOlder: false)
    }

    /// The viewer opened on `a` of `a`, `b` and `c`.
    private func opened() -> ViewerPageSync {
        var sync = ViewerPageSync()
        XCTAssertEqual(sync.apply(viewer(["a", "b", "c"], current: "a"), shown: nil), .show("a"))
        sync.shown("a")
        return sync
    }

    func testACancelledSwipeShowsTheCoresPlaceAfterTheShownImageFailed() {
        var sync = opened()
        sync.swipeBegan()
        XCTAssertEqual(sync.apply(viewer(["b", "c"], current: "b"), shown: "a"), .none)
        XCTAssertEqual(sync.swipeEnded(completed: false, shown: "a"), .show("b"))
    }

    func testACompletedSwipeKeepsItsPage() {
        var sync = opened()
        sync.swipeBegan()
        XCTAssertEqual(sync.swipeEnded(completed: true, shown: "b"), .reset)
    }

    func testASwipeThatLandsOnAFailedImageShowsTheCoresPlace() {
        var sync = opened()
        sync.swipeBegan()
        XCTAssertEqual(sync.apply(viewer(["a", "c"], current: "a"), shown: "a"), .none)
        XCTAssertEqual(sync.swipeEnded(completed: true, shown: "b"), .show("a"))
    }
}
