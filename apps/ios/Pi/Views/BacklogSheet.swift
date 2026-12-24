import PiRemoteTypes
import SwiftUI

/// The backlog of a project: search, sort, group and filter the tasks, and open one.
struct BacklogSheet: View {
    @ObservedObject var core: CoreShell
    @State private var query = ""

    var body: some View {
        NavigationStack {
            Group {
                if let backlog = core.view.backlog {
                    list(backlog)
                } else {
                    Color.clear
                }
            }
            .background(Theme.Palette.main)
            .navigationTitle(core.view.backlog?.title ?? "Backlog")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { core.send(.closeBacklog) }
                        .accessibilityIdentifier("backlog-close")
                }
            }
            .searchable(
                text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search tasks"
            )
            .onChange(of: query) { _, text in
                if let backlog = core.view.backlog, backlog.query != text {
                    core.send(.searchBacklog(query: text))
                }
            }
            .onChange(of: core.view.backlog?.query) { _, text in
                if let text, text != query { query = text }
            }
            .onAppear { query = core.view.backlog?.query ?? "" }
            .navigationDestination(isPresented: detailShown) {
                if let detail = core.view.backlog?.detail {
                    BacklogDetailScreen(
                        detail: detail, project: core.view.backlog?.project ?? "", core: core)
                }
            }
        }
    }

    private var detailShown: Binding<Bool> {
        Binding(
            get: { core.view.backlog?.detail != nil },
            set: { if !$0 && core.view.backlog?.detail != nil { core.send(.closeBacklogTask) } })
    }

    private func list(_ backlog: BacklogView) -> some View {
        VStack(spacing: 0) {
            controls(backlog)
            chips(backlog)
            if let message = backlog.message {
                messageView(message)
            } else {
                List {
                    ForEach(backlog.groups, id: \.key) { group in
                        Section {
                            ForEach(group.tasks, id: \.id) { task in
                                row(task, project: backlog.project)
                            }
                        } header: {
                            if backlog.headers {
                                Text(verbatim: group.label)
                                    .accessibilityIdentifier("backlog-group-\(group.key)")
                            }
                        }
                    }
                }
                .listStyle(.plain)
            }
        }
    }

    private func controls(_ backlog: BacklogView) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Space.sm) {
                projectMenu(backlog)
                sortMenu(backlog)
                groupMenu(backlog)
                filterMenu(backlog)
            }
            .padding(.horizontal, Theme.Space.lg)
        }
    }

    private func projectMenu(_ backlog: BacklogView) -> some View {
        Menu {
            ForEach(backlog.projects, id: \.id) { project in
                pick(project.name, selected: project.selected) {
                    core.send(.pickBacklogProject(project: project.id))
                }
            }
        } label: {
            controlLabel(backlog.title)
        }
        .accessibilityIdentifier("backlog-project")
    }

    private func sortMenu(_ backlog: BacklogView) -> some View {
        Menu {
            ForEach(backlog.sorts, id: \.label) { sort in
                pick(sort.label, selected: sort.selected) {
                    core.send(.sortBacklog(sort: sort.sort))
                }
            }
            Divider()
            pick("Show done tasks", selected: backlog.showDone) {
                core.send(.toggleBacklogDone)
            }
        } label: {
            controlLabel("Sort: " + (backlog.sorts.first { $0.selected }?.label ?? ""))
        }
        .accessibilityIdentifier("backlog-sort")
    }

    private func groupMenu(_ backlog: BacklogView) -> some View {
        Menu {
            ForEach(backlog.groupings, id: \.label) { grouping in
                pick(grouping.label, selected: grouping.selected) {
                    core.send(.groupBacklog(grouping: grouping.grouping))
                }
            }
        } label: {
            controlLabel("Group: " + (backlog.groupings.first { $0.selected }?.label ?? ""))
        }
        .accessibilityIdentifier("backlog-group")
    }

    private func filterMenu(_ backlog: BacklogView) -> some View {
        Menu {
            ForEach(filterGroups(backlog), id: \.name) { section in
                Section(section.name) {
                    ForEach(section.choices, id: \.key) { choice in
                        pick(choice.label, selected: choice.active) {
                            core.send(.toggleBacklogFilter(key: choice.key))
                        }
                    }
                }
            }
        } label: {
            controlLabel("Filter")
        }
        .accessibilityIdentifier("backlog-filter")
    }

    private func controlLabel(_ text: String) -> some View {
        Text(verbatim: text)
            .font(Theme.Font.rowMeta)
            .foregroundStyle(Theme.Palette.accent)
            .lineLimit(1)
            .padding(.horizontal, Theme.Space.sm)
            .frame(minHeight: Theme.Touch.target)
            .contentShape(Rectangle())
    }

    @ViewBuilder
    private func pick(_ label: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            if selected {
                Label(label, systemImage: "checkmark")
            } else {
                Text(verbatim: label)
            }
        }
    }

    private struct FilterSection {
        let name: String
        let choices: [BacklogFilterChoice]
    }

    private func filterGroups(_ backlog: BacklogView) -> [FilterSection] {
        var sections: [FilterSection] = []
        for choice in backlog.filters {
            if let index = sections.firstIndex(where: { $0.name == choice.group }) {
                sections[index] = FilterSection(
                    name: choice.group, choices: sections[index].choices + [choice])
            } else {
                sections.append(FilterSection(name: choice.group, choices: [choice]))
            }
        }
        return sections
    }
}

