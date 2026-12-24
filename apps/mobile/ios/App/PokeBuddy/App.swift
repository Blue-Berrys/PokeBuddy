import SwiftUI
import UserNotifications

@main
struct PokeBuddyApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    private let page = PageController()

    var body: some Scene {
        WindowGroup {
            // The page draws under the system bars. Only the keyboard makes it smaller.
            Page(controller: page)
                .ignoresSafeArea(.container)
                .onOpenURL { page.open($0) }
        }
    }
}

private struct Page: UIViewControllerRepresentable {
    let controller: PageController

    func makeUIViewController(context: Context) -> PageController { controller }
    func updateUIViewController(_: PageController, context: Context) {}
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_: UIApplication, didFinishLaunchingWithOptions _: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { Answered.hide() }
        }
        do {
            try NodeRuntime.start()
        } catch {
            // Without its runtime the app can do nothing.
            fatalError("The runtime did not start: \(error.localizedDescription)")
        }
        return true
    }

    /// Also while the app is on screen.
    func userNotificationCenter(_: UNUserNotificationCenter, willPresent _: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }
}
