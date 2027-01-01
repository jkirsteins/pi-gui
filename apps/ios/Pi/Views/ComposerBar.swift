import PiRemoteTypes
import SwiftUI

enum PrimaryAction: Equatable {
    case stop(enabled: Bool)
    case steer(queue: Bool)
    case send(enabled: Bool)
    case queue(enabled: Bool)
}

func primaryAction(composer: ComposerView, hasInput: Bool) -> PrimaryAction {
    if composer.editing { return .queue(enabled: composer.canQueue && hasInput) }
    // A stopping thread keeps its Stop in place, disabled, rather than a disabled Send.
    if !hasInput && (composer.canStop || composer.stopping) { return .stop(enabled: !composer.stopping) }
    if hasInput && composer.canSteer { return .steer(queue: composer.canQueue) }
    return .send(enabled: composer.canSend && hasInput)
}

struct ComposerBar: View {
    @ObservedObject var core: CoreShell
    let thread: String
    let composer: ComposerView
    let card: CardView?
    @Binding var text: String

    var body: some View {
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
                if !composer.attachments.isEmpty {
                    ComposerAttachments(core: core, attachments: composer.attachments) {
                        core.send(.removeAttachment(id: $0))
                    }
                }
                TextField(
                    "Ask pi to inspect the repo, run a fix, or continue the current thread...",
                    text: $text, axis: .vertical
                )
                .lineLimit(1...6)
                .padding(.horizontal, Theme.Space.xs)
                .accessibilityIdentifier("composer-field")
                .onChange(of: composer.fill?.id) { _, _ in
                    if let fill = composer.fill { text = fill.text }
                }
                .onChange(of: text) { _, new in
                    core.send(.editDraft(thread: thread, text: new))
                }
                bottomRow(composer, hasInput: hasInput)
            }
            .padding(Theme.Space.sm)
            .glassEffect(.regular, in: .rect(cornerRadius: Theme.Radius.xl))
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("composer")
        }
        .padding(.horizontal, Theme.Space.md)
        .padding(.bottom, Theme.Space.sm)
    }

    private func bottomRow(_ composer: ComposerView, hasInput: Bool) -> some View {
        HStack(spacing: Theme.Space.sm) {
            modelControl(composer)
            thinkingControl(composer)
            if composer.stopping {
                stoppingMark
            } else if let upload = composer.upload {
                uploadProgress(upload)
            } else if composer.running {
                ProgressView()
                    .controlSize(.small)
                    .accessibilityIdentifier("composer-running")
            }
            Spacer(minLength: 0)
            AttachMenu(identifier: "composer-attach", enabled: composer.canAttach) { picked in
                core.send(
                    .attach(
                        thread: thread, kind: picked.kind == .image ? .image : .file, name: picked.name,
                        bytes: [UInt8](picked.bytes)))
            }
            let action = primaryAction(composer: composer, hasInput: hasInput)
            if case .steer(queue: true) = action {
                Button("Queue") { submit(.queue(text: text)) }
                    .buttonStyle(.bordered)
                    .minTouchTarget()
                    .accessibilityIdentifier("queue")
            }
            primaryButton(action, composer: composer, hasInput: hasInput)
        }
    }

    @ViewBuilder
    private func modelControl(_ composer: ComposerView) -> some View {
        if !composer.models.isEmpty {
            Menu {
                ForEach(Array(composer.models.enumerated()), id: \.offset) { _, entry in
                    Button(entry.label) {
                        core.send(.pickThreadModel(provider: entry.provider, model: entry.model))
                    }
                }
            } label: {
                ComposerChip(label: composer.model ?? "Choose model").minTouchTarget()
            }
            .disabled(!composer.canPick)
            .accessibilityIdentifier("composer-model")
        } else if let model = composer.model {
            ComposerChip(label: model).accessibilityIdentifier("composer-model")
        }
    }

    @ViewBuilder
    private func thinkingControl(_ composer: ComposerView) -> some View {
        if !composer.thinkingLevels.isEmpty {
            Menu {
                ForEach(composer.thinkingLevels, id: \.self) { level in
                    Button(level) { core.send(.pickThreadThinking(level: level)) }
                }
            } label: {
                ComposerChip(label: composer.thinkingLevel ?? "Thinking").minTouchTarget()
            }
            .disabled(!composer.canPick)
            .accessibilityIdentifier("composer-thinking")
        } else if let level = composer.thinkingLevel {
            ComposerChip(label: level).accessibilityIdentifier("composer-thinking")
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

    private var stoppingMark: some View {
        HStack(spacing: Theme.Space.xs) {
            ProgressView().controlSize(.small)
            Text(verbatim: "Stopping...")
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.muted)
                .lineLimit(1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Stopping...")
        .accessibilityIdentifier("composer-running")
    }

    /// Whether the send button shows the pending mark. Stop never does.
    private func isBusy(_ action: PrimaryAction, composer: ComposerView, hasInput: Bool) -> Bool {
        if case .stop = action { return false }
        return composer.pending && !hasInput
    }

    private func primaryButton(_ action: PrimaryAction, composer: ComposerView, hasInput: Bool) -> some View {
        let icon: String
        if case .stop = action { icon = "stop.fill" } else { icon = "arrow.up" }
        let title: String
        let id: String
        var enabled = true
        switch action {
        case .stop(let canStop): (title, id, enabled) = ("Stop", "stop", canStop)
        case .steer: (title, id) = ("Steer", "steer")
        case .send(let canSend): (title, id, enabled) = ("Send", "send", canSend)
        case .queue(let canQueue): (title, id, enabled) = ("Queue", "queue", canQueue)
        }
        let busy = isBusy(action, composer: composer, hasInput: hasInput)
        let active = enabled && !busy
        return ZStack {
            Button {
                switch action {
                case .stop: core.send(.stop)
                case .steer: submit(.steer(text: text))
                case .send: submit(.send(text: text))
                case .queue: submit(.queue(text: text))
                }
            } label: {
                Image(systemName: icon)
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(.white)
                    .opacity(busy ? 0 : 1)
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
            if busy {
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

struct ComposerChip: View {
    let label: String

    var body: some View {
        Text(verbatim: label)
            .font(Theme.Font.badge)
            .foregroundStyle(Theme.Palette.mutedStrong)
            .lineLimit(1)
            .truncationMode(.middle)
            .padding(.horizontal, Theme.Space.sm)
            .padding(.vertical, Theme.Space.xs)
            .background(Capsule().fill(Theme.Palette.surfaceMuted))
            .overlay(Capsule().stroke(Theme.Palette.line, lineWidth: 1))
    }
}
