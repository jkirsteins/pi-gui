import PiRemoteTypes
import SwiftUI

/// Makes a new project on the desktop: where, what to call it, and what to build first.
struct NewProjectForm: View {
    @ObservedObject var core: CoreShell
    let back: () -> Void
    @State private var baseFolder: String?
    @State private var name = ""
    @State private var text = ""

    private var newProject: NewProjectView { core.view.newProject }
    private var trimmedName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var canCreate: Bool {
        !trimmedName.isEmpty && baseFolder != nil && newProject.available && !newProject.pending
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Space.lg) {
                    locations
                    nameField
                    buildField
                    if let error = newProject.error {
                        Text(verbatim: error)
                            .font(Theme.Font.meta)
                            .foregroundStyle(Theme.Palette.error)
                            .accessibilityIdentifier("new-project-error")
                    }
                }
                .padding(Theme.Space.lg)
            }
            .background(Theme.Palette.main)
            .navigationTitle("New project")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Back", action: back)
                        .accessibilityIdentifier("new-project-back")
                }
                ToolbarItem(placement: .confirmationAction) {
                    if newProject.pending {
                        ProgressView().accessibilityIdentifier("new-project-pending")
                    } else {
                        Button("Create", action: create)
                            .disabled(!canCreate)
                            .accessibilityIdentifier("new-project-create")
                    }
                }
            }
        }
        .onAppear(perform: chooseDefault)
        .onChange(of: newProject.folders) { chooseDefault() }
    }

    private var locations: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Location")
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.muted)
            if newProject.folders.isEmpty {
                ProgressView()
                    .frame(minHeight: Theme.Touch.target)
            }
            ForEach(newProject.folders, id: \.path) { folder in
                HStack(spacing: Theme.Space.sm) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: folder.path)
                            .foregroundStyle(Theme.Palette.textStrong)
                            .lineLimit(1)
                            .truncationMode(.middle)
                        if let hint = folder.hint {
                            Text(verbatim: hint)
                                .font(Theme.Font.meta)
                                .foregroundStyle(Theme.Palette.muted)
                                .lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                    if folder.path == baseFolder {
                        Image(systemName: Theme.Icon.chosen)
                            .foregroundStyle(Theme.Palette.accent)
                            .accessibilityHidden(true)
                    }
                }
                .frame(minHeight: Theme.Touch.target)
                .contentShape(Rectangle())
                .onTapGesture { baseFolder = folder.path }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(folder.path == baseFolder ? [.isButton, .isSelected] : .isButton)
                .accessibilityIdentifier("new-project-folder-\(folder.path)")
            }
        }
    }

    private var nameField: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            Text("Name")
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.muted)
            TextField("my-app", text: $name)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(Theme.Space.sm)
                .background(Theme.Palette.surface)
                .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.xl))
                .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl).stroke(Theme.Palette.line, lineWidth: 1))
                .accessibilityIdentifier("new-project-name")
            if !trimmedName.isEmpty, let baseFolder {
                Text(verbatim: "Creates \(baseFolder)/\(trimmedName)")
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.muted)
                    .lineLimit(2)
                    .truncationMode(.middle)
                    .accessibilityIdentifier("new-project-target")
            }
        }
    }

    private var buildField: some View {
        TextField("What do you want to build?", text: $text, axis: .vertical)
            .lineLimit(3...10)
            .padding(Theme.Space.sm)
            .background(Theme.Palette.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.xl))
            .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl).stroke(Theme.Palette.line, lineWidth: 1))
            .accessibilityIdentifier("new-project-field")
    }

    private func chooseDefault() {
        if baseFolder == nil || !newProject.folders.contains(where: { $0.path == baseFolder }) {
            baseFolder = newProject.folders.first { $0.isDefault }?.path
        }
    }

    private func create() {
        guard let baseFolder else { return }
        core.send(.createProject(baseFolder: baseFolder, name: name, text: text))
    }
}
