// Menu bar dot for the pr-dm-listener: green while its Slack Socket Mode connection is up.
import AppKit

let waits = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".claude/slack-waits")
let marker = waits.appendingPathComponent(".connected")
let log = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/pr-dm-listener.log")
let job = "gui/\(getuid())/com.bazak.pr-dm-listener"

/// When the live connection opened, or nil. The listener leaves the marker behind when it is killed, so the pid must be alive.
func connectedSince() -> Date? {
    guard let pid = (try? String(contentsOf: marker, encoding: .utf8)).flatMap({ Int32($0) }), kill(pid, 0) == 0 else { return nil }
    return (try? FileManager.default.attributesOfItem(atPath: marker.path))?[.modificationDate] as? Date
}

func watchedThreads() -> Int {
    ((try? FileManager.default.contentsOfDirectory(atPath: waits.path)) ?? []).filter { $0.hasSuffix(".json") }.count
}

final class StatusController: NSObject, NSMenuDelegate {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    let state = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    let threads = NSMenuItem(title: "", action: nil, keyEquivalent: "")

    override init() {
        super.init()
        let menu = NSMenu()
        menu.delegate = self
        menu.addItem(state)
        menu.addItem(threads)
        menu.addItem(.separator())
        menu.addItem(action("Restart listener", #selector(restart)))
        menu.addItem(action("Open log", #selector(openLog)))
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        item.menu = menu
        refresh()
        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.refresh() }
    }

    func action(_ title: String, _ selector: Selector) -> NSMenuItem {
        let entry = NSMenuItem(title: title, action: selector, keyEquivalent: "")
        entry.target = self
        return entry
    }

    func refresh() {
        let since = connectedSince()
        let color: NSColor = since == nil ? .systemRed : .systemGreen
        item.button?.attributedTitle = NSAttributedString(string: "●", attributes: [.foregroundColor: color])
        item.button?.toolTip = since == nil ? "Slack listener disconnected" : "Slack listener connected"
        state.title = since.map { "Slack connected since \(DateFormatter.localizedString(from: $0, dateStyle: .none, timeStyle: .short))" }
            ?? "Slack disconnected"
        let count = watchedThreads()
        threads.title = count == 1 ? "Watching 1 thread" : "Watching \(count) threads"
    }

    func menuWillOpen(_ menu: NSMenu) { refresh() }

    @objc func restart() {
        let launchctl = Process()
        launchctl.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        launchctl.arguments = ["kickstart", "-k", job]
        try? launchctl.run()
    }

    @objc func openLog() { NSWorkspace.shared.open(log) }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let controller = StatusController()
app.run()
