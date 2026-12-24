import UIKit

struct ClipboardModule: CapabilityModule {
    let tool = "clipboard.write"

    func question(_ input: [String: Any]) throws -> String { try required(input, "text") }

    func run(_ input: [String: Any]) async throws -> String {
        UIPasteboard.general.string = try required(input, "text")
        return "The text is on the clipboard"
    }
}
