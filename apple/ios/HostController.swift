import UIKit
import WebKit
import UserNotifications

final class HostController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView?
    private var server: ShellServer?
    private var wide = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 7 / 255, green: 19 / 255, blue: 28 / 255, alpha: 1)
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("www") else { return }
        let server = ShellServer(root: root)
        do { try server.start() } catch { return }
        self.server = server
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let script = WKUserScript(source: bridgeSource(version: version), injectionTime: .atDocumentStart, forMainFrameOnly: true)
        config.userContentController.addUserScript(script)
        config.userContentController.add(self, name: "orion")
        let web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = view.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        view.addSubview(web)
        self.web = web
        if let page = URL(string: "http://127.0.0.1:\(server.port)/") {
            web.load(URLRequest(url: page))
        }
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        wide ? .landscape : .all
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "orion", let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        switch op {
        case "openUrl":
            openLink(body["url"] as? String ?? "", install: false)
        case "beginInstall":
            openLink(body["url"] as? String ?? "", install: true)
        case "notify":
            postNote(body["title"] as? String ?? "", body["body"] as? String ?? "")
        case "setWide":
            wide = (body["on"] as? Bool) ?? false
            if #available(iOS 16.0, *) { setNeedsUpdateOfSupportedInterfaceOrientations() }
        default:
            break
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if url.host == "127.0.0.1" {
            decisionHandler(.allow)
            return
        }
        if navigationAction.navigationType == .linkActivated, url.scheme == "https" {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == "127.0.0.1" ? .grant : .deny)
    }

    private func openLink(_ raw: String, install: Bool) {
        let allowed = install ? officialRelease(raw) : studioPage(raw) || officialRelease(raw)
        guard allowed, let url = URL(string: raw) else {
            if install { report(progress: 100, log: "That download is not a Smooth Orion release.", error: true, done: true) }
            return
        }
        UIApplication.shared.open(url)
        if install { report(progress: 100, log: "The official iOS build is opening. Installing it on a phone needs Apple's signature.", done: true) }
    }

    private func postNote(_ title: String, _ body: String) {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else { return }
            let content = UNMutableNotificationContent()
            let safeTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
            content.title = String((safeTitle.isEmpty ? "Chat" : safeTitle).prefix(80))
            content.body = String(body.trimmingCharacters(in: .whitespacesAndNewlines).prefix(180))
            center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
        }
    }

    private func report(progress: Int, log: String, error: Bool = false, done: Bool = false) {
        let payload: [String: Any] = ["progress": progress, "log": log, "error": error, "done": done]
        guard let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.web?.evaluateJavaScript("window.smoothOrionUpdate&&window.smoothOrionUpdate(\(json))")
        }
    }

    private func bridgeSource(version: String) -> String {
        let safe = version.filter { $0.isNumber || $0 == "." }
        return """
        window.SmoothOrion = {
          platform: function() { return "ios"; },
          version: function() { return "\(safe)"; },
          openUrl: function(url) { window.webkit.messageHandlers.orion.postMessage({op:"openUrl", url:String(url || "")}); },
          beginInstall: function(url) { window.webkit.messageHandlers.orion.postMessage({op:"beginInstall", url:String(url || "")}); },
          notify: function(title, body) { window.webkit.messageHandlers.orion.postMessage({op:"notify", title:String(title || ""), body:String(body || "")}); },
          setThreadOpen: function() {},
          setWide: function(on) { window.webkit.messageHandlers.orion.postMessage({op:"setWide", on:!!on}); },
          httpPost: function(url, body, contentType, authorization, apiKey) { return shellPost("/__shell/http", {url:url, body:body, contentType:contentType, authorization:authorization, apiKey:apiKey}); },
          httpPostB64: function(url, body, contentType, authorization, apiKey) { return shellPost("/__shell/http-b64", {url:url, body:body, contentType:contentType, authorization:authorization, apiKey:apiKey}); }
        };
        function shellPost(path, payload) {
          try {
            var xhr = new XMLHttpRequest();
            xhr.open("POST", path, false);
            xhr.setRequestHeader("Content-Type", "application/json");
            xhr.send(JSON.stringify(payload));
            return xhr.responseText || "502\\ntext/plain\\n";
          } catch (error) {
            return "502\\ntext/plain\\n";
          }
        }
        """
    }
}

private func officialRelease(_ raw: String) -> Bool {
    guard let url = URL(string: raw), url.scheme == "https", url.host == "github.com", url.user == nil, url.query == nil, url.fragment == nil else { return false }
    guard let match = url.path.range(of: #"^/kodai-rr/Smooth-oRion/releases/download/v(\d+\.\d+\.\d+)/Smooth-Orion-(android|ios|mac-arm64|mac-x64|windows)-(\d+\.\d+\.\d+)\.(apk|zip|dmg)$"#, options: .regularExpression) else { return false }
    let whole = String(url.path[match])
    let parts = whole.split(separator: "/")
    let tag = parts.dropLast().last.map(String.init)?.dropFirst() ?? ""
    let file = parts.last.map(String.init) ?? ""
    return file.contains("-\(tag).")
}

private func studioPage(_ raw: String) -> Bool {
    guard let url = URL(string: raw), url.scheme == "https", url.host == "github.com", url.user == nil, url.query == nil, url.fragment == nil else { return false }
    return url.path == "/kodai-rr/Smooth-oRion" || url.path.hasPrefix("/kodai-rr/Smooth-oRion/")
}
