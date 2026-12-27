import PiRemoteTypes
import SwiftUI

extension ItemView {
    var key: String {
        switch self {
        case .message(let index, _, _): "m\(index)"
        case .worked(let index, _): "w\(index)"
        case .reply(let index, _, _): "m\(index)"
        case .question(let index, _, _, _, _, _, _): "q\(index)"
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

struct ThreadScreen<Header: View>: View {
    @ObservedObject var core: CoreShell
    let thread: ThreadView
    let header: Header
    @State private var expanded: Set<UInt32> = []
    @State private var unfolded: Set<UInt32> = []
    @State private var position = ScrollPosition(edge: .bottom)
    @State private var showsPanel = false
    @State private var draft = ""
    private var shown: Parts {
        Parts(composer: thread.composer, card: thread.card, readOnly: thread.readOnly)
    }

    var body: some View {
        let (composer, card, readOnly) = (shown.composer, shown.card, shown.readOnly)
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
                    case .question(
                        let index, let id, let heading, let subtask, let from, let outcome, let sections
                    ):
                        QuestionView(
                            core: core, index: index, id: id, heading: heading, subtask: subtask, from: from,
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
            .animation(.spring(duration: 0.35), value: lastMessageKey)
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
        .safeAreaInset(edge: .top, spacing: 0) { header }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            VStack(spacing: 0) {
                if !thread.pills.isEmpty {
                    TaskPillRow(
                        core: core, pills: thread.pills, selectedPill: thread.selectedPill,
                        firstWaitingPill: thread.firstWaitingPill, lastWaitingPill: thread.lastWaitingPill)
                }
                if let readOnly {
                    ReadOnlyBox(core: core, readOnly: readOnly, card: card, stale: composer.stale)
                } else {
                    if let place = thread.mergeQueue {
                        MergeQueueStatus(core: core, thread: thread.id, place: place)
                    }
                    if !thread.queue.isEmpty || composer.editing {
                        QueuedMessages(
                            core: core, items: thread.queue, editing: composer.editing, draft: $draft)
                    }
                    ComposerBar(
                        core: core, thread: thread.id, composer: composer, card: card, text: $draft)
                }
            }
        }
        .background(Theme.Palette.main)
        .navigationTitle(thread.title)
        .navigationBarTitleDisplayMode(.inline)
        .navigationSubtitle(markLabel ?? "")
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

    private var lastMessageKey: String? {
        thread.items.last { if case .message = $0 { true } else { false } }?.key
    }

    private var markLabel: String? {
        core.view.projects.lazy.flatMap(\.threads).first { $0.id == thread.id }?.markLabel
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
