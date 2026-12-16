import PiRemoteTypes
import SwiftUI

struct ThreadListView: View {
    @ObservedObject var core: CoreShell

    var body: some View {
        List {
            ForEach(core.view.projects, id: \.id) { project in
                Section {
                    ForEach(project.threads, id: \.id) { thread in
                        Button {
                            core.send(.openThread(thread: thread.id))
                        } label: {
                            ThreadRowView(thread: thread)
                        }
                        .accessibilityIdentifier("thread-\(thread.id)")
                    }
                } header: {
                    Text(verbatim: project.name)
                }
            }
        }
    }
}

private struct ThreadRowView: View {
    let thread: ThreadRow

    var body: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: thread.title)
                    .foregroundStyle(.primary)
                HStack(spacing: 6) {
                    if let status {
                        Text(verbatim: status)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    if let stage = thread.stage {
                        Text(verbatim: stage)
                            .font(.caption2)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Capsule().fill(Color.accentColor.opacity(0.15)))
                    }
                    if let task = thread.backlogTask {
                        Text(verbatim: task)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            Spacer()
            if thread.needsYou {
                Image(systemName: "circle.fill")
                    .foregroundStyle(.orange)
                    .accessibilityLabel("Needs you")
            }
        }
    }

    private var status: String? {
        switch thread.status {
        case .running: "Running"
        case .failed: "Failed"
        case .idle: nil
        }
    }
}
