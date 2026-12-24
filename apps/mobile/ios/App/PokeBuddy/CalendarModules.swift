import EventKit
import UIKit

private let store = EKEventStore()

private func format(_ pattern: String) -> DateFormatter {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = pattern
    formatter.isLenient = false
    return formatter
}

private func shown(_ date: Date) -> String { format("yyyy-MM-dd HH:mm").string(from: date) }

/// Both ends of a span; throws when they are not in order.
private func span(_ input: [String: Any], _ from: String, _ to: String) throws -> (Date, Date) {
    let written = format("yyyy-MM-dd'T'HH:mm")
    guard let start = written.date(from: text(input, from)), let end = written.date(from: text(input, to)) else {
        throw Problem("\(from) and \(to) must be YYYY-MM-DDTHH:mm")
    }
    guard start < end else { throw Problem("\(to) must be after \(from)") }
    return (start, end)
}

/// What the owner can do with an event the Herder made.
@MainActor
enum MadeEvents {
    private static let key = "events"
    private static var ids: [String] {
        get { UserDefaults.standard.stringArray(forKey: key) ?? [] }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }

    static func add(_ id: String) { ids.append(id) }

    /// iOS has no link to one event, so the calendar opens at its time.
    static func open(_ id: String) async throws {
        guard let event = store.event(withIdentifier: id) else { throw Problem("日历里已经没有这个日程") }
        let link = URL(string: "calshow:\(event.startDate.timeIntervalSinceReferenceDate)")!
        guard await UIApplication.shared.open(link) else { throw Problem("打不开日历") }
    }

    /// The page asks for it, so it can only name events the Herder made.
    static func undo(_ id: String) throws {
        guard ids.contains(id) else { throw Problem("只能撤销主管新建的日程") }
        // Without the permission no event is found, and that is not the same as deleted.
        guard hasCalendarAccess() else { throw Problem("系统没有允许访问日历") }
        // Nothing to delete means the owner already did.
        if let event = store.event(withIdentifier: id) { try store.remove(event, span: .thisEvent) }
        ids.removeAll { $0 == id }
    }
}

private func hasCalendarAccess() -> Bool {
    let status = EKEventStore.authorizationStatus(for: .event)
    if #available(iOS 17.0, *) { return status == .fullAccess }
    return status == .authorized
}

@MainActor
private protocol CalendarTool: CapabilityModule {}

extension CalendarTool {
    func permission() async -> PermissionState {
        hasCalendarAccess() ? .granted : .missing
    }

    func askPermission() async throws {
        if #available(iOS 17.0, *) {
            _ = try await store.requestFullAccessToEvents()
        } else {
            _ = try await store.requestAccess(to: .event)
        }
    }
}

struct CalendarListModule: CalendarTool {
    private static let limit = 50

    let tool = "calendar.list"

    func question(_ input: [String: Any]) throws -> String {
        let (from, to) = try span(input, "from", "to")
        return "\(shown(from)) – \(shown(to))"
    }

    func run(_ input: [String: Any]) async throws -> Done {
        let (from, to) = try span(input, "from", "to")
        let found = store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: nil))
        let day = format("yyyy-MM-dd")
        let events = found.sorted { $0.startDate < $1.startDate }.prefix(Self.limit).map { event in
            var fields = ["title": event.title ?? ""]
            if event.isAllDay {
                fields["firstDay"] = day.string(from: event.startDate)
                fields["lastDay"] = day.string(from: event.endDate)
            } else {
                fields["start"] = shown(event.startDate)
                fields["end"] = shown(event.endDate)
            }
            if let location = event.location, !location.isEmpty { fields["location"] = location }
            return fields
        }
        return Done(text: events.isEmpty ? "No events" : String(decoding: try JSONEncoder().encode(events), as: UTF8.self))
    }
}

struct CalendarCreateModule: CalendarTool {
    let tool = "calendar.create"

    func question(_ input: [String: Any]) throws -> String {
        let (start, end) = try span(input, "start", "end")
        return try [required(input, "title"), "\(shown(start)) – \(shown(end))", text(input, "location")].filter { !$0.isEmpty }.joined(separator: "\n")
    }

    func run(_ input: [String: Any]) async throws -> Done {
        let (start, end) = try span(input, "start", "end")
        guard let calendar = store.defaultCalendarForNewEvents else { throw Problem("This phone has no calendar that can be written to") }
        let event = EKEvent(eventStore: store)
        event.calendar = calendar
        event.title = try required(input, "title")
        event.startDate = start
        event.endDate = end
        event.location = input["location"] as? String
        try store.save(event, span: .thisEvent)
        MadeEvents.add(event.eventIdentifier)
        return Done(text: "Added to the calendar \"\(calendar.title)\"", kind: "event", id: event.eventIdentifier)
    }
}
