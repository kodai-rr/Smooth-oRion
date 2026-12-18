import UIKit
import WebKit
import UserNotifications
import zlib

final class HostController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView?
    private var server: ShellServer?
    private var wide = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 7 / 255, green: 19 / 255, blue: 28 / 255, alpha: 1)
        guard let root = studioRoot() else { return }
        let server = ShellServer(root: root)
        do { try server.start() } catch { return }
        self.server = server
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let script = WKUserScript(source: bridgeSource(version: version, token: server.shellToken), injectionTime: .atDocumentStart, forMainFrameOnly: true)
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
        guard message.name == "orion", message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        switch op {
        case "openUrl":
            openLink(body["url"] as? String ?? "", install: false)
        case "beginInstall":
            applyUpdate(body["url"] as? String ?? "")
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

    private func studioRoot() -> URL? {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("SmoothOrion/www", isDirectory: true)
        if let support, FileManager.default.fileExists(atPath: support.appendingPathComponent("index.html").path) {
            return support
        }
        return Bundle.main.resourceURL?.appendingPathComponent("www")
    }

    private func applyUpdate(_ raw: String) {
        guard officialRelease(raw), let url = URL(string: raw) else {
            report(progress: 100, log: "That download is not a Smooth Orion release.", error: true, done: true)
            return
        }
        report(progress: 8, log: "Downloading the update.")
        let delegate = ReleaseRedirect()
        let session = URLSession(configuration: .ephemeral, delegate: delegate, delegateQueue: nil)
        let task = session.downloadTask(with: url) { [weak self] location, response, error in
            guard let self else { return }
            if error != nil || location == nil {
                self.report(progress: 100, log: "Could not reach GitHub", error: true, done: true)
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard status == 200, let location else {
                self.report(progress: 100, log: "GitHub returned \(status)", error: true, done: true)
                return
            }
            do {
                self.report(progress: 92, log: "Installing the update into this app.")
                let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                    .appendingPathComponent("SmoothOrion/www", isDirectory: true)
                try extractWww(from: location, to: support)
                guard FileManager.default.fileExists(atPath: support.appendingPathComponent("index.html").path) else {
                    throw POSIXError(.ENOENT)
                }
                DispatchQueue.main.async {
                    self.server?.stop()
                    let next = ShellServer(root: support)
                    do {
                        try next.start()
                        self.server = next
                        if let page = URL(string: "http://127.0.0.1:\(next.port)/") {
                            self.web?.load(URLRequest(url: page))
                        }
                        self.report(progress: 100, log: "The update is installed. Smooth Orion restarted.", done: true)
                    } catch {
                        self.report(progress: 100, log: "The update did not apply.", error: true, done: true)
                    }
                }
            } catch {
                self.report(progress: 100, log: "The update did not apply.", error: true, done: true)
            }
        }
        task.resume()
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

    private func bridgeSource(version: String, token: String) -> String {
        let safe = version.filter { $0.isNumber || $0 == "." }
        let seal = token.filter { $0.isLetter || $0.isNumber || $0 == "-" }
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
            xhr.setRequestHeader("x-orion-shell", "\(seal)");
            xhr.send(JSON.stringify(payload));
            return xhr.responseText || "502\\ntext/plain\\n";
          } catch (error) {
            return "502\\ntext/plain\\n";
          }
        }
        """
    }
}

private final class ReleaseRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        let host = request.url?.host?.lowercased() ?? ""
        let allowed = host == "github.com"
            || host == "release-assets.githubusercontent.com"
            || host == "objects.githubusercontent.com"
            || host == "github-releases.githubusercontent.com"
        completionHandler(request.url?.scheme == "https" && allowed ? request : nil)
    }
}

private struct ZipEntry {
    let name: String
    let method: UInt16
    let compressedSize: Int
    let uncompressedSize: Int
    let localOffset: Int
}

private func extractWww(from zip: URL, to dest: URL) throws {
    let data = try Data(contentsOf: zip)
    if data.count > 80_000_000 { throw POSIXError(.EFBIG) }
    let bytes = [UInt8](data)
    guard let found = zipCentral(bytes) else { throw POSIXError(.EINVAL) }
    if FileManager.default.fileExists(atPath: dest.path) {
        try FileManager.default.removeItem(at: dest)
    }
    try FileManager.default.createDirectory(at: dest, withIntermediateDirectories: true)
    var written = 0
    for entry in found {
        if entry.name.hasSuffix("/") { continue }
        guard let relative = wwwRelative(entry.name), !relative.isEmpty, !relative.contains(".."), !relative.hasPrefix("/") else { continue }
        let file = dest.appendingPathComponent(relative)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        let payload = try zipBytes(bytes, entry)
        written += payload.count
        if written > 40_000_000 { throw POSIXError(.EFBIG) }
        try payload.write(to: file)
    }
}

private func wwwRelative(_ name: String) -> String? {
    let parts = name.split(separator: "/").map(String.init)
    guard let index = parts.firstIndex(of: "www"), index + 1 < parts.count else { return nil }
    return parts[(index + 1)...].joined(separator: "/")
}

private func zipCentral(_ bytes: [UInt8]) -> [ZipEntry]? {
    let minStart = max(0, bytes.count - 22 - 65535)
    var eocd = bytes.count - 22
    var found = -1
    while eocd >= minStart {
        if zip32(bytes, eocd) == 0x06054b50 {
            found = eocd
            break
        }
        eocd -= 1
    }
    if found < 0 { return nil }
    let count = Int(zip16(bytes, found + 10))
    var cursor = Int(zip32(bytes, found + 16))
    var entries: [ZipEntry] = []
    for _ in 0..<count {
        if cursor + 46 > bytes.count || zip32(bytes, cursor) != 0x02014b50 { return nil }
        let method = zip16(bytes, cursor + 10)
        let compressed = Int(zip32(bytes, cursor + 20))
        let uncompressed = Int(zip32(bytes, cursor + 24))
        let nameLength = Int(zip16(bytes, cursor + 28))
        let extra = Int(zip16(bytes, cursor + 30))
        let comment = Int(zip16(bytes, cursor + 32))
        let local = Int(zip32(bytes, cursor + 42))
        let start = cursor + 46
        let end = start + nameLength
        if end > bytes.count { return nil }
        let name = String(bytes: bytes[start..<end], encoding: .utf8) ?? ""
        entries.append(ZipEntry(name: name, method: method, compressedSize: compressed, uncompressedSize: uncompressed, localOffset: local))
        cursor = end + extra + comment
    }
    return entries
}

private func zipBytes(_ bytes: [UInt8], _ entry: ZipEntry) throws -> Data {
    let local = entry.localOffset
    if local + 30 > bytes.count || zip32(bytes, local) != 0x04034b50 { throw POSIXError(.EINVAL) }
    let nameLength = Int(zip16(bytes, local + 26))
    let extra = Int(zip16(bytes, local + 28))
    let start = local + 30 + nameLength + extra
    let end = start + entry.compressedSize
    if start < 0 || end > bytes.count || entry.uncompressedSize > 8_000_000 { throw POSIXError(.EINVAL) }
    let slice = Data(bytes[start..<end])
    if entry.method == 0 { return slice }
    if entry.method == 8 { return try inflateRaw(slice, entry.uncompressedSize) }
    throw POSIXError(.EINVAL)
}

private func inflateRaw(_ data: Data, _ size: Int) throws -> Data {
    var stream = z_stream()
    let opened = inflateInit2_(&stream, -15, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size))
    if opened != Z_OK { throw POSIXError(.EINVAL) }
    defer { inflateEnd(&stream) }
    var output = Data(count: max(size, 1))
    let room = output.count
    let status: Int32 = data.withUnsafeBytes { raw in
        output.withUnsafeMutableBytes { out in
            stream.next_in = UnsafeMutablePointer(mutating: raw.bindMemory(to: UInt8.self).baseAddress)
            stream.avail_in = uInt(data.count)
            stream.next_out = out.bindMemory(to: UInt8.self).baseAddress
            stream.avail_out = uInt(room)
            return inflate(&stream, Z_FINISH)
        }
    }
    if status != Z_STREAM_END { throw POSIXError(.EINVAL) }
    output.count = Int(stream.total_out)
    return output
}

private func zip16(_ bytes: [UInt8], _ index: Int) -> UInt16 {
    UInt16(bytes[index]) | (UInt16(bytes[index + 1]) << 8)
}

private func zip32(_ bytes: [UInt8], _ index: Int) -> UInt32 {
    UInt32(bytes[index]) | (UInt32(bytes[index + 1]) << 8) | (UInt32(bytes[index + 2]) << 16) | (UInt32(bytes[index + 3]) << 24)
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
