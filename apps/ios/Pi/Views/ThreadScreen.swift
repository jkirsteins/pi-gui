import PiRemoteTypes
import SwiftUI

extension ItemView {
    var key: String {
        switch self {
        case .message(let index, _, _): "m\(index)"
        case .worked(let index, _): "w\(index)"
        case .reply(let index, _, _): "m\(index)"
        case .question(let index, _, _, _, _, _): "q\(index)"
        case .decision(let index, _, _, _, _, _, _, _): "d\(index)"
        case .tools(_, _, let tools): "t\(tools.first?.index ?? 0)"
        }
    }
}

private struct ScrollMetrics: Equatable {
    var visibleBottom: CGFloat
    var content: CGFloat
    var container: CGFloat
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
                    button: ReadOnlyButton(label: "Chat with Lead", target: "demo-1"))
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
    @State private var position = ScrollPosition(edge: .bottom)
    @State private var showsPanel = false
    @State private var draft = ""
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
                        case .decision(
                            let index, let decidedBy, let label, let subtask, let what, let why, let cost, let impact
                        ):
                            DecisionEntryView(
                                index: index, decidedBy: decidedBy, label: label, subtask: subtask,
                                lines: [("What", what), ("Why", why), ("Cost", cost), ("Impact", impact)])
                        case .tools(let summary, _, let tools):
                            ToolGroupView(summary: summary, tools: tools, expanded: $expanded)
                        }
                    }
                    if let card {
                        CardBar(core: core, card: card, stale: composer.stale)
                            .id(card.id)
                    }
                }
                .padding()
            }
            .background(Theme.Palette.main)
            .accessibilityIdentifier("transcript")
            .defaultScrollAnchor(.bottom)
            .scrollPosition($position)
            // The lazy stack swaps estimated heights for real ones; scroll to the edge, not to an id.
            .onScrollGeometryChange(for: ScrollMetrics.self) { geometry in
                ScrollMetrics(
                    visibleBottom: geometry.visibleRect.maxY, content: geometry.contentSize.height,
                    container: geometry.containerSize.height)
            } action: { old, new in
                if old.container != new.container || old.content != new.content,
                    old.visibleBottom >= old.content - 1
                {
                    position.scrollTo(edge: .bottom)
                }
            }
            .scrollDismissesKeyboard(.interactively)
            if !thread.pills.isEmpty {
                TaskPillRow(
                    core: core, pills: thread.pills, selectedPill: thread.selectedPill,
                    firstWaitingPill: thread.firstWaitingPill, lastWaitingPill: thread.lastWaitingPill)
            }
            if let readOnly {
                ReadOnlyBox(core: core, readOnly: readOnly, card: card, stale: composer.stale)
            } else {
                if !thread.queue.isEmpty || composer.editing {
                    QueuedMessages(core: core, items: thread.queue, editing: composer.editing, draft: $draft)
                }
                ComposerBar(core: core, thread: thread.id, composer: composer, card: card, text: $draft)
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
        .toolbar {
            if thread.canDecide {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Decisions") { core.send(.openThreadDecisions) }
                        .minTouchTarget()
                        .accessibilityIdentifier("thread-decisions")
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    showsPanel = true
                } label: {
                    Image(systemName: "sidebar.right")
                }
                .accessibilityLabel("Side panel")
                .minTouchTarget()
                .accessibilityIdentifier("side-panel-button")
            }
        }
        .sheet(isPresented: $showsPanel) {
            SidePanelSheet(core: core, isPresented: $showsPanel)
                .environmentObject(core)
        }
        .sheet(isPresented: decisionsShown) {
            DecisionsSheet(core: core)
        }
    }

    private var decisionsShown: Binding<Bool> {
        Binding(
            get: { core.view.decisions?.project == false },
            set: { if !$0 && core.view.decisions != nil { core.send(.closeDecisions) } })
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
