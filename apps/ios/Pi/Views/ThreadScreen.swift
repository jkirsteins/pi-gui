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
    var top: CGFloat
    var bottom: CGFloat
    var content: CGFloat
}

private func points(_ value: CGFloat) -> UInt32 { UInt32(clamping: Int(value.rounded())) }

private func phaseView(_ phase: ScrollPhase) -> ScrollPhaseView {
    switch phase {
    case .idle: .idle
    case .tracking: .tracking
    case .interacting: .interacting
    case .decelerating: .decelerating
    case .animating: .animating
    @unknown default: .idle
    }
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
    @State private var farFromBottom = false
    @State private var scrollEpoch = 0
    @State private var showsPanel = false
    @State private var draft = ""
    private var shown: Parts {
        Parts(composer: thread.composer, card: thread.card, readOnly: thread.readOnly)
    }

    private var jumpLabel: String? {
        switch thread.scroll.button {
        case .hidden: nil
        case .latest: "Jump to latest"
        case .newActivity: "New activity below"
        }
    }

    var body: some View {
        let (composer, card, readOnly) = (shown.composer, shown.card, shown.readOnly)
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
                    Color.clear.frame(height: 1).id("transcript-end")
                }
                .animation(.spring(duration: 0.35), value: lastMessageKey)
                .padding()
            }
            .background(Theme.Palette.main)
            .accessibilityIdentifier("transcript")
            .id(scrollEpoch)
            .defaultScrollAnchor(.bottom)
            // The core decides when to pin; this only measures and applies.
            .onScrollGeometryChange(for: ScrollMetrics.self) { geometry in
                ScrollMetrics(
                    top: geometry.visibleRect.minY, bottom: geometry.visibleRect.maxY,
                    content: geometry.contentSize.height)
            } action: { _, new in
                farFromBottom = new.content - new.bottom > 2 * (new.bottom - new.top)
                // Sent after the callback returns: the core's answer changes the whole screen.
                Task { @MainActor in
                    core.send(
                        .transcriptGeometry(
                            top: points(new.top), bottom: points(new.bottom), content: points(new.content)))
                }
            }
            .onScrollPhaseChange { _, new in
                Task { @MainActor in
                    core.send(.transcriptPhase(phase: phaseView(new)))
                }
            }
            .onChange(of: thread.scroll.toBottom) {
                // Every request gets one settle, tied to the request it follows; the core decides the retry.
                let request = thread.scroll.toBottom
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(150))
                    core.send(.transcriptSettle(request: request))
                }
                // A far scroll leaves the lazy stack blank while its height estimates settle, so a far jump
                // starts the scroll view again at the bottom, as opening the thread does.
                if farFromBottom {
                    farFromBottom = false
                    scrollEpoch += 1
                    return
                }
                proxy.scrollTo("transcript-end", anchor: .bottom)
            }
            .overlay(alignment: .bottom) {
                if let label = jumpLabel {
                    Button(label) { core.send(.jumpToLatest) }
                        .buttonStyle(.borderedProminent)
                        .minTouchTarget()
                        .padding(.bottom, Theme.Space.md)
                        .accessibilityIdentifier("jump-to-latest")
                }
            }
            .scrollDismissesKeyboard(.interactively)
        }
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
