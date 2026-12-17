import PiRemoteTypes
import SwiftUI

struct PairView: View {
    @ObservedObject var core: CoreShell
    let busy: Bool
    @State private var code = ""
    @State private var scanning = false

    var body: some View {
        Form {
            Section {
                TextField("Pairing code", text: $code)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .font(Theme.Font.body)
                    .foregroundStyle(Theme.Palette.text)
                    .accessibilityIdentifier("pairing-code")
                Button("Pair") { core.send(.pair(code: code, name: nil)) }
                    .disabled(busy)
                    .accessibilityIdentifier("pair")
                Button("Scan QR code") { scanning = true }
                    .disabled(busy)
                    .accessibilityIdentifier("scan")
                Button("Try demo") { core.send(.startDemo) }
                    .disabled(busy)
                    .accessibilityIdentifier("try-demo")
            }
            .listRowBackground(Theme.Palette.surface)
            if busy {
                HStack {
                    ProgressView()
                    Text("Connecting to your desktop...")
                        .foregroundStyle(Theme.Palette.muted)
                }
                .listRowBackground(Color.clear)
            }
            if let message = errorText {
                Text(verbatim: message)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("pairing-error")
                    .listRowBackground(Color.clear)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.Palette.main)
        .sheet(isPresented: $scanning) {
            ScannerSheet { scanned in core.send(.pair(code: scanned, name: nil)) }
        }
    }

    private var errorText: String? {
        switch core.view.pairingError {
        case .invalidCode: "This is not a pi-gui pairing code."
        case .refused: "The desktop refused this code. Make a new code in pi-gui Settings."
        case nil: nil
        }
    }
}
