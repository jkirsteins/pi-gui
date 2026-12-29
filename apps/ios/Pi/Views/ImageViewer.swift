import PiRemoteTypes
import SwiftUI
import UIKit

private struct ImageEntryKey: EnvironmentKey {
    static let defaultValue: UInt32? = nil
}

extension EnvironmentValues {
    /// The transcript entry whose images open in the viewer; none where images do not open.
    var imageEntry: UInt32? {
        get { self[ImageEntryKey.self] }
        set { self[ImageEntryKey.self] = newValue }
    }
}

/// Follows the core's viewer while the cover is up.
struct ImageViewerCover: View {
    @EnvironmentObject var core: CoreShell

    var body: some View {
        if let viewer = core.view.thread?.viewer {
            ImageViewer(viewer: viewer)
        }
    }
}

/// The thread's images full screen; the core holds the list and the place.
private struct ImageViewer: View {
    @EnvironmentObject var core: CoreShell
    let viewer: ViewerView

    var body: some View {
        ZStack {
            Theme.Palette.surface.ignoresSafeArea()
            ImagePages(core: core, viewer: viewer)
                .ignoresSafeArea(edges: .horizontal)
        }
        .overlay(alignment: .top) {
            ZStack {
                if viewer.loadingOlder {
                    ProgressView().accessibilityLabel("Loading older images")
                }
                HStack {
                    Button("Close") { core.send(.closeViewer) }
                        .buttonStyle(.bordered)
                        .minTouchTarget()
                    Spacer()
                }
            }
            .padding(Theme.Space.md)
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("image-viewer")
    }
}

/// UIKit pages: a page asks for its neighbours by id, so images added in front cannot move the place.
private struct ImagePages: UIViewControllerRepresentable {
    let core: CoreShell
    let viewer: ViewerView

    func makeCoordinator() -> Coordinator { Coordinator(core: core) }

    func makeUIViewController(context: Context) -> UIPageViewController {
        let pages = UIPageViewController(
            transitionStyle: .scroll, navigationOrientation: .horizontal,
            options: [.interPageSpacing: Theme.Space.lg])
        pages.dataSource = context.coordinator
        pages.delegate = context.coordinator
        pages.view.backgroundColor = .clear
        return pages
    }

    func updateUIViewController(_ pages: UIPageViewController, context: Context) {
        context.coordinator.apply(viewer, to: pages)
    }

    @MainActor
    final class Coordinator: NSObject, UIPageViewControllerDataSource, UIPageViewControllerDelegate {
        private let core: CoreShell
        private var images: [ViewerImageView] = []
        private var last: ViewerView?
        private var around: [String?] = []
        private var swiping = false

        init(core: CoreShell) {
            self.core = core
        }

        func apply(_ viewer: ViewerView, to pages: UIPageViewController) {
            // Only a change of the core's viewer moves the pages: after a swipe it may still be on its way.
            guard viewer != last else { return }
            let moved = viewer.current != last?.current
            last = viewer
            images = viewer.images
            guard !swiping else { return }
            let shown = (pages.viewControllers?.first as? Page)?.id
            if shown != viewer.current, moved || shown == nil {
                show(viewer.current, in: pages)
            } else if let shown, neighbours(shown) != around {
                reset(pages)
            }
        }

        private func show(_ id: String, in pages: UIPageViewController) {
            guard let page = page(id) else { return }
            pages.setViewControllers([page], direction: .forward, animated: false)
            around = neighbours(id)
        }

        /// The controller remembers that a page had no neighbour, so it is set again.
        private func reset(_ pages: UIPageViewController) {
            guard let page = pages.viewControllers?.first as? Page else { return }
            pages.setViewControllers([page], direction: .forward, animated: false)
            around = neighbours(page.id)
        }

        private func neighbours(_ id: String) -> [String?] {
            [neighbour(of: id, by: -1), neighbour(of: id, by: 1)]
        }

        private func neighbour(of id: String, by step: Int) -> String? {
            guard let index = images.firstIndex(where: { $0.id == id }), images.indices.contains(index + step) else {
                return nil
            }
            return images[index + step].id
        }

        private func page(_ id: String?) -> Page? {
            guard let image = images.first(where: { $0.id == id }) else { return nil }
            return Page(image: image, core: core)
        }

        func pageViewController(_: UIPageViewController, viewControllerBefore current: UIViewController)
            -> UIViewController?
        {
            (current as? Page).flatMap { page(neighbour(of: $0.id, by: -1)) }
        }

        func pageViewController(_: UIPageViewController, viewControllerAfter current: UIViewController)
            -> UIViewController?
        {
            (current as? Page).flatMap { page(neighbour(of: $0.id, by: 1)) }
        }

