import PiRemoteTypes
import SwiftUI

/// The archive: the tasks and threads that were archived on the desktop, each with its closing report.
struct ArchiveTab: View {
    @ObservedObject var core: CoreShell

    var body: some View {
        NavigationStack {
            Group {
                if let archive = core.view.archive {
                    content(archive)
                } else {
                    ProgressView()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .background(Theme.Palette.main)
            .navigationTitle("Archive")
            .navigationBarTitleDisplayMode(.large)
        }
    }

    @ViewBuilder
    private func content(_ archive: ArchiveView) -> some View {
        if let reason = archive.unavailable {
            message(reason)
        } else if archive.loading {
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if archive.rows.isEmpty {
            message("Nothing is archived yet.")
        } else {
            List(archive.rows, id: \.id) { row in
                NavigationLink {
                    ArchiveDetailScreen(row: row)
                } label: {
                    label(row)
                }
                .accessibilityIdentifier("archive-row-\(row.id)")
            }
            .listStyle(.plain)
            .refreshable { core.send(.openArchive) }
        }
    }

    private func message(_ text: String) -> some View {
        Text(verbatim: text)
            .font(Theme.Font.rowMeta)
            .foregroundStyle(Theme.Palette.muted)
            .multilineTextAlignment(.center)
            .padding(Theme.Space.lg)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .accessibilityIdentifier("archive-message")
    }

    private func label(_ row: ArchiveRowView) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.xxs) {
            Text(verbatim: row.title)
                .font(Theme.Font.rowTitle)
                .foregroundStyle(Theme.Palette.textStrong)
                .lineLimit(2)
            Text(verbatim: row.context)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.muted)
                .lineLimit(1)
            Text(verbatim: [row.summary, ArchiveDate.text(row.archivedAt)].compactMap { $0 }.joined(separator: " - "))
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .lineLimit(1)
                .accessibilityIdentifier("archive-row-\(row.id)-summary")
        }
        .padding(.vertical, Theme.Space.xs)
    }
}

/// One archived task: what the desktop measured when it closed, and the thread's own cleanup account.
struct ArchiveDetailScreen: View {
    let row: ArchiveRowView

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.lg) {
                VStack(alignment: .leading, spacing: Theme.Space.xs) {
                    Text(verbatim: row.title)
                        .font(Theme.Font.bannerTitle)
                        .foregroundStyle(Theme.Palette.textStrong)
                    Text(verbatim: "\(row.context) - archived \(ArchiveDate.text(row.archivedAt))")
                        .font(Theme.Font.rowMeta)
                        .foregroundStyle(Theme.Palette.muted)
                }
                if row.report.isEmpty {
                    Text("This thread has no closing report.")
                        .font(Theme.Font.rowMeta)
                        .foregroundStyle(Theme.Palette.muted)
                        .accessibilityIdentifier("archive-no-report")
                } else {
                    section("Measured by the desktop") {
                        ForEach(Array(row.report.enumerated()), id: \.offset) { _, line in
                            Text(verbatim: line)
                                .font(Theme.Font.rowMeta)
                                .foregroundStyle(Theme.Palette.text)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    .accessibilityIdentifier("archive-report")
                }
                if let cleanup = row.cleanup {
                    section("The thread's own account of its cleanup") {
                        Text(verbatim: cleanup)
                            .font(Theme.Font.rowMeta)
                            .foregroundStyle(Theme.Palette.text)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .accessibilityIdentifier("archive-cleanup")
                    }
                }
            }
            .padding(Theme.Space.lg)
        }
        .background(Theme.Palette.main)
        .navigationTitle("Archived")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func section(_ title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.sm) {
            Text(verbatim: title)
                .font(Theme.Font.badge)
                .foregroundStyle(Theme.Palette.mutedStrong)
            content()
        }
    }
}

/// Shows the desktop's ISO 8601 time of an archive as a short local date and time.
enum ArchiveDate {
    static func text(_ iso: String) -> String {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let parsed = withFraction.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else {
            return iso
        }
        return parsed.formatted(date: .abbreviated, time: .shortened)
    }
}
