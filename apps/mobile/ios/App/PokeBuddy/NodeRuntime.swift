import UIKit

typealias Reply = (_ ok: Bool, _ text: String) -> Void

/// What the page and the tools throw. The Herder reads the text.
struct Problem: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

/// Runs Node on its own thread, once per process, and routes its messages.
enum NodeRuntime {
    private static var gate: SafetyGate!
    private static var keys: KeyVault!

    /// The keys that prove to the owner's other devices who this phone is.
    private static let secrets = SealedStore(service: "device-keys")

    /// Receives what the page may show, on the main thread. Nothing else reaches the web view.
    static var onUiEvent: (([String: Any]) -> Void)?

    /// The private folder that Node gets.
    static func folder() throws -> URL {
        try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("runtime", isDirectory: true)
    }

    @MainActor
    static func start() throws {
        let files = FileManager.default
        var folder = try folder()
        let modelKeys = SealedStore(service: "model-keys")
        if !files.fileExists(atPath: folder.path) {
            // The keychain outlives an app that was deleted. Its keys must not come back.
            try modelKeys.clear()
            try secrets.clear()
            try files.createDirectory(at: folder, withIntermediateDirectories: true)
        }
        var noBackup = URLResourceValues()
        noBackup.isExcludedFromBackup = true
        try folder.setResourceValues(noBackup)
        let cache = try files.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)

        guard let runtime = Bundle.main.url(forResource: "runtime", withExtension: nil) else { throw Problem("The runtime is missing") }
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: runtime.appendingPathComponent("tools.json")))
        gate = SafetyGate(declarations: json as? [[String: Any]] ?? [], modules: capabilityModules())
        keys = KeyVault(saved: modelKeys)

        setenv("HOME", folder.path, 1)
        setenv("TZ", TimeZone.current.identifier, 1)
        // iOS lets no app make code at run time, so V8 only interprets.
        let arguments = ["node", "--jitless", runtime.appendingPathComponent("main.cjs").path, folder.path, cache.path]
        let thread = Thread {
            let code = NodeHost.run(withArguments: arguments, onMessage: receive)
            NSLog("Node ended with %d", code)
        }
        thread.name = "node"
        // V8 expects more stack than a thread has by default.
        thread.stackSize = 8 * 1024 * 1024
        thread.start()
    }

    /// A command from the page. The page cannot send any other kind of message.
    static func command(_ command: [String: Any]) { send(["type": "command", "command": command]) }

    private static func send(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }
        NodeHost.send(String(decoding: data, as: UTF8.self))
    }

    /// On the Node thread.
    private static func receive(_ text: String) {
        guard let message = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any] else { return }
        // A secret counts as saved once the call is over (packages/runtime/src/devices.ts), so it does not wait for the main thread.
        if message["type"] as? String == "secret.set" {
            answer(message) { try secrets.set("devices", $0("value")); return "" }
        } else {
            DispatchQueue.main.async { MainActor.assumeIsolated { route(message) } }
        }
    }

    private static func reply(to message: [String: Any]) -> Reply {
        let id = message["id"] as? String ?? ""
        return { ok, text in send(["type": "reply", "id": id, "ok": ok, "text": text]) }
    }

    /// Replies with what `work` returns or throws. It gets a function that reads a text of the message.
    private static func answer(_ message: [String: Any], _ work: ((String) throws -> String) throws -> String) {
        let reply = reply(to: message)
        do {
            reply(true, try work { name in
                guard let value = message[name] as? String else { throw Problem("\(name) is missing") }
                return value
            })
        } catch {
            reply(false, error.localizedDescription)
        }
    }

    @MainActor
    private static func route(_ message: [String: Any]) {
        let reply = reply(to: message)
        let text = { (name: String) in message[name] as? String ?? "" }
        switch text("type") {
        case "prepare":
            gate.prepare(id: text("id"), tool: text("tool"), input: message["input"] as? [String: Any] ?? [:], nodeQuestion: text("question"), reply: reply)
        case "run": gate.run(id: text("id"), reply: reply)
        case "tools": gate.tools(reply: reply)
        case "tool.mode": gate.setMode(tool: text("tool"), mode: text("mode"), reply: reply)
        case "permissions.open":
            UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!)
            reply(true, "")
        case "key.get": answer(message) { try keys.get($0("origin")) }
        case "key.edit": keys.edit(origin: text("origin"), reply: reply)
        case "key.remove": answer(message) { try keys.remove($0("origin")); return "" }
        case "secret.get": answer(message) { _ in try secrets.get("devices") }
        case "device.name": reply(true, UIDevice.current.name)
        case "result.open":
            Task {
                do {
                    // An alarm has no page of its own on iOS, so only events come here.
                    try await MadeEvents.open(text("result"))
                    reply(true, "")
                } catch {
                    reply(false, error.localizedDescription)
                }
            }
        case "event.undo": answer(message) { try MadeEvents.undo($0("event")); return "" }
        case "answered": Answered.tell(ok: message["ok"] as? Bool ?? false, text: text("text"))
        case "sources":
            // iOS gives no app the text messages or the notifications of others.
            let none = #"{"on":false,"allowed":false,"last":0}"#
            reply(true, #"{"sms":\#(none),"notification":\#(none)}"#)
        case "service": TurnTime.set(message["on"] as? Bool ?? false)
        case "ui":
            if let event = message["event"] as? [String: Any] { onUiEvent?(event) }
        // Widgets, watches and schedules are for Android.
        case "widgets", "widget.pin", "source.apps", "recorded", "wake", "notice": break
        default: reply(false, "This is not possible on an iPhone")
        }
    }
}

/// Asks iOS for time to finish a turn after the owner leaves the app. It gives about half a minute;
/// then the app stands still, and the turn is tried again when the owner comes back.
@MainActor
enum TurnTime {
    private static var task = UIBackgroundTaskIdentifier.invalid

    static func set(_ on: Bool) {
        if on, task == .invalid {
            task = UIApplication.shared.beginBackgroundTask(withName: "turn") { end() }
        } else if !on {
            end()
        }
    }

    private static func end() {
        guard task != .invalid else { return }
        UIApplication.shared.endBackgroundTask(task)
        task = .invalid
    }
}
