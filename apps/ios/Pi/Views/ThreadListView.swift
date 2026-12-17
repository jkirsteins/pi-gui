import PiRemoteTypes
import SwiftUI

struct ThreadListView: View {
    @ObservedObject var core: CoreShell

    var body: some View {
        List {
            ForEach(core.view.projects, id: \.id) { project in
                ProjectHeaderView(project: project)
                    .listRowInsets(
                        EdgeInsets(
                            top: Theme.Space.md, leading: Theme.Space.lg, bottom: Theme.Space.xs,
                            trailing: Theme.Space.lg)
                    )
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                ForEach(project.threads, id: \.id) { thread in
                    ThreadRowView(thread: thread) { core.send(.openThread(thread: thread.id)) }
                        .listRowInsets(
                            EdgeInsets(
                                top: Theme.Space.xs, leading: Theme.Space.lg * 2, bottom: Theme.Space.xs,
                                trailing: Theme.Space.lg)
                        )
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.Palette.sidebar)
    }
}
