#if DEBUG
    import CryptoKit
    import Foundation
    import SwiftUI

    /// Debug only. Makes one real attestation and two assertions and writes them to
    /// `Documents/app-attest-fixture.json`, which `ios.mjs record-app-attest` copies off the device.
    @MainActor
    struct AppAttestRecorderView: View {
        @State private var message = "Recording App Attest fixture..."

        var body: some View {
            Text(verbatim: message)
                .padding()
                .task { message = await Self.record() }
        }

        private static func base64Url(_ data: some DataProtocol) -> String {
            Data(data).base64EncodedString()
                .replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
        }

        private static func random(_ count: Int) -> String {
            base64Url((0..<count).map { _ in UInt8.random(in: 0...255) })
        }

        private static func clientDataHash(room: String, phone: String, nonce: String) -> Data {
            Data(SHA256.hash(data: Data("pi-relay-phone-v1\n\(room)\n\(phone)\n\(nonce)".utf8)))
        }

        private static func record() async -> String {
            do {
                let room = random(32)
                let phone = random(16)
                let nonces = (0..<3).map { _ in random(32) }
                let attested = try await AppAttest.attest(
                    clientDataHash: clientDataHash(room: room, phone: phone, nonce: nonces[0]))
                let recordedAt = ISO8601DateFormatter().string(from: Date())
                var assertions: [[String: String]] = []
                for nonce in nonces[1...] {
                    let assertion = try await AppAttest.assert(
                        key: attested.key,
                        clientDataHash: clientDataHash(room: room, phone: phone, nonce: nonce))
                    assertions.append(["nonce": nonce, "object": base64Url(assertion)])
                }
                let fixture: [String: Any] = [
                    "recordedAt": recordedAt,
                    "room": room,
                    "phone": phone,
                    "key": base64Url(attested.key),
                    "attestation": ["nonce": nonces[0], "object": base64Url(attested.attestation)],
                    "assertions": assertions,
                ]
                let data = try JSONSerialization.data(withJSONObject: fixture, options: [.sortedKeys])
                let documents = try FileManager.default.url(
                    for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                try data.write(to: documents.appendingPathComponent("app-attest-fixture.json"))
                return "App Attest fixture recorded"
            } catch {
                return "App Attest fixture failed: \(error)"
            }
        }
    }
#endif
