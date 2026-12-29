import PiRemoteTypes

enum ViewerPageStep: Equatable {
    case none
    /// Set the page of this image.
    case show(String)
    /// Set the shown page again, so it asks for its neighbours anew.
    case reset
}

/// Keeps the pages in step with the core's viewer.
struct ViewerPageSync {
    private(set) var last: ViewerView?
    private(set) var swiping = false
    /// The neighbours the shown page had when it was set.
    private var around: [String?] = []

    mutating func apply(_ viewer: ViewerView, shown: String?) -> ViewerPageStep {
        // Only a change of the core's viewer moves the pages: after a swipe it may still be on its way.
        guard viewer != last else { return .none }
        let moved = viewer.current != last?.current
        last = viewer
        guard !swiping else { return .none }
        if shown != viewer.current, moved || shown == nil {
            return .show(viewer.current)
        }
        if let shown, neighbours(shown) != around {
            return .reset
        }
        return .none
    }

    mutating func swipeBegan() {
        swiping = true
    }

    mutating func swipeEnded(completed: Bool, shown: String?) -> ViewerPageStep {
        swiping = false
        // The core may have left the page meanwhile: a cancelled swipe stays on it, and a swipe may
        // land on an image that failed.
        if let last, shown != last.current,
            !completed || !last.images.contains(where: { $0.id == shown })
        {
            return .show(last.current)
        }
        return .reset
    }

    mutating func shown(_ id: String) {
        around = neighbours(id)
    }

    func neighbour(of id: String, by step: Int) -> String? {
        guard let images = last?.images, let index = images.firstIndex(where: { $0.id == id }),
            images.indices.contains(index + step)
        else {
            return nil
        }
        return images[index + step].id
    }

    private func neighbours(_ id: String) -> [String?] {
        [neighbour(of: id, by: -1), neighbour(of: id, by: 1)]
    }
}
