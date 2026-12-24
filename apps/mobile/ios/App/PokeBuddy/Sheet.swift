import UIKit

/// A native window at the bottom of the screen, in the look of the page. The web view cannot reach it.
final class Sheet: UIViewController {
    enum Answer { case yes, no, none }

    private enum Look {
        // As in web/main.css.
        static let surface = color(0xFFFFFF, 0x1C1C1E)
        static let accent = color(0x0070E0, 0x0A84FF)
        static let ink = color(0x111113, 0xF5F5F7)
        static let dim = color(0x6C6C72, 0x98989F)
        static let inset = color(0xF4F4F7, 0x29292B)
        static let well = UIColor { UIColor(red: 118 / 255, green: 118 / 255, blue: 128 / 255, alpha: $0.userInterfaceStyle == .dark ? 0.26 : 0.12) }

        private static func color(_ light: Int, _ dark: Int) -> UIColor {
            UIColor { traits in
                let rgb = traits.userInterfaceStyle == .dark ? dark : light
                let part = { (shift: Int) in CGFloat(rgb >> shift & 0xFF) / 255 }
                return UIColor(red: part(16), green: part(8), blue: part(0), alpha: 1)
            }
        }
    }

    /// Longer ones are read as a sentence, not at a glance.
    private static let short = 24

    private let content = UIStackView()
    private let head = UIStackView()
    private let buttons = UIStackView()
    private let scroll = UIScrollView()
    private var firstField: UIView?
    private var shownAt = Date.distantFuture
    private var answer = Answer.none
    private var done: CheckedContinuation<Answer, Never>?

    init(title: String, caption: String = "", face: Bool = false) {
        super.init(nibName: nil, bundle: nil)
        for stack in [head, content] { stack.axis = .vertical }
        head.spacing = 4
        content.spacing = 14
        if face {
            let image = UIImageView(image: UIImage(named: "Face"))
            image.layer.cornerRadius = 17
            image.clipsToBounds = true
            image.widthAnchor.constraint(equalToConstant: 56).isActive = true
            image.heightAnchor.constraint(equalToConstant: 56).isActive = true
            let row = UIStackView(arrangedSubviews: [image])
            row.axis = .vertical
            row.alignment = .center
            head.addArrangedSubview(row)
            head.setCustomSpacing(12, after: row)
        }
        if !caption.isEmpty { head.addArrangedSubview(label(caption, 13, Look.dim, center: true)) }
        head.addArrangedSubview(label(title, 20, Look.ink, weight: .bold, center: true))
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("Only made in code") }

    /// Where a sheet can open. Throws when the owner cannot see the app.
    static func screen() throws -> UIViewController {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        // A question of the system leaves the app inactive for a moment.
        guard let scene = scenes.first(where: { $0.activationState == .foregroundActive || $0.activationState == .foregroundInactive }),
              var top = scene.windows.first(where: \.isKeyWindow)?.rootViewController ?? scene.windows.first?.rootViewController
        else { throw Problem("The app is not on screen, so the owner cannot be asked") }
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        return top
    }

    func text(_ words: String) { content.addArrangedSubview(label(words, 15, Look.dim, center: true)) }

    func field(_ field: UITextField) {
        field.font = .systemFont(ofSize: 16)
        field.textColor = Look.ink
        field.backgroundColor = Look.well
        field.layer.cornerRadius = 14
        field.leftView = UIView(frame: CGRect(x: 0, y: 0, width: 14, height: 0))
        field.leftViewMode = .always
        field.heightAnchor.constraint(equalToConstant: 48).isActive = true
        content.addArrangedSubview(field)
        firstField = firstField ?? field
    }

    /// What a tool wants to do. The first line is what matters most; the paragraphs after it stand in a box.
    /// A paragraph like "95588: words" has its sender above it.
    func details(_ words: String) {
        let parts = words.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        let lead = parts[0]
        let rest = parts.count > 1 ? parts[1] : ""
        let alone = rest.isEmpty && lead.count > Self.short
        if !alone {
            let big = lead.count <= 8 && lead.first?.isNumber == true
            if big || lead.count <= Self.short {
                content.addArrangedSubview(label(lead, big ? 44 : 18, Look.ink, weight: .medium, center: true))
            } else {
                text(lead)
            }
        }
        let rows = (alone ? lead : rest).split(separator: /\n\s*\n/).map(String.init).filter { !$0.allSatisfy(\.isWhitespace) }.flatMap { paragraph -> [String] in
            // A plain list, such as the fields of a tracker, has a row for each.
            let lines = paragraph.trimmingCharacters(in: .whitespacesAndNewlines).components(separatedBy: "\n")
            return lines.allSatisfy { $0.hasPrefix("· ") } ? lines.map { String($0.dropFirst(2)) } : [paragraph]
        }
        if rows.isEmpty { return }
        let box = UIStackView()
        box.axis = .vertical
        box.backgroundColor = Look.inset
        box.layer.cornerRadius = 18
        box.isLayoutMarginsRelativeArrangement = true
        box.directionalLayoutMargins = .init(top: 4, leading: 16, bottom: 4, trailing: 16)
        for (index, row) in rows.enumerated() {
            if index > 0 {
                let line = UIView()
                line.backgroundColor = Look.well
                line.heightAnchor.constraint(equalToConstant: 1).isActive = true
                box.addArrangedSubview(line)
            }
            let lines = UIStackView()
            lines.axis = .vertical
            lines.isLayoutMarginsRelativeArrangement = true
            lines.directionalLayoutMargins = .init(top: 11, leading: 0, bottom: 11, trailing: 0)
            let words = row.trimmingCharacters(in: .whitespacesAndNewlines)
            if let match = words.wholeMatch(of: /(\S{2,40}): ((?s).+)/) {
                lines.addArrangedSubview(label(String(match.1), 12, Look.dim))
                lines.addArrangedSubview(label(String(match.2), 15, Look.ink))
            } else {
                lines.addArrangedSubview(label(words, 15, Look.ink))
            }
            box.addArrangedSubview(lines)
        }
        content.addArrangedSubview(box)
    }

