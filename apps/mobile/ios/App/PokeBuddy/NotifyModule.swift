import UserNotifications

struct NotifyModule: CapabilityModule {
    let tool = "notify.show"

    func permission() async -> PermissionState {
        // Soon after the phone starts, iOS may never answer. The list of tools, and with it the start of the
        // Herder, waits for this, so no answer in time counts as not allowed.
        await withCheckedContinuation { continuation in
            var waiting: CheckedContinuation<PermissionState, Never>? = continuation
            let finish = { (state: PermissionState) in
                waiting?.resume(returning: state)
                waiting = nil
            }
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                let status = settings.authorizationStatus
                DispatchQueue.main.async { finish(status == .notDetermined || status == .denied ? .missing : .granted) }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { finish(.missing) }
        }
    }

    func askPermission() async throws { _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) }

    func question(_ input: [String: Any]) throws -> String {
        try [required(input, "title"), text(input, "text")].filter { !$0.isEmpty }.joined(separator: "\n")
    }

    func run(_ input: [String: Any]) async throws -> String {
        let content = UNMutableNotificationContent()
        content.title = try required(input, "title")
        content.body = text(input, "text")
        content.sound = .default
        try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
        return "The notification was shown"
    }
}
