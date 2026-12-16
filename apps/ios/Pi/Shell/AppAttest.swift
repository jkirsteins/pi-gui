import DeviceCheck
import Foundation
import PiRemoteTypes

/// Apple App Attest for the relay proof. The simulator has no App Attest, so it answers `.unsupported`.
@MainActor
enum AppAttest {
    struct Attestation {
        let key: Data
        let attestation: Data
    }

    static func perform(_ operation: AttestOperation) async -> AttestOutput {
        guard DCAppAttestService.shared.isSupported else { return .unsupported }
        do {
            switch operation {
            case .attest(let clientDataHash):
                let result = try await attest(clientDataHash: Data(clientDataHash))
                return .attested(key: [UInt8](result.key), attestation: [UInt8](result.attestation))
            case .assert(let key, let clientDataHash):
                let assertion = try await assert(key: Data(key), clientDataHash: Data(clientDataHash))
                return .asserted(assertion: [UInt8](assertion))
            }
        } catch {
            return .failed
        }
    }

    /// Makes a new key and has Apple attest it. The key id is the bytes of the string App Attest returns.
    static func attest(clientDataHash: Data) async throws -> Attestation {
        let service = DCAppAttestService.shared
        let keyId = try await service.generateKey()
        let attestation = try await service.attestKey(keyId, clientDataHash: clientDataHash)
        guard let key = Data(base64Encoded: keyId) else { throw AppAttestError.badKeyId }
        return Attestation(key: key, attestation: attestation)
    }

    static func assert(key: Data, clientDataHash: Data) async throws -> Data {
        try await DCAppAttestService.shared.generateAssertion(
            key.base64EncodedString(), clientDataHash: clientDataHash)
    }
}

enum AppAttestError: Error {
    case badKeyId
}
