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

struct ComposerBar: View {
    @ObservedObject var core: CoreShell
    let composer: ComposerView
    let card: CardView?
    @State private var text = ""

    var body: some View {
        let hasInput = !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || card?.ticked != nil
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            if let error = composer.error {
                Text(verbatim: error)
                    .font(.footnote)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("composer-error")
            }
            VStack(alignment: .leading, spacing: Theme.Space.sm) {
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
            if composer.running {
                ProgressView()
                    .controlSize(.small)
                    .accessibilityIdentifier("composer-running")
            }
            Spacer(minLength: 0)
            Button {
            } label: {
                Image(systemName: "plus")
                    .foregroundStyle(Theme.Palette.muted)
                    .minTouchTarget()
            }
            .disabled(true)
            .accessibilityLabel("Attach files")
            .accessibilityIdentifier("composer-attach")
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