    /// Shows it and waits. Closing it in any other way than with a button is no answer.
    func ask(no: String, yes: String) async throws -> Answer {
        let screen = try Self.screen()
        buttons.addArrangedSubview(button(no, main: false, .no))
        buttons.addArrangedSubview(button(yes, main: true, .yes))
        modalPresentationStyle = .pageSheet
        sheetPresentationController?.detents = [.custom { [weak self] context in min(self?.height(context.containerTraitCollection) ?? 0, context.maximumDetentValue) }]
        sheetPresentationController?.preferredCornerRadius = 32
        return await withCheckedContinuation { continuation in
            done = continuation
            screen.present(self, animated: true)
            DispatchQueue.main.asyncAfter(deadline: .now() + 60) { [weak self] in
                guard let self, self.done != nil, self.firstField == nil || self.presentingViewController == nil else { return }
                self.close(.none)
            }
        }
    }

    private func close(_ answer: Answer) {
        self.answer = answer
        // It was never shown, for example because something else opened at the same time.
        if presentingViewController == nil { return finish() }
        dismiss(animated: true)
    }

    private func finish() {
        done?.resume(returning: answer)
        done = nil
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Look.surface
        buttons.spacing = 10
        buttons.distribution = .fillEqually
        scroll.alwaysBounceVertical = false
        scroll.addSubview(content)
        for part in [head, scroll, buttons, content] { part.translatesAutoresizingMaskIntoConstraints = false }
        for part in [head, scroll, buttons] {
            view.addSubview(part)
            part.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 20).isActive = true
            part.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -20).isActive = true
        }
        // A long text scrolls, and the buttons stay on the screen.
        NSLayoutConstraint.activate([
            head.topAnchor.constraint(equalTo: view.topAnchor, constant: 24),
            scroll.topAnchor.constraint(equalTo: head.bottomAnchor, constant: 10),
            buttons.topAnchor.constraint(equalTo: scroll.bottomAnchor, constant: 22),
            buttons.heightAnchor.constraint(equalToConstant: 50),
            buttons.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor, constant: -16),
            content.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
            content.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
            content.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            content.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            content.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        // The width is only known now, and with it the height of the words.
        if view.bounds.width != measuredWidth {
            measuredWidth = view.bounds.width
            sheetPresentationController?.invalidateDetents()
        }
    }

    private var measuredWidth: CGFloat = 0

    /// Without the safe area, which the system adds.
    private func height(_: UITraitCollection) -> CGFloat {
        let width = (view.bounds.width > 0 ? view.bounds.width : UIScreen.main.bounds.width) - 40
        let fit = { (part: UIView) in
            part.systemLayoutSizeFitting(CGSize(width: width, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height
        }
        return 24 + fit(head) + 10 + fit(content) + 22 + 50 + 16
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        shownAt = Date()
        firstField?.becomeFirstResponder()
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if isBeingDismissed || presentingViewController == nil { finish() }
    }

    private func label(_ words: String, _ size: CGFloat, _ color: UIColor, weight: UIFont.Weight = .regular, center: Bool = false) -> UILabel {
        let label = UILabel()
        label.text = words
        label.font = UIFontMetrics.default.scaledFont(for: .systemFont(ofSize: size, weight: weight), maximumPointSize: size * 1.5)
        label.adjustsFontForContentSizeCategory = true
        label.textColor = color
        label.numberOfLines = 0
        label.textAlignment = center ? .center : .natural
        return label
    }

    private func button(_ words: String, main: Bool, _ answer: Answer) -> UIButton {
        var look = UIButton.Configuration.filled()
        look.title = words
        look.cornerStyle = .capsule
        look.baseBackgroundColor = main ? Look.accent : Look.well
        look.baseForegroundColor = main ? .white : Look.ink
        return UIButton(configuration: look, primaryAction: UIAction { [weak self] _ in
            // It opens where the owner may be typing, and such a tap is no answer.
            guard let self, Date().timeIntervalSince(self.shownAt) > 0.5 else { return }
            self.close(answer)
        })
    }
}
