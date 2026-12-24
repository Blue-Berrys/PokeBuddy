import UIKit
import UserNotifications

/// Tells the owner that the Herder has finished while the app is not on screen. It never asks for the permission.
@MainActor
enum Answered {
    private static let id = "answer"
    private static var isShown = false

    static func tell(ok: Bool, text: String) {
        let app = UIApplication.shared
        guard app.applicationState == .background else { return }
        let content = UNMutableNotificationContent()
        content.title = ok ? "主管答完了" : "主管没有答完"
        content.body = text
        content.sound = .default
        isShown = true
        // The turn is over, and with it the time iOS gave for it.
        let task = app.beginBackgroundTask(withName: id)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil)) { _ in
            DispatchQueue.main.async { app.endBackgroundTask(task) }
        }
    }

    /// The owner sees the app. This also runs at the start, when iOS may be slow to answer about notifications.
    static func hide() {
        guard isShown else { return }
        isShown = false
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
    }
}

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

    func run(_ input: [String: Any]) async throws -> Done {
        let content = UNMutableNotificationContent()
        content.title = try required(input, "title")
        content.body = text(input, "text")
        content.sound = .default
        try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
        return Done(text: "The notification was shown")
    }
}
