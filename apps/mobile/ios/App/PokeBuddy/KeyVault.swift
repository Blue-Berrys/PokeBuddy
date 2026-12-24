import UIKit

/// Model keys, one per service (docs/spec/04-security.md). The owner types a key into a native sheet
/// that names the service, and it is only given out for that service. So a page that changes the
/// address cannot send the key elsewhere.
@MainActor
final class KeyVault {
    private let saved: SealedStore

    init(saved: SealedStore) { self.saved = saved }

    /// The key for this service, or "". Throws when a saved key cannot be read.
    func get(_ origin: String) throws -> String { try saved.get(origin) }

    func remove(_ origin: String) throws { try saved.set(origin, "") }

    /// Asks the owner for the key. An empty answer removes the saved one.
    func edit(origin: String, reply: @escaping Reply) {
        Task {
            do {
                let field = UITextField()
                field.isSecureTextEntry = true
                field.textContentType = .oneTimeCode // Keeps the password manager from offering to save it.
                field.autocorrectionType = .no
                field.autocapitalizationType = .none
                field.placeholder = "留空保存即删除"
                field.accessibilityLabel = "API Key"
                let sheet = Sheet(title: "填写 API Key")
                sheet.text(origin)
                sheet.field(field)
                if try await sheet.ask(no: "取消", yes: "保存") == .yes {
                    try saved.set(origin, (field.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines))
                }
                reply(true, "")
            } catch {
                reply(false, error.localizedDescription)
            }
        }
    }
}
