import PiRemoteTypes
import SwiftUI

/// A project's icon, or a folder symbol when it has none or it failed.
struct ProjectIcon: View {
    @EnvironmentObject var core: CoreShell
    let key: String?
    let identifier: String
    var side: CGFloat = 20

    private func state(_ key: String) -> ImageStateView? {
        core.view.icons.first { $0.key == key }?.state
    }

    private func stateTag(_ key: String) -> String {
        switch state(key) {
        case nil: "none"
        case .loading: "loading"
        case .held: "held"
        case .ready: "ready"
        case .failed: "failed"
        }
    }

    var body: some View {
        let image = key.flatMap { core.image($0) }
        Group {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.sm))
            } else {
                Image(systemName: Theme.Icon.folder)
                    .foregroundStyle(Theme.Palette.mutedStrong)
            }
        }
        .frame(width: side, height: side)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Project icon")
        .accessibilityValue(image != nil ? "image" : "folder")
        .accessibilityIdentifier(identifier)
        .task(id: "\(key ?? "")|\(core.imageVersion)|\(key.map(stateTag) ?? "")") {
            guard let key else { return }
            switch state(key) {
            case .loading, .failed, .held: return
            default: break
            }
            if core.image(key) == nil {
                core.send(.loadImage(key: key))
            }
        }
    }
}
