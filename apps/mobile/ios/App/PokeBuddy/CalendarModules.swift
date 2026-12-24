import EventKit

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

@MainActor
private protocol CalendarTool: CapabilityModule {}

extension CalendarTool {
    func permission() async -> PermissionState {
        let status = EKEventStore.authorizationStatus(for: .event)
        if #available(iOS 17.0, *) { return status == .fullAccess ? .granted : .missing }
        return status == .authorized ? .granted : .missing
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

    func run(_ input: [String: Any]) async throws -> String {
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
        return events.isEmpty ? "No events" : String(decoding: try JSONEncoder().encode(events), as: UTF8.self)
    }
}

struct CalendarCreateModule: CalendarTool {
    let tool = "calendar.create"

    func question(_ input: [String: Any]) throws -> String {
        let (start, end) = try span(input, "start", "end")
        return try [required(input, "title"), "\(shown(start)) – \(shown(end))", text(input, "location")].filter { !$0.isEmpty }.joined(separator: "\n")
    }

    func run(_ input: [String: Any]) async throws -> String {
        let (start, end) = try span(input, "start", "end")
        guard let calendar = store.defaultCalendarForNewEvents else { throw Problem("This phone has no calendar that can be written to") }
        let event = EKEvent(eventStore: store)
        event.calendar = calendar
        event.title = try required(input, "title")
        event.startDate = start
        event.endDate = end
        event.location = input["location"] as? String
        try store.save(event, span: .thisEvent)
        return "Added to the calendar \"\(calendar.title)\""
    }
}
