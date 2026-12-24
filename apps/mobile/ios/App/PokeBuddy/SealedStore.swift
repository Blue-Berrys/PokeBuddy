import Foundation
import Security

/// Named secrets in the keychain. They stay on this device and are in no backup.
struct SealedStore {
    let service: String

    /// The secret, or "". Throws when a saved one cannot be read.
    func get(_ name: String) throws -> String {
        var query = item(name)
        query[kSecReturnData] = true
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound { return "" }
        try check(status)
        guard let data = found as? Data, let secret = String(data: data, encoding: .utf8) else { throw Problem("The saved secret cannot be read") }
        return secret
    }

    /// Saved when it returns. An empty secret removes the saved one.
    func set(_ name: String, _ secret: String) throws {
        if secret.isEmpty { return try delete(item(name)) }
        let value = [kSecValueData: Data(secret.utf8)] as [CFString: Any]
        let status = SecItemUpdate(item(name) as CFDictionary, value as CFDictionary)
        if status != errSecItemNotFound { return try check(status) }
        // Readable while the phone is locked, so that a turn can end in the background.
        let new = item(name).merging(value) { $1 }.merging([kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 }
        try check(SecItemAdd(new as CFDictionary, nil))
    }

    func clear() throws { try delete([kSecClass: kSecClassGenericPassword, kSecAttrService: service]) }

    private func item(_ name: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: name]
    }

    private func delete(_ query: [CFString: Any]) throws {
        let status = SecItemDelete(query as CFDictionary)
        if status != errSecItemNotFound { try check(status) }
    }

    private func check(_ status: OSStatus) throws {
        guard status == errSecSuccess else {
            throw Problem("Keychain: \(SecCopyErrorMessageString(status, nil) as String? ?? "error") (\(status))")
        }
    }
}
