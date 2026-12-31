import SwiftUI
import VisionKit

struct ScannerSheet: View {
    let onCode: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            content
                .tint(Theme.Palette.accent)
                .navigationTitle("Scan QR code")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button {
                            dismiss()
                        } label: {
                            Text("Cancel").minTouchTarget()
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(Theme.Palette.accent)
                    }
                }
        }
    }

    @ViewBuilder
    private var content: some View {
        #if DEBUG
            if let injected = ProcessInfo.processInfo.environment["PI_TEST_SCAN_RESULT"] {
                Color.clear.onAppear {
                    onCode(injected)
                    dismiss()
                }
            } else {
                camera
            }
        #else
            camera
        #endif
    }

    @ViewBuilder
    private var camera: some View {
        if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
            ScannerCamera { code in
                onCode(code)
                dismiss()
            }
        } else {
            Text("The camera is not available. Paste the code instead.")
                .font(Theme.Font.body)
                .foregroundStyle(Theme.Palette.muted)
                .padding(Theme.Space.lg)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Theme.Palette.main)
        }
    }
}

private struct ScannerCamera: UIViewControllerRepresentable {
    let onCode: (String) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let controller = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.qr])],
            isHighlightingEnabled: true
        )
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: DataScannerViewController, context: Context) {
        if !controller.isScanning { try? controller.startScanning() }
    }

    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    @MainActor
    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onCode: (String) -> Void
        private var done = false

        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }

        func dataScanner(
            _ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]
        ) {
            guard !done else { return }
            for case .barcode(let barcode) in addedItems {
                if let payload = barcode.payloadStringValue {
                    done = true
                    onCode(payload)
                    return
                }
            }
        }
    }
}
