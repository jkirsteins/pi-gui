import PiRemoteTypes
import SwiftUI

/// One script run: its state and its live output as plain text.
struct RunOutputSheet: View {
    @ObservedObject var core: CoreShell
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                if let run = core.view.run {
                    content(run)
                } else {
                    Color.clear
                }
            }
            .background(Theme.Palette.main)
            .navigationTitle(core.view.run?.name ?? "Run")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                        .accessibilityIdentifier("run-output-close")
                }
                ToolbarItem(placement: .confirmationAction) {
                    if core.view.run?.pending == true {
                        ProgressView()
                    } else if core.view.run?.canStop == true {
                        Button("Stop", role: .destructive) { core.send(.stopOpenRun) }
                            .accessibilityIdentifier("run-output-stop")
                    }
                }
            }
        }
    }

    private func content(_ run: RunScreenView) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.sm) {
            VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                if let command = run.command {
                    Text(verbatim: command)
                        .font(Theme.Font.meta.monospaced())
                        .foregroundStyle(Theme.Palette.muted)
                        .lineLimit(2)
                }
                if let state = run.state {
                    Text(verbatim: label(state, ended: run.ended))
                        .font(Theme.Font.meta)
                        .foregroundStyle(Theme.Palette.mutedStrong)
                        .accessibilityIdentifier("run-output-state")
                }
                if let missing = run.missing {
                    Text(verbatim: missing).foregroundStyle(Theme.Palette.error)
                        .accessibilityIdentifier("run-output-missing")
                }
                if let error = run.error {
                    Text(verbatim: error).foregroundStyle(Theme.Palette.error)
                        .accessibilityIdentifier("run-output-error")
                }
            }
            .padding(.horizontal, Theme.Space.lg)
            if run.loading {
                ProgressView().padding(.horizontal, Theme.Space.lg)
            }
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(verbatim: run.text)
                            .font(.system(.footnote, design: .monospaced))
                            .foregroundStyle(Theme.Palette.text)
                            .textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .accessibilityIdentifier("run-output-text")
                        Color.clear.frame(height: 1).id("run-output-bottom")
                    }
                    .padding(.horizontal, Theme.Space.lg)
                }
                .onChange(of: run.text) { _, _ in
                    proxy.scrollTo("run-output-bottom", anchor: .bottom)
                }
            }
        }
        .padding(.top, Theme.Space.sm)
    }

    private func label(_ state: RunStateView, ended: String?) -> String {
        let name: String
        switch state {
        case .running: name = "Running"
        case .succeeded: name = "Succeeded"
        case .failed: name = "Failed"
        case .stopped: name = "Stopped"
        }
        guard let ended else { return name }
        return "\(name) - \(ended)"
    }
}
