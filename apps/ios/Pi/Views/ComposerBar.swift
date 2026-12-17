import PiRemoteTypes
import SwiftUI

enum PrimaryAction: Equatable {
    case stop
    case steer(queue: Bool)
    case send(enabled: Bool)
}

func primaryAction(composer: ComposerView, hasInput: Bool) -> PrimaryAction {
    if !hasInput && composer.canStop { return .stop }
    if hasInput && composer.canSteer { return .steer(queue: composer.canQueue) }
    return .send(enabled: composer.canSend && hasInput)
}

#if DEBUG
    // Lets the UI tests draw the stale and pending states, which the demo never reaches.
    private func seamed(_ composer: ComposerView, _ card: CardView?) -> (ComposerView, CardView?) {
        var composer = composer
        var card = card
        for value in (ProcessInfo.processInfo.environment["PI_TEST_COMPOSER"] ?? "").split(separator: ",") {
            switch value {
            case "stale":
                composer.stale = true
                composer.canSend = false
                composer.canSteer = false
                composer.canQueue = false
                composer.canStop = false
                composer.running = false
                composer.error = "Not confirmed: the connection was lost."
            case "pending":
                composer.pending = true
                card?.pending = true
            case "attachments":
                composer.canAttach = true
                composer.attachments = [
                    ComposerAttachmentView(id: 1, kind: .image, name: "photo.jpg", size: 1000, key: "draft:1"),
                    ComposerAttachmentView(id: 2, kind: .file, name: "notes.txt", size: 2048, key: nil),
                ]
            case "uploading":
                composer.upload = UploadView(current: 1, count: 2, percent: 47)
                composer.pending = true
            case "many-options":
                card?.options = (1...10).map { "Option \($0)" }
            default:
                break
            }
        }
        return (composer, card)
    }
#endif

struct ComposerBar: View {
    @ObservedObject var core: CoreShell
    let thread: String
    let composer: ComposerView
    let card: CardView?
    @State private var text = ""

    private var shown: (ComposerView, CardView?) {
        #if DEBUG
            seamed(composer, card)
        #else
            (composer, card)
        #endif
    }

    var body: some View {
        let (composer, card) = shown
        let hasInput =
            !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || card?.ticked != nil
            || !composer.attachments.isEmpty
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            if let error = composer.error {
                Text(verbatim: error)
                    .font(.footnote)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("composer-error")
            }
            VStack(alignment: .leading, spacing: Theme.Space.sm) {
                if let card {
                    CardBar(core: core, card: card, stale: composer.stale)
                        .id(card.id)
                }
                if !composer.attachments.isEmpty {
                    ComposerAttachments(core: core, attachments: composer.attachments)
                }
                TextField(
                    "Ask pi to inspect the repo, run a fix, or continue the current thread...",
                    text: $text, axis: .vertical
                )
                .lineLimit(1...6)
                .padding(.horizontal, Theme.Space.xs)
                .disabled(composer.stale)
                .accessibilityIdentifier("composer-field")
                bottomRow(composer, hasInput: hasInput)
            }
            .padding(Theme.Space.sm)
            .background(Theme.Palette.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.xl))
            .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl).stroke(Theme.Palette.line, lineWidth: 1))
            .opacity(composer.stale ? 0.6 : 1)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("composer")
        }
        .padding(.horizontal, Theme.Space.md)
        .padding(.bottom, Theme.Space.sm)
        .background(Theme.Palette.main)
    }

    private func bottomRow(_ composer: ComposerView, hasInput: Bool) -> some View {
        HStack(spacing: Theme.Space.sm) {
            if let model = composer.model { chip(model, id: "composer-model") }
            if let level = composer.thinkingLevel { chip(level, id: "composer-thinking") }
            if let upload = composer.upload {
                uploadProgress(upload)
            } else if composer.running {
                ProgressView()
                    .controlSize(.small)
                    .accessibilityIdentifier("composer-running")
            }
            Spacer(minLength: 0)
            AttachMenu(core: core, thread: thread, enabled: composer.canAttach)
            let action = primaryAction(composer: composer, hasInput: hasInput)
            if case .steer(queue: true) = action {
                Button("Queue") { submit(.queue(text: text)) }
                    .buttonStyle(.bordered)
                    .minTouchTarget()
                    .accessibilityIdentifier("queue")
            }
            primaryButton(action, composer: composer)
        }
    }

    private func uploadProgress(_ upload: UploadView) -> some View {
        HStack(spacing: Theme.Space.xs) {
            ProgressView().controlSize(.small)
            Text(verbatim: "Uploading \(upload.current) of \(upload.count) - \(upload.percent)%")
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.muted)
                .lineLimit(1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Uploading \(upload.current) of \(upload.count) - \(upload.percent)%")
        .accessibilityIdentifier("composer-upload")
    }

    private func chip(_ label: String, id: String) -> some View {
        Text(verbatim: label)
            .font(Theme.Font.badge)
            .foregroundStyle(Theme.Palette.mutedStrong)
            .lineLimit(1)
            .truncationMode(.middle)
            .padding(.horizontal, Theme.Space.sm)
            .padding(.vertical, Theme.Space.xs)
            .background(Capsule().fill(Theme.Palette.surfaceMuted))
            .overlay(Capsule().stroke(Theme.Palette.line, lineWidth: 1))
            .accessibilityIdentifier(id)
    }

    private func primaryButton(_ action: PrimaryAction, composer: ComposerView) -> some View {
        let icon = action == .stop ? "stop.fill" : "arrow.up"
        let title: String
        let id: String
        var enabled = true
        switch action {
        case .stop: (title, id) = ("Stop", "stop")
        case .steer: (title, id) = ("Steer", "steer")
        case .send(let canSend): (title, id, enabled) = ("Send", "send", canSend)
        }
        let active = enabled && !composer.pending
        return ZStack {
            Button {
                switch action {
                case .stop: core.send(.stop)
                case .steer: submit(.steer(text: text))
                case .send: submit(.send(text: text))
                }
            } label: {
                Image(systemName: icon)
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(.white)
                    .opacity(composer.pending ? 0 : 1)
                    .frame(width: 32, height: 32)
                    .background(
                        RoundedRectangle(cornerRadius: Theme.Radius.md)
                            .fill(active ? Theme.Palette.accent : Theme.Palette.lineStrong)
                    )
                    .minTouchTarget()
            }
            .disabled(!active)
            .accessibilityLabel(title)
            .accessibilityIdentifier(id)
            if composer.pending {
                ProgressView()
                    .controlSize(.small)
                    .tint(.white)
                    .allowsHitTesting(false)
                    .accessibilityIdentifier("composer-pending")
            }
        }
    }

    private func submit(_ event: Event) {
        core.send(event)
        text = ""
    }
}
