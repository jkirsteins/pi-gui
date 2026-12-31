import PiRemoteTypes
import SwiftUI

struct ThreadListView: View {
    @ObservedObject var core: CoreShell
    @Binding var composing: Bool
    var detail: String?
    let showBacklog: () -> Void

    var body: some View {
        List {
            if let detail {
                Text(verbatim: detail)
                    .font(Theme.Font.bannerDetail)
                    .foregroundStyle(Theme.Palette.mutedStrong)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("banner-detail")
                    .listRowInsets(
                        EdgeInsets(
                            top: 0, leading: Theme.Space.lg, bottom: Theme.Space.sm, trailing: Theme.Space.lg)
                    )
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
            }
            MergeQueueSection(core: core)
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
                            ? { task in
                                core.send(.openBacklogTask(project: project.id, task: task))
                                showBacklog()
                            } : nil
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
                    .swipeActions(edge: .leading, allowsFullSwipe: true) {
                        if let action = thread.pauseAction {
                            pauseButton(action, thread: thread.id)
                                .tint(Theme.Palette.accent)
                                .accessibilityIdentifier("pause-\(thread.id)")
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                        if thread.canArchive {
                            // A destructive action makes the list slide the row away at once, so it is only for
                            // an archive that takes the row out of the view in the same step.
                            Button("Archive", role: thread.archiveAsks ? nil : .destructive) {
                                core.send(.archiveThread(thread: thread.id))
                            }
                            .tint(Theme.Palette.accent)
                            .accessibilityIdentifier("archive-\(thread.id)")
                        }
                    }
                    .contextMenu {
                        if let action = thread.pauseAction {
                            pauseButton(action, thread: thread.id)
                                .accessibilityIdentifier("pause-menu-\(thread.id)")
                        }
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
        // Every row sets its own height. A lane header of the merge queue is lower than the default.
        .environment(\.defaultMinListRowHeight, 1)
        .animation(.default, value: core.view.projects.flatMap { $0.threads.map(\.id) })
        .scrollContentBackground(.hidden)
        .background(Theme.Palette.sidebar)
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

    private func pauseButton(_ action: PauseActionView, thread: String) -> some View {
        let (title, icon) =
            switch action {
            case .pause: ("Pause", Theme.Icon.paused)
            case .resume: ("Resume", Theme.Icon.resume)
            case .resumeAnyway: ("Resume anyway", Theme.Icon.resume)
            }
        return Button(title, systemImage: icon) {
            core.send(action == .pause ? .pauseThread(thread: thread) : .resumeThread(thread: thread))
        }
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
