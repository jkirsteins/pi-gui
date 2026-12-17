import Foundation
import Security

enum SecureRandom {
    static func fill(_ bytes: inout [UInt8]) -> OSStatus {
        #if DEBUG
            if ProcessInfo.processInfo.environment["PI_TEST_RANDOM_FAILS"] == "1" { return errSecUnimplemented }
        #endif
        return SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
    }
}
