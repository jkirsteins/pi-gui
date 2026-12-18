import PiRemoteTypes
import SwiftUI

extension ItemView {
    var key: String {
        switch self {
        case .message(let index, _, _): "m\(index)"
        case .worked(let index, _): "w\(index)"
        case .reply(let index, _, _): "m\(index)"
        case .question(let index, _, _, _, _, _): "q\(index)"
        case .tools(_, _, let tools): "t\(tools.first?.index ?? 0)"
        }
    }
}

private struct ScrollMetrics: Equatable {
    var offset: CGFloat
    var container: CGFloat
    var content: CGFloat
}

private struct Parts {
    var composer: ComposerView
    var card: CardView?
    var readOnly: ReadOnlyView?
}

#if DEBUG
    // Lets the UI tests draw states the demo never reaches.
    private func seamed(_ parts: Parts) -> Parts {
        var composer = parts.composer
        var card = parts.card
        var readOnly = parts.readOnly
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
            case "read-only":
                readOnly = ReadOnlyView(
                    notice: "Subagents are read-only. The Lead Agent coordinates with them as necessary.",
                    lead: "demo-1")
            default:
                break
            }
        }
        return Parts(composer: composer, card: card, readOnly: readOnly)
    }
#endif

struct ThreadScreen: View {
    @ObservedObject var core: CoreShell
    let thread: ThreadView
    @State private var expanded: Set<UInt32> = []
    @State private var unfolded: Set<UInt32> = []
    private static let endID = "transcript-end"
    #if DEBUG
        @State private var cardHeld = (ProcessInfo.processInfo.environment["PI_TEST_COMPOSER"] ?? "")
            .split(separator: ",").contains("late-card")
    #endif

    private var shown: Parts {
        let parts = Parts(composer: thread.composer, card: thread.card, readOnly: thread.readOnly)
        #if DEBUG
            var seam = seamed(parts)
            if cardHeld { seam.card = nil }
            return seam
        #else
            return parts
        #endif
    }

    var body: some View {
        let (composer, card, readOnly) = (shown.composer, shown.card, shown.readOnly)
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: Theme.Space.md) {
                        if thread.hasOlder {
                            olderRow
                        }
                        ForEach(thread.items, id: \.key) { item in
                            switch item {
                            case .message(let index, let blocks, let attachments):
                                MessageView(index: index, blocks: blocks, attachments: attachments)
                            case .worked(let index, let label):
                                WorkedLine(index: index, label: label)
                            case .reply(let index, let streaming, let blocks):
                                ReplyView(index: index, blocks: blocks)
                                if streaming { StreamingMark(index: index) }
                            case .question(let index, let id, let heading, let subtask, let outcome, let sections):
                                QuestionView(
                                    core: core, index: index, id: id, heading: heading, subtask: subtask,
                                    outcome: outcome, sections: sections, unfolded: $unfolded)
                            case .tools(let summary, _, let tools):
                                ToolGroupView(summary: summary, tools: tools, expanded: $expanded)
                            }
                        }
                        if let card {
                            CardBar(core: core, card: card, stale: composer.stale)
                                .id(card.id)
                        }
                        Color.clear.frame(height: 0).id(Self.endID)
                    }
                    .padding()
                }
                .background(Theme.Palette.main)
                .accessibilityIdentifier("transcript")
                .defaultScrollAnchor(.bottom)
                .onScrollGeometryChange(for: ScrollMetrics.self) { geometry in
                    ScrollMetrics(
                        offset: geometry.contentOffset.y, container: geometry.containerSize.height,
                        content: geometry.contentSize.height)
                } action: { old, new in
                    let sizeChanged = old.container != new.container || old.content != new.content
                    if sizeChanged, old.offset + old.container >= old.content - 4 {
                        proxy.scrollTo(Self.endID, anchor: .bottom)
                    }
                }
                .scrollDismissesKeyboard(.interactively)
            }
            if !thread.pills.isEmpty {
                TaskPillRow(
                    core: core, pills: thread.pills, selectedPill: thread.selectedPill,
                    firstWaitingPill: thread.firstWaitingPill, lastWaitingPill: thread.lastWaitingPill)
            }
            if let readOnly {
                ReadOnlyBox(core: core, readOnly: readOnly, card: card, stale: composer.stale)
            } else {
                ComposerBar(core: core, thread: thread.id, composer: composer, card: card)
            }
        }
        #if DEBUG
            .task {
                if cardHeld {
                    try? await Task.sleep(for: .seconds(3))
                    cardHeld = false
                }
            }
        #endif
        .background(Theme.Palette.main)
        .navigationTitle(thread.title)
        .navigationBarTitleDisplayMode(.inline)
    }

    private var olderRow: some View {
        HStack {
            Spacer()
            if thread.loadingOlder { ProgressView() }
            Spacer()
        }
        .frame(minHeight: 24)
        .id(thread.entries.first?.index)
        .onAppear {
            if !thread.loadingOlder { core.send(.loadOlder) }
        }
    }
}
