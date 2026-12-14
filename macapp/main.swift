// 群聊工作台的 Mac 外壳：启动本地服务，用独立窗口显示页面，退出时一起停掉。
import Cocoa
import WebKit

// 代码所在文件夹：build.sh 编译时写进 Info.plist
let home = ProcessInfo.processInfo.environment["AGENT_CHAT_HOME"]
    ?? Bundle.main.object(forInfoDictionaryKey: "AgentChatHome") as? String ?? NSHomeDirectory() + "/agent-chat"
let data = ProcessInfo.processInfo.environment["AGENT_CHAT_DATA"] ?? home + "/data"
let selftest = CommandLine.arguments.firstIndex(of: "--selftest").map { CommandLine.arguments[$0 + 1] }

final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse,
                    newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

/// 读出带口令的链接，确认对面确实是本服务（正确口令会返回 302）。
func liveLink() -> URL? {
    guard let text = try? String(contentsOfFile: data + "/网页链接.txt", encoding: .utf8),
          let url = URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines)), url.host == "127.0.0.1" else { return nil }
    let done = DispatchSemaphore(value: 0)
    var ok = false
    let session = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    var request = URLRequest(url: url)
    request.timeoutInterval = 1
    session.dataTask(with: request) { _, response, _ in
        ok = (response as? HTTPURLResponse)?.statusCode == 302
        done.signal()
    }.resume()
    done.wait()
    session.finishTasksAndInvalidate()
    return ok ? url : nil
}

final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var server: Process?

    func applicationDidFinishLaunching(_ note: Notification) {
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1180, height: 780))
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "群聊工作台"
        window.contentView = web
        window.minSize = NSSize(width: 820, height: 560)
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("main")
        buildMenu()
        if selftest == nil {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        connect()
    }

    func connect() {
        DispatchQueue.global().async {
            if let url = liveLink() { return self.open(url) }
            DispatchQueue.main.sync { self.startServer() }
            for _ in 0..<60 {
                Thread.sleep(forTimeInterval: 0.25)
                if let url = liveLink() { return self.open(url) }
            }
            DispatchQueue.main.async { self.fail("后台服务没有启动起来。请看 \(data)/server.log。") }
        }
    }

    func startServer() {
        guard FileManager.default.fileExists(atPath: home + "/server.py") else { return }
        try? FileManager.default.createDirectory(atPath: data, withIntermediateDirectories: true)
        let log = data + "/server.log"
        FileManager.default.createFile(atPath: log, contents: nil)
        let p = Process()
        // 用登录 shell 启动，才能拿到和终端一样的 PATH 与代理设置
        p.executableURL = URL(fileURLWithPath: "/bin/zsh")
        p.arguments = ["-lc", "export PATH=\"$PATH:/opt/homebrew/bin:$HOME/.local/bin\"; exec python3 -B server.py"]
        p.currentDirectoryURL = URL(fileURLWithPath: home)
        if let out = FileHandle(forWritingAtPath: log) { p.standardOutput = out; p.standardError = out }
        try? p.run()
        server = p
    }

    func open(_ url: URL) { DispatchQueue.main.async { self.web.load(URLRequest(url: url)) } }

    func fail(_ text: String) {
        if selftest != nil { print("失败：" + text); NSApp.terminate(nil); return }
        let a = NSAlert()
        a.messageText = "打不开群聊工作台"
        a.informativeText = text
        a.runModal()
    }

    // 网页里的提示框、确认框、选图片，在应用里要自己实现
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "好")
        a.beginSheetModal(for: window) { _ in completionHandler() }
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "确定"); a.addButton(withTitle: "取消")
        a.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }
    func webView(_ w: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedContentTypes = [.png, .jpeg, .gif, .webP]
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // 录语音：只有本机这个页面可以用麦克风
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == "127.0.0.1" && type == .microphone ? .grant : .deny)
    }

    // 只在窗口里打开本机页面，外部链接交给浏览器
    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let host = url.host, host != "127.0.0.1" else { return decisionHandler(.allow) }
        if action.navigationType == .linkActivated { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ w: WKWebView, didFinish navigation: WKNavigation!) {
        guard let shot = selftest else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
            w.evaluateJavaScript("document.title + '｜左侧条目 ' + document.querySelectorAll('#items .item').length + '｜消息 ' + document.querySelectorAll('.msg').length") { value, error in
                print("页面：", value ?? error ?? "无")
                w.takeSnapshot(with: nil) { image, _ in
                    if let tiff = image?.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
                       let png = rep.representation(using: .png, properties: [:]) {
                        try? png.write(to: URL(fileURLWithPath: shot))
                    }
                    NSApp.terminate(nil)
                }
            }
        }
    }

    // 关窗口只是收起来（和微信一样），点程序坞图标再打开；⌘Q 才真正退出
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil)
        if liveLink() == nil { connect() }
        return true
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationWillTerminate(_ note: Notification) {
        if let p = server, p.isRunning { p.terminate(); p.waitUntilExit() }
    }

    @objc func reload() { web.reload() }
    @objc func zoomIn() { web.pageZoom += 0.1 }
    @objc func zoomOut() { web.pageZoom = max(0.6, web.pageZoom - 0.1) }
    @objc func zoomReset() { web.pageZoom = 1 }

    // 没有菜单的话，⌘C / ⌘V / ⌘A 都不起作用
    func buildMenu() {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [(String, Selector?, String)]) {
            let top = NSMenuItem(), sub = NSMenu(title: title)
            for (name, action, key) in items {
                if name == "-" { sub.addItem(.separator()) } else { sub.addItem(withTitle: name, action: action, keyEquivalent: key) }
            }
            top.submenu = sub
            bar.addItem(top)
        }
        menu("群聊工作台", [("隐藏群聊工作台", #selector(NSApplication.hide(_:)), "h"), ("-", nil, ""), ("退出群聊工作台", #selector(NSApplication.terminate(_:)), "q")])
        menu("编辑", [("撤销", Selector(("undo:")), "z"), ("重做", Selector(("redo:")), "Z"), ("-", nil, ""), ("剪切", #selector(NSText.cut(_:)), "x"),
                     ("拷贝", #selector(NSText.copy(_:)), "c"), ("粘贴", #selector(NSText.paste(_:)), "v"), ("全选", #selector(NSText.selectAll(_:)), "a")])
        menu("显示", [("重新载入", #selector(App.reload), "r"), ("放大", #selector(App.zoomIn), "="), ("缩小", #selector(App.zoomOut), "-"), ("实际大小", #selector(App.zoomReset), "0")])
        menu("窗口", [("最小化", #selector(NSWindow.performMiniaturize(_:)), "m"), ("关闭窗口", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = bar
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(selftest == nil ? .regular : .prohibited)
app.run()
