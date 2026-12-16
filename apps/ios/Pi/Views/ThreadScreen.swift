import PiRemoteTypes
import SwiftUI

extension ItemView {
    var key: String {
        switch self {
        case .message(let index, _): "m\(index)"
        case .reply(let index, _, _): "m\(index)"
        case .tools(_, _, let tools): "t\(tools.first?.index ?? 0)"
        }
    }
}

struct ThreadScreen: View {
    @ObservedObject var core: CoreShell
    let thread: ThreadView
    @State private var expanded: Set<UInt32> = []

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
                if thread.hasOlder {
                    olderRow
                }
                ForEach(thread.items, id: \.key) { item in
                    switch item {
                    case .message(let index, let text):
                        MessageView(index: index, text: text)
                    case .reply(let index, _, let blocks):
                        ReplyView(index: index, blocks: blocks)
                    case .tools(let summary, _, let tools):
                        ToolGroupView(summary: summary, tools: tools, expanded: $expanded)
                    }
                }
            }
            .padding()
        }
        .accessibilityIdentifier("transcript")
        .defaultScrollAnchor(.bottom)
        .navigationTitle(thread.title)
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            ComposerBar(core: core, composer: thread.composer)
        }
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
