import PhotosUI
import PiRemoteTypes
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// The attachments of the composer: a thumbnail for an image, a chip for a file, each with a remove button.
struct ComposerAttachments: View {
    @ObservedObject var core: CoreShell
    let attachments: [ComposerAttachmentView]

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
            core.send(.removeAttachment(id: attachment.id))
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

/// The attach button and the pickers its menu opens.
struct AttachMenu: View {
    @ObservedObject var core: CoreShell
    let thread: String
    let enabled: Bool
    @State private var photos: [PhotosPickerItem] = []
    @State private var choosingPhotos = false
    @State private var choosingFiles = false
    @State private var takingPhoto = false

    var body: some View {
        Menu {
            Button("Photo Library") { choosingPhotos = true }
            if UIImagePickerController.isSourceTypeAvailable(.camera) {
                Button("Take Photo") { takingPhoto = true }
            }
            Button("Choose File") { choosingFiles = true }
        } label: {
            Image(systemName: "plus")
                .foregroundStyle(Theme.Palette.muted)
                .minTouchTarget()
        }
        .disabled(!enabled)
        .accessibilityLabel("Attach files")
        .accessibilityIdentifier("composer-attach")
        .photosPicker(isPresented: $choosingPhotos, selection: $photos, matching: .images)
        .onChange(of: photos) { _, items in
            guard !items.isEmpty else { return }
            photos = []
            let thread = thread
            Task { await addPhotos(items, thread: thread) }
        }
        .fileImporter(isPresented: $choosingFiles, allowedContentTypes: [.item], allowsMultipleSelection: true) {
            result in
            guard case .success(let urls) = result else { return }
            let thread = thread
            Task { await addFiles(urls, thread: thread) }
        }
        .fullScreenCover(isPresented: $takingPhoto) {
            let thread = thread
            CameraPicker { image in
                if let picked = AttachmentReader.cameraShot(image) { add(picked, thread: thread) }
            }
            .ignoresSafeArea()
        }
    }

    private func add(_ picked: PickedAttachment, thread: String) {
        core.send(
            .attach(
                thread: thread, kind: picked.kind == .image ? .image : .file, name: picked.name,
                bytes: [UInt8](picked.bytes)))
    }

    private func addPhotos(_ items: [PhotosPickerItem], thread: String) async {
        for item in items {
            guard let data = try? await item.loadTransferable(type: Data.self) else { continue }
            let ext = item.supportedContentTypes.first?.preferredFilenameExtension ?? "jpg"
            if let picked = AttachmentReader.image(data: data, name: "Photo.\(ext)") { add(picked, thread: thread) }
        }
    }

    private func addFiles(_ urls: [URL], thread: String) async {
        for url in urls {
            let picked = await Task.detached { () -> PickedAttachment? in
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                return try? AttachmentReader.file(at: url)
            }.value
            if let picked { add(picked, thread: thread) }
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
