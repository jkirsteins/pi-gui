import PiRemoteTypes
import SwiftUI
import UIKit

extension CoreShell {
    func imageState(_ key: String) -> ImageStateView? {
        view.thread?.images.first { $0.key == key }?.state
    }
}

private func stateTag(_ state: ImageStateView?) -> String {
    switch state {
    case nil: "none"
    case .loading: "loading"
    case .ready: "ready"
    case .failed: "failed"
    }
}

/// Asks the core for the image of `key` when it is neither on its way nor failed nor held.
private struct LoadsImage: ViewModifier {
    @EnvironmentObject var core: CoreShell
    let key: String

    func body(content: Content) -> some View {
        let state = core.imageState(key)
        content.task(id: "\(key)|\(core.imageVersion)|\(stateTag(state))") {
            switch state {
            case .loading, .failed: return
            default: break
            }
            let redraw = key.hasPrefix("mermaid:") && state == nil
            if (core.image(key) == nil && !core.isBroken(key)) || redraw {
                core.send(.loadImage(key: key))
            }
        }
    }
}

extension View {
    func loadsImage(_ key: String) -> some View {
        modifier(LoadsImage(key: key))
    }
}

struct ImagePlaceholder: View {
    var size = CGSize(width: 120, height: 80)

    var body: some View {
        RoundedRectangle(cornerRadius: Theme.Radius.md)
            .fill(Theme.Palette.surfaceMuted)
            .frame(width: size.width, height: size.height)
            .overlay { ProgressView().controlSize(.small) }
    }
}

/// A local image of the transcript: the picture, a placeholder while it loads, or its source when it fails.
struct TranscriptImage: View {
    @EnvironmentObject var core: CoreShell
    let key: String
    let alt: String
    let source: String
    var maxHeight: CGFloat = 360
    var thumbnail: CGFloat?

    private var fallback: String { alt.isEmpty ? source : "\(alt) \(source)" }

    var body: some View {
        let state = core.imageState(key)
        let image = core.image(key)
        let failed = image == nil && (core.isBroken(key) || isFailed(state))
        Group {
            if let image {
                picture(image)
            } else if failed {
                Text(verbatim: fallback)
                    .font(.system(.footnote, design: .monospaced))
                    .foregroundStyle(Theme.Palette.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                ImagePlaceholder(
                    size: thumbnail.map { CGSize(width: $0, height: $0) } ?? CGSize(width: 120, height: 80))
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(fallback)
        .accessibilityValue(image != nil ? "loaded" : failed ? "failed" : "loading")
        .accessibilityIdentifier("image-\(key)")
        .loadsImage(key)
    }

    private func isFailed(_ state: ImageStateView?) -> Bool {
        if case .failed = state { return true }
        return false
    }

    @ViewBuilder
    private func picture(_ image: UIImage) -> some View {
        if let side = thumbnail {
            Image(uiImage: image)
                .resizable()
                .scaledToFill()
                .frame(width: side, height: side)
                .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.xl))
                .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl).stroke(Theme.Palette.line, lineWidth: 1))
        } else {
            Image(uiImage: image)
                .resizable()
                .scaledToFit()
                .frame(maxWidth: image.size.width, maxHeight: min(maxHeight, image.size.height))
                .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.md))
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// A Mermaid diagram drawn by the core, or its source and the error when drawing fails.
struct DiagramView: View {
    @EnvironmentObject var core: CoreShell
    let key: String
    let source: String

    var body: some View {
        let state = core.imageState(key)
        let image = core.image(key)
        Group {
            if case .failed(let message) = state {
                VStack(alignment: .leading, spacing: Theme.Space.xs) {
                    CodeBlock(
                        lines: source.split(separator: "\n", omittingEmptySubsequences: false).map {
                            [RunView(text: String($0), token: .plain)]
                        })
                    Text("Diagram could not be rendered: \(message)")
                        .font(.caption)
                        .foregroundStyle(Theme.Palette.error)
                }
                .accessibilityElement(children: .contain)
                .accessibilityValue("failed")
                .accessibilityIdentifier("diagram-\(key)")
            } else if let image, case .ready = state {
                ScrollView(.horizontal, showsIndicators: false) {
                    Image(uiImage: image)
                        .resizable()
                        .frame(width: image.size.width / 2, height: image.size.height / 2)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Diagram")
                .accessibilityValue("loaded")
                .accessibilityIdentifier("diagram-\(key)")
            } else {
                ImagePlaceholder()
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Diagram")
                    .accessibilityValue("loading")
                    .accessibilityIdentifier("diagram-\(key)")
            }
        }
        .loadsImage(key)
    }
}
