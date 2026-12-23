import PiRemoteTypes
import SwiftUI

/// Starts a thread on the desktop: a project, where it runs, what kind of task, and the first message.
struct NewThreadSheet: View {
    @ObservedObject var core: CoreShell
    @Environment(\.dismiss) private var dismiss
    @State private var projectId: String?
    @State private var worktree = true
    @State private var plan = false
    @State private var text = ""

    private var newThread: NewThreadView { core.view.newThread }

    private var project: NewThreadProjectView? {
        newThread.projects.first { $0.id == projectId }
    }

    private var canSend: Bool {
        project != nil && newThread.available && !newThread.pending
            && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: Theme.Space.lg) {
                        projectList
                        choices
                        field.id("new-thread-field")
                        if let error = newThread.error {
                            Text(verbatim: error)
                                .font(Theme.Font.meta)
                                .foregroundStyle(Theme.Palette.error)
                                .accessibilityIdentifier("new-thread-error")
                        }
                    }
                    .padding(Theme.Space.lg)
                }
                .onChange(of: text) { proxy.scrollTo("new-thread-field", anchor: .bottom) }
            }
            .background(Theme.Palette.main)
            .navigationTitle("New thread")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .accessibilityIdentifier("new-thread-cancel")
                }
                ToolbarItem(placement: .confirmationAction) {
                    if newThread.pending {
                        ProgressView().accessibilityIdentifier("new-thread-pending")
                    } else {
                        Button("Send", action: send)
                            .disabled(!canSend)
                            .accessibilityIdentifier("new-thread-send")
                    }
                }
            }
        }
        .onAppear {
            if projectId == nil { projectId = newThread.project ?? newThread.projects.first?.id }
        }
        .onChange(of: core.view.thread != nil) { _, open in
            if open { dismiss() }
        }
    }

    private var projectList: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(newThread.projects, id: \.id) { entry in
                HStack(spacing: Theme.Space.sm) {
                    ProjectIcon(key: entry.icon, identifier: "picker-icon-\(entry.id)")
                    Text(verbatim: entry.name)
                        .foregroundStyle(Theme.Palette.textStrong)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    if entry.id == project?.id {
                        Image(systemName: Theme.Icon.chosen)
                            .foregroundStyle(Theme.Palette.accent)
                            .accessibilityHidden(true)
                    }
                }
                .frame(minHeight: Theme.Touch.target)
                .contentShape(Rectangle())
                .onTapGesture { projectId = entry.id }
                .accessibilityElement(children: .contain)
                .accessibilityAddTraits(entry.id == project?.id ? [.isButton, .isSelected] : .isButton)
                .accessibilityIdentifier("new-thread-project-\(entry.id)")
            }
        }
    }

    @ViewBuilder
    private var choices: some View {
        if let project, project.worktree {
            Picker("Where", selection: $worktree) {
                Text("Local").tag(false)
                Text("Worktree").tag(true)
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("new-thread-environment")
            if worktree, project.taskKind {
                Picker("Kind", selection: $plan) {
                    Text("Spec").tag(false)
                    Text("Plan").tag(true)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("new-thread-kind")
            }
        }
    }

    private var field: some View {
        TextField("What should pi do?", text: $text, axis: .vertical)
            .lineLimit(3...10)
            .padding(Theme.Space.sm)
            .background(Theme.Palette.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.xl))
            .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl).stroke(Theme.Palette.line, lineWidth: 1))
            .accessibilityIdentifier("new-thread-field")
    }

    private func send() {
        guard let project else { return }
        core.send(
            .startThread(
                project: project.id, worktree: worktree && project.worktree, plan: plan, text: text))
    }
}
