import Foundation

enum PermissionState: String { case none, granted, missing }

/// Does the work of one phone tool. Its declaration is packages/tools/phone/<tool>.json.
@MainActor
protocol CapabilityModule {
    var tool: String { get }

    /// Whether iOS lets the app do it.
    func permission() async -> PermissionState

    /// Shows the question of the system. The caller checks afterwards what was granted.
    func askPermission() async throws

    /// The question on the card. Throws when the input is not valid.
    func question(_ input: [String: Any]) throws -> String

    /// Returns what happened; throws when nothing was done.
    func run(_ input: [String: Any]) async throws -> String
}

extension CapabilityModule {
    func permission() async -> PermissionState { .none }
    func askPermission() async throws {}
}

/// One for each declaration in packages/tools/phone that exists on this iOS.
@MainActor
func capabilityModules() -> [CapabilityModule] {
    var modules: [CapabilityModule] = [CalendarListModule(), CalendarCreateModule(), ClipboardModule(), NotifyModule(), MapModule()]
    if #available(iOS 26.0, *) { modules.append(AlarmModule()) }
    return modules
}

/// A text of the input, or "".
func text(_ input: [String: Any], _ name: String) -> String { input[name] as? String ?? "" }

func required(_ input: [String: Any], _ name: String) throws -> String {
    let value = text(input, name)
    guard !value.isEmpty else { throw Problem("\(name) is missing") }
    return value
}
