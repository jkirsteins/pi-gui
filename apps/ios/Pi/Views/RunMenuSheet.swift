import PiRemoteTypes
import SwiftUI

/// A project's scripts: run one on the Mac, or open or stop a running one.
struct RunMenuSheet: View {
    @ObservedObject var core: CoreShell
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                if let menu = core.view.runMenu {
                    content(menu)
                } else {
                    Color.clear
                }
            }
            .background(Theme.Palette.main)
            .navigationTitle(core.view.runMenu?.name ?? "Run")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                        .accessibilityIdentifier("run-menu-close")
                }
            }
        }
    }

    private func content(_ menu: RunMenuView) -> some View {
        List {
            if let subtitle = menu.subtitle {
                Text(verbatim: subtitle)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.muted)
                    .listRowBackground(Color.clear)
                    .accessibilityIdentifier("run-menu-subtitle")
            }
            if menu.loading {
                ProgressView().accessibilityIdentifier("run-menu-loading")
            }
            if let message = menu.message {
                Text(verbatim: message)
                    .foregroundStyle(Theme.Palette.muted)
                    .accessibilityIdentifier("run-menu-message")
            }
            if let error = menu.error {
                Text(verbatim: error)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("run-menu-error")
            }
            ForEach(menu.groups, id: \.label) { group in
                Section(group.label) {
                    ForEach(group.scripts, id: \.id) { script in
                        row(script, project: menu.project, pending: menu.pending)
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
    }

    private func row(_ script: ScriptRowView, project: String, pending: Bool) -> some View {
        HStack(spacing: Theme.Space.sm) {
            VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                Text(verbatim: script.name)
                    .foregroundStyle(Theme.Palette.textStrong)
                    .lineLimit(1)
                Text(verbatim: script.command)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.muted)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            if let run = script.run {
                Button("Show") { core.send(.showRun(project: project, run: run)) }
                    .buttonStyle(.bordered)
                    .accessibilityIdentifier("run-show-\(script.id)")
                Button("Stop", role: .destructive) { core.send(.stopRun(project: project, run: run)) }
                    .buttonStyle(.bordered)
                    .disabled(pending)
                    .accessibilityIdentifier("run-stop-\(script.id)")
            } else {
                Button("Run") { core.send(.runScript(project: project, script: script.id)) }
                    .buttonStyle(.bordered)
                    .disabled(pending)
                    .accessibilityIdentifier("run-start-\(script.id)")
            }
        }
        .frame(minHeight: Theme.Touch.target)
    }
}
