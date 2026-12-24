import XCTest

/// Scenarios of docs/spec/05-delivery.md in the iOS simulator. scripts/e2e-ios.mjs starts them, with the fake
/// model service. They need each other, so they are one test; E2E-CHAT sets the model service.
final class Scenarios: XCTestCase {
    private let app = XCUIApplication()
    private let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    @MainActor
    func testScenarios() throws {
        continueAfterFailure = false
        app.launch()
        scenario("E2E-CHAT") {
            tap("设置模型服务")
            tap("添加服务")
            tap("自定义")
            type("http://127.0.0.1:8787/v1\n", into: "服务地址")
            tap("fake-large")
            see("使用中")
            tap("返回")
            tap("返回")
            say("hello")
            see("piece 8")
        }
        scenario("E2E-ANTHROPIC") {
            tap("设置")
            tap("模型服务")
            tap("添加服务")
            tap("自定义")
            tap("Anthropic 兼容")
            type("http://127.0.0.1:8787\n", into: "服务地址")
            tap("fake-large")
            see("删除这个服务")
            tap("返回")
            tap("返回")
            tap("返回")
            tap("主管，模型 fake-large")
            see("127.0.0.1:8787 · OpenAI 兼容")
            see("127.0.0.1:8787 · Anthropic 兼容")
            tap("fake-large", last: true)
            say("hello")
            see("part 8")
        }
        scenario("E2E-DENY") {
            say("clip")
            answer("拒绝")
            see("The owner refused")
        }
        // E2E-ALARM needs a real phone: the simulator of iOS 27.2 refuses AlarmKit to every app without asking.
        scenario("E2E-PERMISSION") {
            say("notify")
            allowInSystem(refuse: true)
            see("The owner did not give the system permission")
        }
        scenario("E2E-CALENDAR") {
            say("calnew")
            allowInSystem()
            see("Dentist")
            answer("允许")
            see("Added to the calendar")
            say("callist")
            see("2027-01-05 10:00")
            see("在日历里看")
            tap("撤销")
            see("已撤销")
        }
        scenario("E2E-SHOW") {
            say("trnew")
            answer("允许")
            see("还没有记录")
            tap("记一笔")
            type("73.5", into: "体重")
            tap("记一笔", last: true)
            see("73.5")
            app.terminate()
            app.launch()
            see("73.5")
        }
        scenario("E2E-PICTURE") {
            tap("添加图片")
            // The picker of iOS, with the pictures every new simulator has.
            let picture = app.images["PXGGridLayout-Info"].firstMatch
            XCTAssert(picture.waitForExistence(timeout: 40), "No pictures to pick")
            Thread.sleep(forTimeInterval: 1.5)
            picture.tap()
            let add = app.navigationBars.buttons.matching(NSPredicate(format: "label IN %@", ["添加", "Add", "完成", "Done"])).firstMatch
            XCTAssert(add.waitForExistence(timeout: 10), "The picker has no button to add")
            add.tap()
            see("要发的图片")
            tap("发送")
            see("Saw pictures: 1")
        }
        scenario("E2E-RESUME") {
            say("slow")
            see("part 2")
            app.terminate()
            app.launch()
            see("上次回答被中断了")
            tap("继续")
            see("part 20")
        }
    }

    @MainActor
    private func scenario(_ name: String, _ steps: () -> Void) {
        XCTContext.runActivity(named: name) { activity in
            steps()
            let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            picture.name = name
            picture.lifetime = .keepAlways
            activity.add(picture)
        }
        print("\(name) passed")
    }

    @MainActor
    private func find(_ words: String, _ kind: XCUIElement.ElementType = .any) -> XCUIElementQuery {
        app.descendants(matching: kind).matching(NSPredicate(format: "label CONTAINS %@", words))
    }

    @MainActor
    private func see(_ words: String) { XCTAssert(find(words).firstMatch.waitForExistence(timeout: 40), "Did not see: \(words)") }

    @MainActor
    private func tap(_ words: String, last: Bool = false) {
        // A button with aria-pressed is a switch on iOS.
        let kinds: [XCUIElement.ElementType] = [.button, .link, .switch]
        let buttons = app.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", words, kinds.map { NSNumber(value: $0.rawValue) })
        )
        XCTAssert(buttons.firstMatch.waitForExistence(timeout: 40), "No button: \(words)")
        // Pages slide in.
        Thread.sleep(forTimeInterval: 0.7)
        let all = buttons.allElementsBoundByIndex
        // The exact name first: "设置" is also in "设置模型服务".
        let named = all.filter { $0.label == words }
        let choice = named.isEmpty ? all : named
        guard let button = last ? choice.last : choice.first else { return XCTFail("No button: \(words)") }
        button.tap()
    }

    /// A card ignores taps in its first half second.
    @MainActor
    private func answer(_ words: String) {
        let button = app.buttons[words]
        XCTAssert(button.waitForExistence(timeout: 40), "No card with: \(words)")
        Thread.sleep(forTimeInterval: 1.2)
        button.tap()
    }

    /// The question of iOS comes before the card.
    @MainActor
    private func allowInSystem(refuse: Bool = false) {
        let alert = system.alerts.firstMatch
        XCTAssert(alert.waitForExistence(timeout: 40), "The system did not ask")
        let names = alert.buttons.allElementsBoundByIndex.map(\.label)
        let refusal = NSPredicate(format: "label BEGINSWITH 'Don' OR label BEGINSWITH '不'")
        let button = refuse ? alert.buttons.matching(refusal).firstMatch : alert.buttons.matching(NSCompoundPredicate(notPredicateWithSubpredicate: refusal)).firstMatch
        XCTAssert(button.exists, "No such answer in \(names)")
        button.tap()
    }

    @MainActor
    private func type(_ words: String, into name: String) {
        let field = app.webViews.textFields.matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
        XCTAssert(field.waitForExistence(timeout: 40), "No field: \(name)")
        // Pages slide in, and a tap during that lands on another field.
        var frame = CGRect.null
        for _ in 0..<40 where field.frame != frame {
            frame = field.frame
            Thread.sleep(forTimeInterval: 0.5)
        }
        field.tap()
        let focused = expectation(for: NSPredicate(format: "hasKeyboardFocus == true"), evaluatedWith: field)
        wait(for: [focused], timeout: 20)
        field.typeText(words)
    }

    @MainActor
    private func say(_ words: String) {
        let field = app.webViews.textViews["消息"]
        XCTAssert(field.waitForExistence(timeout: 40), "No field for a message")
        field.tap()
        field.typeText(words)
        tap("发送")
    }
}
