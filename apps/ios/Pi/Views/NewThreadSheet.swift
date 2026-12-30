import PiRemoteTypes
import SwiftUI

/// Starts a thread on the desktop: a project, where it runs, which process, and the first message.
struct NewThreadSheet: View {
    @ObservedObject var core: CoreShell
    @Environment(\.dismiss) private var dismiss
    @State private var projectId: String?
    @State private var worktree = true
    @State private var freeform = false
    @State private var text = ""
    @State private var creatingProject = false

    private var newThread: NewThreadView {
        core.view.newThread
    }

    private var project: NewThreadProjectView? {
        newThread.projects.first { $0.id == projectId }
    }

    private var canSend: Bool {
        project != nil && newThread.available && !newThread.pending
            && (!text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !newThread.attachments.isEmpty)
    }

    var body: some View {
        Group {
            if creatingProject {
                NewProjectForm(core: core, back: { creatingProject = false })
            } else {
                threadContent
            }
        }
        .onAppear {
            if projectId == nil { projectId = newThread.project ?? newThread.projects.first?.id }
        }
        .onChange(of: projectId) { _, id in
            freeform = false
            if let id { core.send(.newThreadProject(project: id)) }
        }
        .onChange(of: core.view.thread != nil) { _, open in
            if open { dismiss() }
        }
    }

