import UIKit

struct ClipboardModule: CapabilityModule {
    let tool = "clipboard.write"

    func question(_ input: [String: Any]) throws -> String { try required(input, "text") }

    func run(_ input: [String: Any]) async throws -> Done {
        UIPasteboard.general.string = try required(input, "text")
        return Done(text: "The text is on the clipboard")
    }
}
