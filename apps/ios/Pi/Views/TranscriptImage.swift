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
    case .held: "held"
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
            case .loading, .failed, .held: return
            default: break
            }
            let redraw = key.hasPrefix("mermaid:") && state == nil
            if core.image(key) == nil || redraw {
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

/// An image that is not there yet: how far it is, or its size and the tap that loads it.
struct ImagePlaceholder: View {
    @EnvironmentObject var core: CoreShell
    let key: String
    var size = CGSize(width: 120, height: 80)
    /// A named image takes no room until its size is known.
    var hidesUntilSized = false

    var body: some View {
        PlaceholderBox(
            progress: core.imageFiles.progress(key), state: core.imageState(key), size: size,
            hidesUntilSized: hidesUntilSized, load: { core.send(.loadLargeImage(key: key)) })
    }
}

private func megabytes(_ bytes: Int) -> String {
    String(format: "%.1f", Double(bytes) / 1_000_000)
}

private struct PlaceholderBox: View {
    @ObservedObject var progress: ImageProgress
    let state: ImageStateView?
    let size: CGSize
    let hidesUntilSized: Bool
    let load: () -> Void

    var body: some View {
        if case .held(let bytes) = state {
            box {
                VStack(spacing: Theme.Space.xs) {
                    Text(verbatim: "\(megabytes(Int(bytes))) MB")
                    Text("Tap to load")
                }
            }
            .contentShape(Rectangle())
            .onTapGesture(perform: load)
            .accessibilityAddTraits(.isButton)
        } else if let part = progress.part, let fraction = progress.fraction {
            box {
                VStack(spacing: Theme.Space.xs) {
                    ProgressView(value: fraction)
                        .progressViewStyle(.linear)
                        .accessibilityIdentifier("image-progress")
                    Text(verbatim: "\(megabytes(part.received)) of \(megabytes(part.total)) MB")
                        .accessibilityIdentifier("image-progress-text")
                }
                .padding(.horizontal, Theme.Space.sm)
            }
        } else if hidesUntilSized {
            Color.clear.frame(width: 0, height: 0)
        } else {
            box { ProgressView().controlSize(.small) }
        }
    }

    private func box(@ViewBuilder _ content: () -> some View) -> some View {
        RoundedRectangle(cornerRadius: Theme.Radius.md)
            .fill(Theme.Palette.surfaceMuted)
            .frame(width: size.width, height: size.height)
            .overlay {
                content()
                    .font(.caption)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .foregroundStyle(Theme.Palette.mutedStrong)
            }
    }
}

/// A local image of the transcript: the picture, a placeholder while it loads, or its source when it fails.
struct TranscriptImage: View {
    @EnvironmentObject var core: CoreShell
    @Environment(\.imageEntry) private var entry
    let key: String
    let alt: String
    let source: String
    var maxHeight: CGFloat = 360
    var thumbnail: CGFloat?
    /// An image that the text names by its path.
    var named = false

    private var fallback: String { alt.isEmpty ? source : "\(alt) \(source)" }

    var body: some View {
        let state = core.imageState(key)
        let image = core.image(key)
        let failed = image == nil && isFailed(state)
        Group {
            if let image {
                picture(image)
            } else if failed {
                if named {
                    Color.clear.frame(width: 0, height: 0)
                } else {
                    Text(verbatim: fallback)
                        .font(.system(.footnote, design: .monospaced))
                        .foregroundStyle(Theme.Palette.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                ImagePlaceholder(
                    key: key,
                    size: thumbnail.map { CGSize(width: $0, height: $0) } ?? CGSize(width: 120, height: 80),
                    hidesUntilSized: named
                )
                .onTapGesture(perform: open)
            }
        }
        .accessibilityElement(children: image == nil && !failed ? .contain : .ignore)
        .accessibilityLabel(fallback)
        .accessibilityValue(image != nil ? "loaded" : failed ? "failed" : isHeld(state) ? "held" : "loading")
        .accessibilityIdentifier("image-\(key)")
        .accessibilityAction(.default, open)
        .loadsImage(key)
    }

    private func open() {
        if let entry { core.send(.openImage(entry: entry, key: key)) }
    }

    private func isFailed(_ state: ImageStateView?) -> Bool {
        if case .failed = state { return true }
        return false
    }

    private func isHeld(_ state: ImageStateView?) -> Bool {
        if case .held = state { return true }
        return false
    }

    @ViewBuilder
    private func drawn(_ image: UIImage, fills: Bool) -> some View {
        if let file = core.imageFiles.animatedFile(key) {
            AnimatedImage(file: file, fills: fills)
                .aspectRatio(image.size, contentMode: fills ? .fill : .fit)
        } else {
            Image(uiImage: image)
                .resizable()
                .aspectRatio(contentMode: fills ? .fill : .fit)
        }
    }

    @ViewBuilder
    private func picture(_ image: UIImage) -> some View {
        if let side = thumbnail {
            drawn(image, fills: true)
                .frame(width: side, height: side)
                .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.xl))
                .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl).stroke(Theme.Palette.line, lineWidth: 1))
                .contentShape(Rectangle())
                .onTapGesture(perform: open)
        } else {
            drawn(image, fills: false)
                .frame(maxWidth: image.size.width, maxHeight: min(maxHeight, image.size.height))
                .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.md))
                .contentShape(Rectangle())
                .onTapGesture(perform: open)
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
                ImagePlaceholder(key: key)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Diagram")
                    .accessibilityValue("loading")
                    .accessibilityIdentifier("diagram-\(key)")
            }
        }
        .loadsImage(key)
    }
}
