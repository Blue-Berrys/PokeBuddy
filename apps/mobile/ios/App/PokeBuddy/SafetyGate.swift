import UIKit

/// The last check before an action (docs/spec/04-security.md). The owner agrees to one exact input,
/// which stays here; Node can only name its id afterwards, and only once. It also keeps the owner's
/// choice for each tool, so that neither the page nor Node can turn a card off.
@MainActor
final class SafetyGate {
    private typealias Declaration = [String: Any]

    private enum Mode: String { case off, ask, allow }

    /// Only the tools that exist here, in the order of the file.
    private let declarations: [Declaration]
    private let modules: [String: CapabilityModule]
    private var agreed: [String: (module: CapabilityModule, input: [String: Any])] = [:]
    private let choices = UserDefaults.standard

    init(declarations: [[String: Any]], modules: [CapabilityModule]) {
        self.modules = Dictionary(uniqueKeysWithValues: modules.map { ($0.tool, $0) })
        self.declarations = declarations.filter { declaration in
            guard (declaration["platforms"] as? [String])?.contains("ios") == true else { return false }
            // It needs a newer iOS than this one.
            return declaration["name"] as? String != "alarm.set" || modules.contains { $0.tool == "alarm.set" }
        }
    }

    /// Tools that run in Node have no module and bring their own question.
    func prepare(id: String, tool: String, input: [String: Any], nodeQuestion: String, reply: @escaping Reply) {
        guarded(reply) { [self] in
            let declaration = try find(tool)
            guard mode(declaration) != .off else { throw Problem("The owner turned this tool off") }
            let module = modules[tool]
            let question = try module?.question(input) ?? nodeQuestion
            if let module, await module.permission() == .missing {
                _ = try Sheet.screen()
                try await module.askPermission()
                guard await module.permission() != .missing else { throw Problem("The owner did not give the system permission") }
            }
            // Anything but an explicit "allow" asks. The owner may have changed it meanwhile.
            switch mode(declaration) {
            case .off: throw Problem("The owner turned this tool off")
            case .allow: break
            case .ask:
                let card = Sheet(title: title(declaration), caption: "主管请你确认", face: true)
                card.details(question)
                switch try await card.ask(no: "拒绝", yes: "允许") {
                case .yes: break
                case .no: throw Problem("The owner refused")
                case .none: throw Problem("The owner did not answer")
                }
            }
            if let module { agreed[id] = (module, input) }
            return ""
        }
    }

    func run(id: String, reply: @escaping Reply) {
        guarded(reply) { [self] in
            guard let action = agreed.removeValue(forKey: id) else { throw Problem("The owner did not agree to this action") }
            return try await action.module.run(action.input).json()
        }
    }

    /// Every declaration with the owner's choice and the state of its permission, as JSON.
    func tools(reply: @escaping Reply) {
        guarded(reply) { [self] in
            var list: [[String: Any]] = []
            for declaration in declarations {
                let module = modules[name(declaration)]
                let permission = await module?.permission() ?? .none
                list.append([
                    "declaration": declaration, "mode": mode(declaration).rawValue, "native": module != nil, "permission": permission.rawValue,
                ])
            }
            return String(decoding: try JSONSerialization.data(withJSONObject: list), as: UTF8.self)
        }
    }

    /// "Do not ask" is the only choice that lowers the guard, so only it needs a card.
    func setMode(tool: String, mode wanted: String, reply: @escaping Reply) {
        guarded(reply) { [self] in
            let declaration = try find(tool)
            guard let wanted = Mode(rawValue: wanted) else { throw Problem("Unknown choice") }
            guard wanted != .allow || declaration["confirm"] as? String != "always" else { throw Problem("This tool always asks") }
            if wanted == .allow, mode(declaration) != .allow {
                let card = Sheet(title: "以后不再询问？")
                card.text("主管使用“\(title(declaration))”时将直接执行，不再弹出确认。")
                // A refusal is an answer, not an error: the choice stays as it was.
                guard try await card.ask(no: "拒绝", yes: "允许") == .yes else { return "" }
            }
            choices.set(wanted.rawValue, forKey: key(declaration))
            return ""
        }
    }

    private func find(_ tool: String) throws -> Declaration {
        guard let declaration = declarations.first(where: { name($0) == tool }) else { throw Problem("Unknown tool") }
        return declaration
    }

    private func name(_ declaration: Declaration) -> String { declaration["name"] as? String ?? "" }
    private func title(_ declaration: Declaration) -> String { declaration["title"] as? String ?? name(declaration) }
    private func key(_ declaration: Declaration) -> String { "tool.\(name(declaration))" }

    private func mode(_ declaration: Declaration) -> Mode {
        let confirm = declaration["confirm"] as? String
        guard let saved = choices.string(forKey: key(declaration)) else { return confirm == "allow" ? .allow : .ask }
        let mode = Mode(rawValue: saved) ?? .ask
        return mode == .allow && confirm == "always" ? .ask : mode
    }

    private func guarded(_ reply: @escaping Reply, _ work: @escaping () async throws -> String) {
        Task {
            do {
                reply(true, try await work())
            } catch {
                reply(false, error.localizedDescription)
            }
        }
    }
}
