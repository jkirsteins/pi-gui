import PiRemoteTypes
import SwiftUI

/// One task of the backlog: its properties and every text section.
struct BacklogDetailScreen: View {
    let detail: BacklogDetailView
    let project: String
    @ObservedObject var core: CoreShell

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.md) {
                header
                if detail.notice == nil { properties }
                if detail.notice == nil { sections }
            }
            .padding(Theme.Space.lg)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(Theme.Palette.main)
        .navigationTitle(detail.id)
        .navigationBarTitleDisplayMode(.inline)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            Text(verbatim: detail.id)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.mutedSoft)
                .accessibilityIdentifier("backlog-detail-id")
            if !detail.title.isEmpty {
                Text(verbatim: detail.title)
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Theme.Palette.textStrong)
                    .accessibilityIdentifier("backlog-detail-title")
            }
            if let notice = detail.notice {
                Text(verbatim: notice)
                    .foregroundStyle(Theme.Palette.muted)
                    .accessibilityIdentifier("backlog-detail-notice")
            }
            if let problem = detail.problem {
                Text(verbatim: problem)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("backlog-detail-problem")
            }
            if detail.loading && detail.notice == nil {
                ProgressView().accessibilityIdentifier("backlog-detail-loading")
            }
        }
    }

    private var properties: some View {
        VStack(alignment: .leading, spacing: Theme.Space.sm) {
            property("Status", detail.status, id: "backlog-detail-status")
            property("Priority", detail.priority, id: "backlog-detail-priority")
            property("Type", detail.taskType, id: "backlog-detail-type")
            property("Milestone", detail.milestone, id: "backlog-detail-milestone")
            labeled("Labels") {
                if detail.labels.isEmpty {
                    Text("None").foregroundStyle(Theme.Palette.muted)
                } else {
                    ForEach(detail.labels, id: \.self) { label in
                        Text(verbatim: label)
                            .font(Theme.Font.meta)
                            .padding(.horizontal, Theme.Space.sm)
                            .padding(.vertical, Theme.Space.xs)
                            .background(Capsule().fill(Theme.Palette.surfaceMuted))
                            .accessibilityIdentifier("backlog-label-\(label)")
                    }
                }
            }
            labeled("Depends on") {
                if detail.dependsOn.isEmpty {
                    Text("None").foregroundStyle(Theme.Palette.muted)
                } else {
                    ForEach(detail.dependsOn, id: \.id) { link($0) }
                }
            }
            if let parent = detail.parent {
                labeled("Parent") { link(parent) }
            }
            if !detail.subtasks.isEmpty {
                labeled("Subtasks") {
                    ForEach(detail.subtasks, id: \.id) { link($0) }
                }
            }
            property("Created", date(detail.created), id: "backlog-detail-created")
            property("Updated", date(detail.updated), id: "backlog-detail-updated")
        }
    }

    private func property(_ name: String, _ value: String, id: String) -> some View {
        labeled(name) {
            Text(verbatim: value)
                .foregroundStyle(Theme.Palette.text)
                .accessibilityIdentifier(id)
        }
    }

    private func labeled<Content: View>(_ name: String, @ViewBuilder content: () -> Content) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Space.sm) {
            Text(verbatim: name)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.muted)
                .frame(width: 90, alignment: .leading)
            HStack(spacing: Theme.Space.sm) { content() }
            Spacer(minLength: 0)
        }
    }

    private func link(_ link: BacklogLinkView) -> some View {
        Button {
            core.send(.openBacklogTask(project: project, task: link.id))
        } label: {
            Text(verbatim: link.id)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(link.open ? Theme.Palette.warning : Theme.Palette.accent)
                .frame(minHeight: Theme.Touch.target)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!link.found)
        .accessibilityIdentifier("backlog-link-\(link.id)")
    }

    private func byline(_ comment: BacklogCommentView) -> String {
        [comment.author, comment.created.map { date($0) }].compactMap { $0 }.joined(separator: " - ")
    }

    private func date(_ text: String?) -> String {
        guard let text else { return "Never" }
        guard let parsed = ISO8601DateFormatter().date(from: text) else { return text }
        return parsed.formatted(date: .abbreviated, time: .shortened)
    }

    @ViewBuilder
    private var sections: some View {
        if !detail.description.isEmpty {
            section("Description", id: "description") { BlocksView(blocks: detail.description) }
        }
        if !detail.criteria.isEmpty {
            section("Acceptance criteria", id: "criteria") {
                ForEach(Array(detail.criteria.enumerated()), id: \.offset) { index, criterion in
                    HStack(alignment: .top, spacing: Theme.Space.sm) {
                        Image(systemName: criterion.checked ? "checkmark.square" : "square")
                            .accessibilityHidden(true)
                        Text(verbatim: criterion.text)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityValue(criterion.checked ? "checked" : "unchecked")
                    .accessibilityIdentifier("backlog-criterion-\(index)")
                }
            }
        }
        if !detail.plan.isEmpty {
            section("Implementation plan", id: "plan") { BlocksView(blocks: detail.plan) }
        }
        if !detail.notes.isEmpty {
            section("Implementation notes", id: "notes") { BlocksView(blocks: detail.notes) }
        }
        if !detail.summary.isEmpty {
            section("Final summary", id: "summary") { BlocksView(blocks: detail.summary) }
        }
        if !detail.comments.isEmpty {
            section("Comments", id: "comments") {
                ForEach(Array(detail.comments.enumerated()), id: \.offset) { _, comment in
                    VStack(alignment: .leading, spacing: Theme.Space.xs) {
                        Text(verbatim: byline(comment))
                            .font(Theme.Font.meta)
                            .foregroundStyle(Theme.Palette.muted)
                        BlocksView(blocks: comment.blocks)
                    }
                }
            }
        }
        if !detail.references.isEmpty {
            section("References", id: "references") {
                ForEach(detail.references, id: \.self) { reference in
                    Text(verbatim: reference)
                        .font(.system(.footnote, design: .monospaced))
                        .textSelection(.enabled)
                }
            }
        }
    }

    private func section<Content: View>(
        _ title: String, id: String, @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.sm) {
            Text(verbatim: title)
                .font(Theme.Font.projectName)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .accessibilityAddTraits(.isHeader)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("backlog-section-\(id)")
    }
}