    private var threadContent: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: Theme.Space.lg) {
                        projectMenu
                        choices
                        field.id("new-thread-field")
                        attachmentsRow
                        pickers
                        if let upload = newThread.upload {
                            uploadProgress(upload)
                        }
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
    }

    @ViewBuilder
    private var choices: some View {
        if let project {
            let shownWorktree = worktree && project.worktree
            let lifecycleOffered = shownWorktree && project.process
            Picker("Where", selection: Binding(get: { shownWorktree }, set: { worktree = $0 })) {
                Text("Local").tag(false)
                Text("Worktree").tag(true)
            }
            .pickerStyle(.segmented)
            .disabled(!project.worktree)
            .accessibilityIdentifier("new-thread-environment")
            if !project.worktree {
                choiceNote("This project is not a git repository.", id: "new-thread-environment-note")
            }
            Picker("Process", selection: Binding(get: { !lifecycleOffered || freeform }, set: { freeform = $0 })) {
                Text("Lifecycle").tag(false)
                Text("Freeform").tag(true)
            }
            .pickerStyle(.segmented)
            .disabled(!lifecycleOffered)
            .accessibilityIdentifier("new-thread-process")
            if !lifecycleOffered {
                choiceNote(
                    shownWorktree
                        ? "Lifecycle is not available in this project."
                        : "Lifecycle runs only in a Worktree thread.",
                    id: "new-thread-process-note")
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

    private var attachmentsRow: some View {
        HStack(alignment: .top, spacing: Theme.Space.sm) {
            AttachMenu(identifier: "new-thread-attach", enabled: newThread.canAttach && !newThread.pending) { picked in
                core.send(
                    .attachToNewThread(
                        kind: picked.kind == .image ? .image : .file, name: picked.name,
                        bytes: [UInt8](picked.bytes)))
            }
            if !newThread.attachments.isEmpty {
                ComposerAttachments(core: core, attachments: newThread.attachments) {
                    core.send(.removeNewThreadAttachment(id: $0))
                }
            }
            Spacer(minLength: 0)
        }
    }

    @ViewBuilder
    private var pickers: some View {
        HStack(spacing: Theme.Space.sm) {
            if !newThread.models.isEmpty {
                let fallback = newThread.models.first { $0.isDefault }
                Menu {
                    Button(fallback.map { "Default (\($0.label))" } ?? "Default") {
                        core.send(.pickNewThreadModel(provider: nil, model: nil))
                    }
                    ForEach(Array(newThread.models.enumerated()), id: \.offset) { _, entry in
                        Button(entry.label) {
                            core.send(.pickNewThreadModel(provider: entry.provider, model: entry.model))
                        }
                    }
                } label: {
                    pickerLabel(newThread.pickedModel?.label ?? fallback.map { "Default (\($0.label))" } ?? "Default")
                }
                .accessibilityIdentifier("new-thread-model")
            }
            if !newThread.thinkingLevels.isEmpty {
                let fallback = newThread.defaultThinkingLevel
                Menu {
                    Button(fallback.map { "Default (\($0))" } ?? "Default") {
                        core.send(.pickNewThreadThinking(level: nil))
                    }
                    ForEach(newThread.thinkingLevels, id: \.self) { entry in
                        Button(entry) { core.send(.pickNewThreadThinking(level: entry)) }
                    }
                } label: {
                    pickerLabel(newThread.pickedThinkingLevel ?? fallback.map { "Default (\($0))" } ?? "Default")
                }
                .accessibilityIdentifier("new-thread-thinking")
            }
            Spacer(minLength: 0)
        }
    }

    private func pickerLabel(_ text: String) -> some View {
        Text(verbatim: text)
            .font(Theme.Font.badge)
            .foregroundStyle(Theme.Palette.mutedStrong)
            .lineLimit(1)
            .padding(.horizontal, Theme.Space.sm)
            .frame(minHeight: Theme.Touch.target)
            .background(Capsule().fill(Theme.Palette.surfaceMuted))
            .overlay(Capsule().stroke(Theme.Palette.line, lineWidth: 1))
    }

    private func uploadProgress(_ upload: UploadView) -> some View {
        HStack(spacing: Theme.Space.xs) {
            ProgressView().controlSize(.small)
            Text(verbatim: "Uploading \(upload.current) of \(upload.count) - \(upload.percent)%")
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.muted)
                .lineLimit(1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Uploading \(upload.current) of \(upload.count) - \(upload.percent)%")
        .accessibilityIdentifier("new-thread-upload")
    }

    private func send() {
        guard let project else { return }
        core.send(
            .startThread(
                project: project.id, worktree: worktree && project.worktree, freeform: freeform, text: text,
                provider: newThread.pickedModel?.provider, model: newThread.pickedModel?.model,
                thinkingLevel: newThread.pickedThinkingLevel))
    }
}

extension NewThreadSheet {
    fileprivate var projectMenu: some View {
        let recent = Int(newThread.recent)
        return Menu {
            if recent > 0 {
                Section("Recent") { projectEntries(newThread.projects.prefix(recent)) }
                Section("Other projects") { projectEntries(newThread.projects.dropFirst(recent)) }
            } else {
                Section { projectEntries(newThread.projects[...]) }
            }
            if core.view.newProject.available {
                Button {
                    creatingProject = true
                    core.send(.openNewProject)
                } label: {
                    Label("New project...", systemImage: Theme.Icon.newProject)
                }
                .accessibilityIdentifier("new-thread-new-project")
            }
        } label: {
            HStack(spacing: Theme.Space.sm) {
                ProjectIcon(key: project?.icon, identifier: "picker-icon")
                Text(verbatim: project?.name ?? "Choose a project")
                    .foregroundStyle(Theme.Palette.textStrong)
                    .lineLimit(1)
                Image(systemName: Theme.Icon.menu)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.muted)
                Spacer(minLength: 0)
            }
            .frame(minHeight: Theme.Touch.target)
            .contentShape(Rectangle())
        }
        .menuOrder(.fixed)
        .disabled(newThread.pending)
        .accessibilityLabel("Project")
        .accessibilityValue(project?.name ?? "")
        .accessibilityIdentifier("new-thread-project")
    }

    fileprivate func projectEntries(_ entries: ArraySlice<NewThreadProjectView>) -> some View {
        ForEach(entries, id: \.id) { entry in
            Toggle(isOn: Binding(get: { entry.id == project?.id }, set: { _ in projectId = entry.id })) {
                Label {
                    Text(verbatim: entry.name)
                } icon: {
                    if let image = entry.icon.flatMap({ core.image($0) }) {
                        Image(uiImage: image)
                    } else {
                        Image(systemName: Theme.Icon.folder)
                    }
                }
            }
        }
    }
}

private func choiceNote(_ text: String, id: String) -> some View {
    Text(text)
        .font(Theme.Font.meta)
        .foregroundStyle(Theme.Palette.muted)
        .accessibilityIdentifier(id)
}
