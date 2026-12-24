import UIKit

/// Hands a destination to Apple Maps.
struct MapModule: CapabilityModule {
    let tool = "map.navigate"

    func question(_ input: [String: Any]) throws -> String { try destination(input) }

    func run(_ input: [String: Any]) async throws -> Done {
        let destination = try destination(input)
        // iOS refuses it from the background.
        _ = try Sheet.screen()
        var link = URLComponents(string: "maps://")!
        link.queryItems = [URLQueryItem(name: "q", value: destination)]
        guard await UIApplication.shared.open(link.url!) else { throw Problem("There is no map app on this phone") }
        return Done(text: "The map app was opened with: \(destination)")
    }

    private func destination(_ input: [String: Any]) throws -> String {
        let destination = text(input, "destination").trimmingCharacters(in: .whitespacesAndNewlines)
        guard (1...200).contains(destination.count) else { throw Problem("destination must have 1 to 200 characters") }
        return destination
    }
}
