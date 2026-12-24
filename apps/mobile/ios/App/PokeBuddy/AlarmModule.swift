import AlarmKit
import SwiftUI

/// iOS opens its alarms to other apps since version 26. Such an alarm also rings in silent mode.
@available(iOS 26.0, *)
struct AlarmModule: CapabilityModule {
    private struct Nothing: AlarmMetadata {}

    let tool = "alarm.set"

    func permission() async -> PermissionState { AlarmManager.shared.authorizationState == .authorized ? .granted : .missing }

    func askPermission() async throws { _ = try await AlarmManager.shared.requestAuthorization() }

    func question(_ input: [String: Any]) throws -> String {
        let label = text(input, "label")
        return try written(time(input)) + (label.isEmpty ? "" : "\n\(label)")
    }

    func run(_ input: [String: Any]) async throws -> Done {
        let time = try time(input)
        let label = text(input, "label")
        let title = LocalizedStringResource(stringLiteral: label.isEmpty ? "闹钟" : label)
        let alert: AlarmPresentation.Alert
        if #available(iOS 26.1, *) {
            alert = .init(title: title)
        } else {
            alert = .init(title: title, stopButton: AlarmButton(text: "停止", textColor: .white, systemImageName: "stop.fill"))
        }
        let attributes = AlarmAttributes<Nothing>(presentation: AlarmPresentation(alert: alert), tintColor: .accentColor)
        _ = try await AlarmManager.shared.schedule(id: UUID(), configuration: .alarm(schedule: .relative(.init(time: time)), attributes: attributes))
        return Done(text: "An alarm rings at the next \(written(time)). It is PokeBuddy's own and is not listed in the Clock app")
    }

    private func written(_ time: Alarm.Schedule.Relative.Time) -> String { String(format: "%02d:%02d", time.hour, time.minute) }

    private func time(_ input: [String: Any]) throws -> Alarm.Schedule.Relative.Time {
        guard let match = text(input, "time").wholeMatch(of: /([01][0-9]|2[0-3]):([0-5][0-9])/), let hour = Int(match.1), let minute = Int(match.2) else {
            throw Problem("time must be HH:mm")
        }
        return .init(hour: hour, minute: minute)
    }
}
