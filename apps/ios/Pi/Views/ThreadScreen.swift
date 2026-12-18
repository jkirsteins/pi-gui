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

struct ThreadScreen: View {
    @ObservedObject var core: CoreShell
    let thread: ThreadView
    @State private var expanded: Set<UInt32> = []
    @State private var unfolded: Set<UInt32> = []

    var body: some View {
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
                        case .tools(let summary, _, let tools):
                            ToolGroupView(summary: summary, tools: tools, expanded: $expanded)
                        }
                    }
                }
                .padding()
            }
            .background(Theme.Palette.main)
            .accessibilityIdentifier("transcript")
            .defaultScrollAnchor(.bottom)
            if !thread.pills.isEmpty {
                TaskPillRow(
                    core: core, pills: thread.pills, selectedPill: thread.selectedPill,
                    firstWaitingPill: thread.firstWaitingPill, lastWaitingPill: thread.lastWaitingPill)
            }
            if let readOnly = thread.readOnly {
                ReadOnlyBox(
                    core: core, readOnly: readOnly, card: thread.card, stale: thread.composer.stale)
            } else {
                ComposerBar(core: core, thread: thread.id, composer: thread.composer, card: thread.card)
            }
        }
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