extension BacklogSheet {
    @ViewBuilder
    private func chips(_ backlog: BacklogView) -> some View {
        let active = backlog.filters.filter { $0.active }
        if !active.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: Theme.Space.sm) {
                    ForEach(active, id: \.key) { choice in
                        Button {
                            core.send(.toggleBacklogFilter(key: choice.key))
                        } label: {
                            Text(verbatim: "\(choice.group): \(choice.label)")
                                .font(Theme.Font.rowMeta)
                                .foregroundStyle(Theme.Palette.mutedStrong)
                                .padding(.horizontal, Theme.Space.sm)
                                .frame(minHeight: Theme.Touch.target)
                                .background(Capsule().fill(Theme.Palette.surfaceMuted))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("backlog-chip-\(choice.key)")
                    }
                    Button("Clear all") { core.send(.clearBacklogFilters) }
                        .font(Theme.Font.rowMeta)
                        .minTouchTarget()
                        .accessibilityIdentifier("backlog-chips-clear")
                }
                .padding(.horizontal, Theme.Space.lg)
            }
        }
    }

    private func messageView(_ message: BacklogMessageView) -> some View {
        VStack(spacing: Theme.Space.sm) {
            Text(verbatim: message.title)
                .font(Theme.Font.bannerTitle)
                .foregroundStyle(Theme.Palette.textStrong)
                .accessibilityIdentifier("backlog-message")
            if let detail = message.detail {
                Text(verbatim: detail)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.muted)
                    .multilineTextAlignment(.center)
            }
            if let command = message.command {
                Text(verbatim: command)
                    .font(.system(.footnote, design: .monospaced))
                    .foregroundStyle(Theme.Palette.text)
                    .textSelection(.enabled)
            }
        }
        .padding(Theme.Space.lg)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func row(_ task: BacklogRowView, project: String?) -> some View {
        Button {
            if let project { core.send(.openBacklogTask(project: project, task: task.id)) }
        } label: {
            VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                HStack(spacing: Theme.Space.sm) {
                    Text(verbatim: task.id)
                        .font(Theme.Font.rowMeta)
                        .foregroundStyle(Theme.Palette.mutedSoft)
                    Text(verbatim: task.status)
                        .font(Theme.Font.badge)
                        .foregroundStyle(Theme.Palette.mutedStrong)
                    if task.blocked {
                        Text("Blocked")
                            .font(Theme.Font.badge)
                            .foregroundStyle(Theme.Palette.warning)
                            .accessibilityIdentifier("backlog-row-\(task.id)-blocked")
                    }
                }
                Text(verbatim: task.title)
                    .font(Theme.Font.rowTitle)
                    .foregroundStyle(task.done ? Theme.Palette.muted : Theme.Palette.textStrong)
                    .lineLimit(2)
                if !task.labels.isEmpty {
                    Text(verbatim: task.labels.joined(separator: ", "))
                        .font(Theme.Font.meta)
                        .foregroundStyle(Theme.Palette.muted)
                        .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("backlog-row-\(task.id)")
    }
}
