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
    @State private var showsPanel = false
    @State private var draft: String
    private var shown: Parts {
        Parts(composer: thread.composer, card: thread.card, readOnly: thread.readOnly)
    }

    init(core: CoreShell, thread: ThreadView, header: Header) {
        self.core = core
        self.thread = thread
        self.header = header
        _draft = State(initialValue: thread.composer.draft)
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
        Group {
            if thread.loading {
                loadingMark
            } else {
                transcript(composer: composer, card: card)
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) { header }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            VStack(spacing: 0) {
                if !thread.pills.isEmpty {
                    TaskPillRow(
                        core: core, pills: thread.pills, selectedPill: thread.selectedPill,
                        firstWaitingPill: thread.firstWaitingPill, lastWaitingPill: thread.lastWaitingPill)
                }
                if let card = thread.mcpCard {
                    McpCardBar(core: core, card: card, stale: composer.stale)
                        .padding(.horizontal, Theme.Space.sm)
                        .padding(.bottom, Theme.Space.xs)
                        .id(card.wait)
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
        .fullScreenCover(isPresented: showsViewer) {
            ImageViewerCover()
                .environmentObject(core)
        }
    }

    private var showsViewer: Binding<Bool> {
        Binding(get: { thread.viewer != nil }, set: { if !$0 { core.send(.closeViewer) } })
    }

    private var loadingMark: some View {
        VStack(spacing: Theme.Space.md) {
            ProgressView()
            Text("Loading history...")
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.Palette.main)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("transcript-loading")
    }

    private var refreshingMark: some View {
        HStack(spacing: Theme.Space.sm) {
            ProgressView().controlSize(.small)
            Text("Refreshing...")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal, Theme.Space.md)
        .padding(.vertical, Theme.Space.xs)
        .background(.regularMaterial, in: Capsule())
        .padding(.top, Theme.Space.sm)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("transcript-refreshing")
    }

    private func transcript(composer: ComposerView, card: CardView?) -> some View {
        ScrollViewReader { proxy in
            let scroll = ScrollView {
                // Not a lazy stack: a lazy stack guesses the height of rows it has not drawn, and the bottom
                // anchor then rests on the guess. That showed as an empty screen or as empty space under the
                // last row.
                VStack(alignment: .leading, spacing: Theme.Space.md) {
                    if thread.hasOlder {
                        olderRow
                    }
                    ForEach(thread.items, id: \.key) { item in
                        row(item)
                    }
                    if let card {
                        CardBar(core: core, card: card, stale: composer.stale)
                            .id(card.id)
                    }
                    ForEach(thread.failed, id: \.id) { message in
                        FailedRow(core: core, message: message)
                    }
                    ForEach(thread.waiting, id: \.id) { message in
                        WaitingRow(core: core, message: message)
                    }
                    // The end row holds the bottom padding, so a scroll to it reaches the real end.
                    Color.clear.frame(height: 1).padding(.bottom).id("transcript-end")
                }
                .animation(.spring(duration: 0.35), value: lastMessageKey)
                .padding([.horizontal, .top])
            }
            .background(Theme.Palette.main)
            .accessibilityIdentifier("transcript")
            .overlay(alignment: .top) {
                if thread.refreshing { refreshingMark }
            }
            .defaultScrollAnchor(.bottom)
            // A scroll view created with its rows present stops short of the bottom on iOS 26.
            .onAppear { proxy.scrollTo("transcript-end", anchor: .bottom) }

            following(reporting(scroll), proxy: proxy)
                .overlay(alignment: .bottom) { jumpButton }
                .scrollDismissesKeyboard(.interactively)
        }
    }

    // The core decides when to pin; this only measures and applies.
    private func reporting(_ content: some View) -> some View {
        content
            .onScrollGeometryChange(for: ScrollMetrics.self) { geometry in
                // The visible rect is the whole scroll view, also its parts under the header, the composer and
                // the keyboard. The insets take those parts off.
                ScrollMetrics(
                    top: geometry.visibleRect.minY + geometry.contentInsets.top,
                    bottom: geometry.visibleRect.maxY - geometry.contentInsets.bottom,
                    content: geometry.contentSize.height)
            } action: { _, new in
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
    }

    private func following(_ content: some View, proxy: ScrollViewProxy) -> some View {
        content
            .onChange(of: thread.scroll.toBottom) {
                // Every request gets one settle, tied to the request it follows; the core decides the retry.
                let request = thread.scroll.toBottom
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(150))
                    core.send(.transcriptSettle(request: request))
                }
                proxy.scrollTo("transcript-end", anchor: .bottom)
            }
            .onChange(of: thread.scroll.toContext) {
                if let index = thread.card?.context {
                    withAnimation { proxy.scrollTo("q\(index)", anchor: .top) }
                }
            }
    }

    @ViewBuilder
    private var jumpButton: some View {
        if let label = jumpLabel {
            Button(label) { core.send(.jumpToLatest) }
                .buttonStyle(.borderedProminent)
                .minTouchTarget()
                .padding(.bottom, Theme.Space.md)
                .accessibilityIdentifier("jump-to-latest")
        }
    }

    @ViewBuilder
    private func row(_ item: ItemView) -> some View {
        switch item {
        case .message(let index, let blocks, let attachments):
            MessageView(index: index, blocks: blocks, attachments: attachments)
        case .worked(let index, let label):
            WorkedLine(index: index, label: label)
        case .reply(let index, let streaming, let blocks):
            ReplyView(index: index, blocks: blocks)
            if streaming { StreamingMark(index: index) }
        case .question(let index, let id, let heading, let subtask, let from, let outcome, let sections):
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
        .id(thread.firstIndex)
        .onScrollVisibilityChange { visible in
            if visible && !thread.loadingOlder { core.send(.loadOlder) }
        }
    }
}
