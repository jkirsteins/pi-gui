import PiRemoteTypes
import SwiftUI

extension ItemView {
    var key: String {
        switch self {
        case .message(let index, _): "m\(index)"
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
                        case .message(let index, let text):
                            MessageView(index: index, text: text)
                        case .reply(let index, _, let blocks):
                            ReplyView(index: index, blocks: blocks)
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
            VStack(spacing: 0) {
                if let card = thread.card {
                    CardBar(core: core, card: card)
                }
                if !thread.pills.isEmpty {
                    TaskPillRow(core: core, pills: thread.pills)
                }
                if let readOnly = thread.readOnly {
                    ReadOnlyBox(core: core, readOnly: readOnly)
                } else {
                    ComposerBar(core: core, composer: thread.composer)
                }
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
