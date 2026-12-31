import PhotosUI
import PiRemoteTypes
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// The attachments of the composer: a thumbnail for an image, a chip for a file, each with a remove button.
struct ComposerAttachments: View {
    @ObservedObject var core: CoreShell
    let attachments: [ComposerAttachmentView]
    let onRemove: (UInt32) -> Void

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Space.sm) {
                ForEach(attachments, id: \.id) { attachment in
                    switch attachment.kind {
                    case .image: thumbnail(attachment)
                    case .file: chip(attachment)
                    }
                }
            }
        }
        .accessibilityIdentifier("composer-attachments")
    }

    private func removeButton(_ attachment: ComposerAttachmentView) -> some View {
        Button {
            onRemove(attachment.id)
        } label: {
            Image(systemName: "xmark.circle.fill")
                .symbolRenderingMode(.palette)
                .foregroundStyle(.white, Theme.Palette.mutedStrong)
                .minTouchTarget()
        }
        .accessibilityLabel("Remove \(attachment.name)")
        .accessibilityIdentifier("attachment-remove-\(attachment.id)")
    }

    private func thumbnail(_ attachment: ComposerAttachmentView) -> some View {
        let image = attachment.key.flatMap { core.image($0) }
        return ZStack(alignment: .topTrailing) {
            Group {
                if let image {
                    Image(uiImage: image).resizable().scaledToFill()
                } else {
                    Image(systemName: "photo").foregroundStyle(Theme.Palette.muted)
                }
            }
            .frame(width: Theme.Attachment.thumbnail, height: Theme.Attachment.thumbnail)
            .background(Theme.Palette.surfaceMuted)
            .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.md))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(attachment.name)
            .accessibilityIdentifier("attachment-\(attachment.id)")
            removeButton(attachment)
        }
        .frame(minHeight: Theme.Touch.target)
    }

    private func chip(_ attachment: ComposerAttachmentView) -> some View {
        let size = ByteCountFormatter.string(fromByteCount: Int64(attachment.size), countStyle: .file)
        return HStack(spacing: Theme.Space.sm) {
            HStack(spacing: Theme.Space.sm) {
                Image(systemName: "doc").foregroundStyle(Theme.Palette.muted)
                VStack(alignment: .leading, spacing: 0) {
                    Text(verbatim: attachment.name)
                        .font(Theme.Font.badge)
                        .foregroundStyle(Theme.Palette.mutedStrong)
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Text(verbatim: size)
                        .font(Theme.Font.meta)
                        .foregroundStyle(Theme.Palette.muted)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(attachment.name), \(size)")
            .accessibilityIdentifier("attachment-\(attachment.id)")
            removeButton(attachment)
        }
        .padding(.leading, Theme.Space.sm)
        .frame(maxWidth: Theme.Attachment.chipMaxWidth)
        .background(Capsule().fill(Theme.Palette.surfaceMuted))
        .overlay(Capsule().stroke(Theme.Palette.line, lineWidth: 1))
    }
}

/// The attach button, its panel and the pickers the panel opens.
struct AttachMenu: View {
    let identifier: String
    let enabled: Bool
    let onPick: (PickedAttachment) -> Void
    @State private var photos: [PhotosPickerItem] = []
    @State private var recent: PhotosPickerItem?
    @State private var panel = false
    @State private var choosingPhotos = false
    @State private var choosingFiles = false
    @State private var takingPhoto = false

    var body: some View {
        Button {
            panel = true
        } label: {
            Image(systemName: "plus")
                .foregroundStyle(Theme.Palette.muted)
                .minTouchTarget()
        }
        .popover(isPresented: $panel) {
            panelContent
                .frame(width: 320)
                .presentationCompactAdaptation(.popover)
        }
        .disabled(!enabled)
        .accessibilityLabel("Attach files")
        .accessibilityIdentifier(identifier)
        .photosPicker(isPresented: $choosingPhotos, selection: $photos, matching: .images)
        .onChange(of: photos) { _, items in
            guard !items.isEmpty else { return }
            photos = []
            Task { await addPhotos(items) }
        }
        .onChange(of: recent) { _, item in
            guard let item else { return }
            panel = false
            recent = nil
            Task { await addPhotos([item]) }
        }
        .fileImporter(isPresented: $choosingFiles, allowedContentTypes: [.item], allowsMultipleSelection: true) {
            result in
            guard case .success(let urls) = result else { return }
            Task { await addFiles(urls) }
        }
        .fullScreenCover(isPresented: $takingPhoto) {
            CameraPicker { image in
                if let picked = AttachmentReader.cameraShot(image) { onPick(picked) }
            }
            .ignoresSafeArea()
        }
    }

    private var panelContent: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Apple's picker runs outside the app, so the app gets only the photo the user taps.
            PhotosPicker(selection: $recent, matching: .images) { EmptyView() }
                .photosPickerStyle(.compact)
                .photosPickerDisabledCapabilities([.search, .collectionNavigation, .stagingArea, .selectionActions])
                .photosPickerAccessoryVisibility(.hidden)
                .frame(height: 100)
                .accessibilityIdentifier("recent-photos")
            option("Photo Library") { choosingPhotos = true }
            if UIImagePickerController.isSourceTypeAvailable(.camera) {
                option("Take Photo") { takingPhoto = true }
            }
            option("Choose File") { choosingFiles = true }
        }
        .padding(.vertical, Theme.Space.sm)
    }

    private func option(_ title: LocalizedStringKey, open: @escaping () -> Void) -> some View {
        Button {
            panel = false
            open()
        } label: {
            Text(title)
                .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
                .padding(.horizontal)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func addPhotos(_ items: [PhotosPickerItem]) async {
        for item in items {
            guard let data = try? await item.loadTransferable(type: Data.self) else { continue }
            let ext = item.supportedContentTypes.first?.preferredFilenameExtension ?? "jpg"
            if let picked = AttachmentReader.image(data: data, name: "Photo.\(ext)") { onPick(picked) }
        }
    }

    private func addFiles(_ urls: [URL]) async {
        for url in urls {
            let picked = await Task.detached { () -> PickedAttachment? in
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                return try? AttachmentReader.file(at: url)
            }.value
            if let picked { onPick(picked) }
        }
    }
}

private struct CameraPicker: UIViewControllerRepresentable {
    let onPick: (UIImage) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        private let parent: CameraPicker

        init(_ parent: CameraPicker) { self.parent = parent }

        func imagePickerController(
            _ picker: UIImagePickerController,
            didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
        ) {
            if let image = info[.originalImage] as? UIImage { parent.onPick(image) }
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.dismiss()
        }
    }
}
