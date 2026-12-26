import PiRemoteTypes
import SwiftUI

struct ThreadListView: View {
    @ObservedObject var core: CoreShell
    @State private var composing = false

    var body: some View {
        List {
            if !core.view.mergeQueue.isEmpty {
                MergeQueueSection(core: core)
                    .listRowInsets(
                        EdgeInsets(
                            top: Theme.Space.md, leading: Theme.Space.lg, bottom: Theme.Space.xs,
                            trailing: Theme.Space.lg)
                    )
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
            }
            ForEach(core.view.projects, id: \.id) { project in
                ProjectHeaderView(project: project, core: core) { composing = true }
                    .listRowInsets(
                        EdgeInsets(
                            top: Theme.Space.md, leading: Theme.Space.lg, bottom: Theme.Space.xs,
                            trailing: Theme.Space.lg)
                    )
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                ForEach(project.threads, id: \.id) { thread in
                    ThreadRowView(
                        thread: thread,
                        openTask: core.view.backlogAvailable
                            ? { task in core.send(.openBacklogTask(project: project.id, task: task)) } : nil
                    ) {
                        if core.view.thread?.id != thread.id { core.send(.openThread(thread: thread.id)) }
                    }
                    .listRowInsets(
                        EdgeInsets(
                            top: Theme.Space.xs, leading: Theme.Space.lg * 2, bottom: Theme.Space.xs,
                            trailing: Theme.Space.lg)
                    )
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                    .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                        if thread.canArchive {
                            Button("Archive", role: .destructive) { core.send(.archiveThread(thread: thread.id)) }
                                .accessibilityIdentifier("archive-\(thread.id)")
                        }
                    }
                    .contextMenu {
                        if thread.canArchive {
                            Button("Archive", systemImage: "archivebox") {
                                core.send(.archiveThread(thread: thread.id))
                            }
                            .accessibilityIdentifier("archive-menu-\(thread.id)")
                        }
                    }
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.Palette.sidebar)
        .toolbar {
            if core.view.backlogAvailable {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        core.send(.openBacklog)
                    } label: {
                        Image(systemName: "checklist")
                    }
                    .minTouchTarget()
                    .accessibilityLabel("Backlog")
                    .accessibilityIdentifier("backlog-open")
                }
            }
            if core.view.newThread.available {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        core.send(.openNewThread(project: nil))
                        composing = true
                    } label: {
                        Image(systemName: Theme.Icon.newThread)
                    }
                    .minTouchTarget()
                    .accessibilityLabel("New thread")
                    .accessibilityIdentifier("new-thread")
                }
            }
        }
        .sheet(isPresented: $composing) {
            NewThreadSheet(core: core)
                .environmentObject(core)
        }
        .sheet(isPresented: backlogShown) {
            BacklogSheet(core: core)
        }
        .sheet(isPresented: decisionsShown) {
            DecisionsSheet(core: core)
        }
        .sheet(isPresented: runMenuShown) {
            RunMenuSheet(core: core)
        }
        .sheet(isPresented: runShown) {
            RunOutputSheet(core: core)
        }
        .confirmationDialog(
            core.view.confirm?.title ?? "", isPresented: confirmShown, titleVisibility: .visible
        ) {
            if let confirm = core.view.confirm {
                Button(confirm.button, role: .destructive) { core.send(.confirmAction) }
            }
            Button("Cancel", role: .cancel) { core.send(.cancelConfirm) }
        }
    }

    private var backlogShown: Binding<Bool> {
        Binding(
            get: { core.view.backlog != nil },
            set: { if !$0 && core.view.backlog != nil { core.send(.closeBacklog) } })
    }

    private var decisionsShown: Binding<Bool> {
        Binding(
            get: { core.view.decisions?.project == true },
            set: { if !$0 && core.view.decisions != nil { core.send(.closeDecisions) } })
    }

    private var runMenuShown: Binding<Bool> {
        Binding(
            get: { core.view.runMenu != nil },
            set: { if !$0 && core.view.runMenu != nil { core.send(.closeRunMenu) } })
    }

    private var runShown: Binding<Bool> {
        Binding(
            get: { core.view.run != nil },
            set: { if !$0 && core.view.run != nil { core.send(.closeRun) } })
    }

    private var confirmShown: Binding<Bool> {
        Binding(
            get: { core.view.confirm != nil },
            set: { if !$0 && core.view.confirm != nil { core.send(.cancelConfirm) } })
    }
}
