import XCTest

private struct Leaf {
    let label: String
    let frame: CGRect
    // The part of the frame that no scroll view clips away.
    let visible: CGRect
    // The nearest scroll container, or nil for an element of the screen's chrome.
    let container: Int?
    // Inside a scroll view that sits inside another one, such as a code block or a table: it scrolls sideways.
    let nested: Bool
    // The nearest navigation bar or tab bar: the system lays out what is inside it.
    let bar: Int?
}

@MainActor
private struct Collector {
    static let leafTypes: Set<XCUIElement.ElementType> = [
        .staticText, .button, .textField, .secureTextField, .image, .activityIndicator, .switch, .link,
    ]
    static let scrollTypes: Set<XCUIElement.ElementType> = [.scrollView, .table, .collectionView]
    static let barTypes: Set<XCUIElement.ElementType> = [.navigationBar, .tabBar]

    let window: CGRect
    var leaves: [Leaf] = []
    var containers = 0
    var bars = 0
    var sidewaysContainers: [String] = []

    mutating func visit(
        _ node: XCUIElementSnapshot, container: Int?, bar: Int? = nil, depth: Int = 0, clip: CGRect? = nil
    ) {
        var container = container
        var bar = bar
        if Self.barTypes.contains(node.elementType) {
            bars += 1
            bar = bars
        }
        var depth = depth
        var clip = clip ?? window
        if Self.scrollTypes.contains(node.elementType) {
            containers += 1
            container = containers
            depth += 1
            if node.frame.minX < window.minX - 0.5 || node.frame.maxX > window.maxX + 0.5 {
                sidewaysContainers.append("\(node.frame)")
            }
            clip = clip.intersection(node.frame)
        }
        let frame = node.frame
        let kept = !frame.isEmpty && frame.intersects(window)
        let named = !node.label.isEmpty || node.elementType == .textField
        let visible = frame.intersection(clip)
        if Self.leafTypes.contains(node.elementType), kept, named, !visible.isNull, !visible.isEmpty {
            leaves.append(
                Leaf(
                    label: node.label, frame: frame, visible: visible, container: container, nested: depth > 1,
                    bar: bar))
        }
        for child in node.children { visit(child, container: container, bar: bar, depth: depth, clip: clip) }
    }
}

private func describe(_ leaf: Leaf) -> String {
    "\"\(leaf.label)\" \(leaf.frame)"
}

private func overlaps(_ first: CGRect, _ second: CGRect) -> Bool {
    let both = first.intersection(second)
    guard !both.isNull, both.width * both.height > 1 else { return false }
    return !first.contains(second) && !second.contains(first)
}

private func sheltered(_ frame: CGRect, top: CGFloat?, bottom: CGFloat?) -> Bool {
    if let top, frame.maxY <= top + 0.5 { return true }
    if let bottom, frame.minY >= bottom - 0.5 { return true }
    return false
}

// Whether two overlapping leaves may overlap: inside one system bar, in two scroll views,
// or scroll content passing under sheltered chrome.
private func exempt(_ first: Leaf, _ second: Leaf, top: CGFloat?, bottom: CGFloat?) -> Bool {
    if let bar = first.bar, bar == second.bar { return true }
    let sameGroup = first.container == second.container
    let oneChrome = first.container == nil || second.container == nil
    guard sameGroup || oneChrome else { return true }
    if !sameGroup {
        let chrome = first.container == nil ? first : second
        return sheltered(chrome.frame, top: top, bottom: bottom)
    }
    return false
}

extension XCTestCase {
    @MainActor
    func assertCleanLayout(
        _ app: XCUIApplication, screen: String, topChrome: XCUIElement? = nil, bottomChrome: XCUIElement? = nil,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let window = app.windows.element(boundBy: 0).frame
        var collector = Collector(window: window)
        do {
            collector.visit(try app.snapshot(), container: nil)
        } catch {
            XCTFail("\(screen): no snapshot: \(error)", file: file, line: line)
            return
        }
        var problems = collector.sidewaysContainers.map { "a scroll view leaves the window sideways: \($0)" }
        let leaves = collector.leaves
        for leaf in leaves {
            if !leaf.nested, leaf.frame.minX < window.minX - 0.5 || leaf.frame.maxX > window.maxX + 0.5 {
                problems.append("leaves the window sideways: \(describe(leaf))")
            }
            if leaf.container == nil, leaf.frame.minY < window.minY - 0.5 || leaf.frame.maxY > window.maxY + 0.5 {
                problems.append("leaves the window: \(describe(leaf))")
            }
        }
        let shelter = topChrome?.frame.maxY
        let bottomShelter = bottomChrome?.frame.minY
        for (index, first) in leaves.enumerated() {
            for second in leaves[(index + 1)...] where overlaps(first.visible, second.visible) {
                if exempt(first, second, top: shelter, bottom: bottomShelter) { continue }
                problems.append("overlap: \(describe(first)) and \(describe(second))")
            }
        }
        guard !problems.isEmpty else { return }
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "layout-\(screen)"
        shot.lifetime = .keepAlways
        add(shot)
        XCTFail("\(screen):\n" + problems.joined(separator: "\n"), file: file, line: line)
    }
}
