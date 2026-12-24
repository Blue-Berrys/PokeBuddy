import Capacitor
import WebKit

/// The page's only way to the runtime: commands in, events out.
@objc(RuntimePlugin)
final class RuntimePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "RuntimePlugin"
    let jsName = "Runtime"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise)]

    override func load() {
        NodeRuntime.onUiEvent = { [weak self] event in self?.notifyListeners("event", data: event) }
    }

    /// Capacitor calls it when a page starts to load, which may be after the page has added its listeners.
    /// Then no event arrives and the page waits forever.
    override func removeAllListeners(_: CAPPluginCall) {}

    @objc func send(_ call: CAPPluginCall) {
        guard let command = call.getObject("command") else { return call.reject("command is missing") }
        NodeRuntime.command(command)
        call.resolve()
    }

    /// The room the system bars take.
    func insets(_ edge: UIEdgeInsets) {
        notifyListeners("insets", data: ["top": edge.top, "right": edge.right, "bottom": edge.bottom, "left": edge.left], retainUntilConsumed: true)
    }

    /// A link to pair was opened. The event waits until the page listens. The page only puts it into the field.
    func pair(_ link: URL) { notifyListeners("pair", data: ["link": link.absoluteString], retainUntilConsumed: true) }
}

final class PageController: CAPBridgeViewController {
    private let runtime = RuntimePlugin()

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(runtime)
        // Pages, the menu and sheets are entries in the history of the web view.
        webView?.allowsBackForwardNavigationGestures = true
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        runtime.insets(view.safeAreaInsets)
    }

    func open(_ link: URL) {
        if link.scheme == "agentherd", link.host == "pair" { runtime.pair(link) }
    }
}
