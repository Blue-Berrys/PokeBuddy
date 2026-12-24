import Capacitor
import PhotosUI
import WebKit

/// The page's only way to the runtime: commands in, events out.
@objc(RuntimePlugin)
final class RuntimePlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate {
    let identifier = "RuntimePlugin"
    let jsName = "Runtime"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
    ]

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

    /// Opens the picker of iOS. It runs outside the app, which only gets what the owner chose.
    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [self] in
            var options = PHPickerConfiguration()
            options.filter = .images
            options.selectionLimit = Pictures.most
            let picker = PHPickerViewController(configuration: options)
            picker.delegate = self
            bridge?.viewController?.present(picker, animated: true)
            call.resolve()
        }
    }

    /// The page puts them into the message. Only the owner sends it.
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        if results.isEmpty { return }
        Task { @MainActor in
            guard let folder = try? NodeRuntime.folder().appendingPathComponent("pictures", isDirectory: true) else { return }
            let (saved, unreadable) = await Pictures.save(results.map(\.itemProvider), in: folder)
            notifyListeners("shared", data: ["text": "", "pictures": saved, "problem": unreadable ? "unreadable" : ""], retainUntilConsumed: true)
        }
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
