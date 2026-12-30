import ImageIO
import SwiftUI
import UIKit

/// Plays a GIF, animated WebP or animated PNG from its file, one frame at a time, while it is on screen.
final class AnimatedImageView: UIImageView {
    private(set) var shownFrames: Set<Int> = []
    private var file: URL?
    private var animates = true
    /// Grows with every start, so that an older animation stops at its next frame.
    private var run = 0

    func play(_ file: URL, animates: Bool) {
        guard file != self.file || animates != self.animates else { return }
        self.file = file
        self.animates = animates
        restart()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        restart()
    }

    private func restart() {
        run += 1
        guard window != nil, let file else { return }
        image = UIImage(contentsOfFile: file.path)
        guard animates else { return }
        let run = run
        CGAnimateImageAtURLWithBlock(file as CFURL, nil) { [weak self] index, frame, stop in
            let goesOn = MainActor.assumeIsolated {
                guard let self, self.run == run else { return false }
                self.image = UIImage(cgImage: frame)
                self.shownFrames.insert(index)
                return true
            }
            stop.pointee = !goesOn
        }
    }
}

struct AnimatedImage: UIViewRepresentable {
    @Environment(\.accessibilityPlayAnimatedImages) private var animates
    let file: URL
    var fills = false

    func makeUIView(context: Context) -> AnimatedImageView {
        let view = AnimatedImageView()
        view.clipsToBounds = true
        return view
    }

    func updateUIView(_ view: AnimatedImageView, context: Context) {
        view.contentMode = fills ? .scaleAspectFill : .scaleAspectFit
        view.play(file, animates: animates)
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: AnimatedImageView, context: Context) -> CGSize? {
        proposal.replacingUnspecifiedDimensions()
    }
}
