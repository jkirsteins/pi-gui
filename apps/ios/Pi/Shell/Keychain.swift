import Foundation
import Security

enum Keychain {
    private static var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "me.kirsteins.pi.remote",
            kSecAttrAccount as String: "credentials",
        ]
    }

    static func load() -> [UInt8]? {
        var read = query
        read[kSecReturnData as String] = true
        read[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(read as CFDictionary, &out) == errSecSuccess, let data = out as? Data else {
            return nil
        }
        return [UInt8](data)
    }

    static func save(_ value: [UInt8]) {
        delete()
        var add = query
        add[kSecValueData as String] = Data(value)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    static func delete() {
        SecItemDelete(query as CFDictionary)
    }
}