        func pageViewController(_: UIPageViewController, willTransitionTo _: [UIViewController]) {
            swiping = true
        }

        func pageViewController(
            _ pages: UIPageViewController, didFinishAnimating _: Bool,
            previousViewControllers _: [UIViewController], transitionCompleted completed: Bool
        ) {
            swiping = false
            if completed, let page = pages.viewControllers?.first as? Page {
                core.send(.showImage(id: page.id))
            }
            // Not from inside the controller's own callback.
            Task { @MainActor [weak self, weak pages] in
                guard let self, let pages, !self.swiping else { return }
                self.reset(pages)
            }
        }
    }

    private final class Page: UIHostingController<AnyView> {
        let id: String

        init(image: ViewerImageView, core: CoreShell) {
            id = image.id
            super.init(rootView: AnyView(ViewerPage(image: image).environmentObject(core)))
            view.backgroundColor = .clear
        }

        @available(*, unavailable)
        required init?(coder _: NSCoder) {
            fatalError("not used")
        }
    }
}

private struct ViewerPage: View {
    @EnvironmentObject var core: CoreShell
    @Environment(\.accessibilityPlayAnimatedImages) private var animates
    let image: ViewerImageView

    var body: some View {
        Group {
            if let picture = core.image(image.key) {
                ZoomableImage(
                    image: picture, animatedFile: core.imageFiles.animatedFile(image.key), animates: animates,
                    name: image.name)
            } else {
                ImagePlaceholder(key: image.key, size: CGSize(width: 240, height: 160))
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(image.name)
                    .accessibilityValue(isHeld ? "held" : "loading")
                    .accessibilityIdentifier("image-\(image.key)")
            }
        }
        .loadsImage(image.key)
    }

    private var isHeld: Bool {
        if case .held = core.imageState(image.key) { return true }
        return false
    }
}

private struct ZoomableImage: UIViewRepresentable {
    let image: UIImage
    let animatedFile: URL?
    let animates: Bool
    let name: String

    func makeUIView(context _: Context) -> ZoomView { ZoomView() }

    func updateUIView(_ view: ZoomView, context _: Context) {
        view.show(image, animatedFile: animatedFile, animates: animates, name: name)
    }
}

/// One picture that a pinch and a double tap make larger.
private final class ZoomView: UIScrollView, UIScrollViewDelegate {
    private let picture = AnimatedImageView()
    private var shown: UIImage?
    private var laidOut = CGSize.zero

    init() {
        super.init(frame: .zero)
        delegate = self
        maximumZoomScale = 5
        bounces = false
        showsVerticalScrollIndicator = false
        showsHorizontalScrollIndicator = false
        contentInsetAdjustmentBehavior = .never
        picture.contentMode = .scaleAspectFit
        picture.isUserInteractionEnabled = true
        picture.isAccessibilityElement = true
        picture.accessibilityTraits = .image
        picture.accessibilityIdentifier = "viewer-image"
        addSubview(picture)
        let doubleTap = UITapGestureRecognizer(target: self, action: #selector(toggleZoom))
        doubleTap.numberOfTapsRequired = 2
        addGestureRecognizer(doubleTap)
    }

    @available(*, unavailable)
    required init?(coder _: NSCoder) {
        fatalError("not used")
    }

    func show(_ image: UIImage, animatedFile: URL?, animates: Bool, name: String) {
        picture.accessibilityLabel = name
        if let animatedFile {
            picture.play(animatedFile, animates: animates)
        } else if image !== shown {
            picture.image = image
        }
        if image.size != shown?.size { laidOut = .zero }
        shown = image
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard let shown, shown.size.width > 0, shown.size.height > 0, bounds.size != laidOut else { return }
        laidOut = bounds.size
        zoomScale = 1
        let scale = min(bounds.width / shown.size.width, bounds.height / shown.size.height)
        picture.frame = CGRect(
            x: 0, y: 0, width: shown.size.width * scale, height: shown.size.height * scale)
        contentSize = picture.frame.size
        centre()
    }

    private func centre() {
        picture.center = CGPoint(
            x: max(bounds.width, contentSize.width) / 2, y: max(bounds.height, contentSize.height) / 2)
    }

    func viewForZooming(in _: UIScrollView) -> UIView? { picture }

    func scrollViewDidZoom(_: UIScrollView) { centre() }

    @objc private func toggleZoom(_ tap: UITapGestureRecognizer) {
        if zoomScale > 1 {
            setZoomScale(1, animated: true)
        } else {
            let point = tap.location(in: picture)
            let size = CGSize(width: bounds.width / 2.5, height: bounds.height / 2.5)
            zoom(
                to: CGRect(
                    origin: CGPoint(x: point.x - size.width / 2, y: point.y - size.height / 2), size: size),
                animated: true)
        }
    }
}
