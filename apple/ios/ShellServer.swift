import Foundation
import Darwin

private let allowedPost: Set<String> = [
    "api.x.ai",
    "openrouter.ai",
    "api.groq.com",
    "generativelanguage.googleapis.com",
    "api.openai.com",
    "api.anthropic.com",
    "api.kartaview.org",
]

private let bodyCap = 2_000_000

private final class RedirectStop: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

final class ShellServer {
    private(set) var root: URL
    private(set) var port: UInt16 = 0
    let shellToken = UUID().uuidString
    private var listenFD: Int32 = -1
    private let redirect = RedirectStop()
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 45
        config.timeoutIntervalForResource = 45
        let queue = OperationQueue()
        queue.maxConcurrentOperationCount = 1
        return URLSession(configuration: config, delegate: redirect, delegateQueue: queue)
    }()

    init(root: URL) {
        self.root = root
    }

    func stop() {
        let fd = listenFD
        listenFD = -1
        if fd >= 0 { close(fd) }
    }

    func start() throws {
        let fd = socket(AF_INET, SOCK_STREAM, 0)
        if fd < 0 { throw POSIXError(.EIO) }
        var reuse: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout.size(ofValue: reuse)))
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = UInt16(39241).bigEndian
        addr.sin_addr.s_addr = inet_addr("127.0.0.1")
        let bound = withUnsafePointer(to: &addr) { pointer -> Int32 in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { raw in
                bind(fd, raw, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        if bound != 0 || listen(fd, 32) != 0 {
            close(fd)
            throw POSIXError(.EIO)
        }
        var named = sockaddr_in()
        var length = socklen_t(MemoryLayout<sockaddr_in>.size)
        let got = withUnsafeMutablePointer(to: &named) { pointer -> Int32 in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { raw in
                getsockname(fd, raw, &length)
            }
        }
        if got != 0 {
            close(fd)
            throw POSIXError(.EIO)
        }
        listenFD = fd
        port = UInt16(bigEndian: named.sin_port)
        _ = session
        Thread.detachNewThread { [weak self] in
            self?.acceptLoop()
        }
    }

    private func acceptLoop() {
        while listenFD >= 0 {
            var clientAddr = sockaddr_in()
            var length = socklen_t(MemoryLayout<sockaddr_in>.size)
            let client = withUnsafeMutablePointer(to: &clientAddr) { pointer -> Int32 in
                pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { raw in
                    accept(listenFD, raw, &length)
                }
            }
            if client < 0 { continue }
            if clientAddr.sin_addr.s_addr != inet_addr("127.0.0.1") {
                close(client)
                continue
            }
            Thread.detachNewThread { [weak self] in
                self?.serve(client)
            }
        }
    }

    private func serve(_ client: Int32) {
        defer { close(client) }
        guard let header = readUntilHeader(client), let request = parse(header) else { return }
        if request.method == "POST" && (request.path == "/__shell/http" || request.path == "/__shell/http-b64") {
            if headerValue(header, "x-orion-shell") != shellToken {
                writeAll(client, Data("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8))
                return
            }
            let raw = readCount(client, request.length)
            let text = String(data: raw, encoding: .utf8) ?? ""
            let result = proxy(text, base64: request.path == "/__shell/http-b64")
            writeAll(client, Data("HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: \(result.count)\r\nConnection: close\r\n\r\n".utf8) + Data(result.utf8))
            return
        }
        if request.method != "GET" && request.method != "HEAD" {
            writeAll(client, Data("HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8))
            return
        }
        guard let file = safeFile(request.path), let data = try? Data(contentsOf: file) else {
            writeAll(client, Data("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8))
            return
        }
        let type = mime(file)
        var head = "HTTP/1.1 200 OK\r\nContent-Type: \(type)\r\nContent-Length: \(data.count)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
        var payload = Data(head.utf8)
        if request.method == "GET" { payload.append(data) }
        writeAll(client, payload)
    }

    private func proxy(_ text: String, base64: Bool) -> String {
        guard let body = text.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
              let target = json["url"] as? String,
              let url = URL(string: target),
              url.scheme == "https",
              let host = url.host?.lowercased(),
              allowedPost.contains(host),
              publicHost(host) else {
            return packed(400, "text/plain", "That address is not available.")
        }
        let bytes: Data
        if base64 {
            bytes = Data(base64Encoded: (json["body"] as? String) ?? "") ?? Data()
        } else {
            bytes = Data(((json["body"] as? String) ?? "").utf8)
        }
        if bytes.count > bodyCap { return packed(400, "text/plain", "That request was not accepted.") }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = bytes
        if let type = json["contentType"] as? String, !type.isEmpty { request.setValue(String(type.prefix(120)), forHTTPHeaderField: "Content-Type") }
        if let authorization = json["authorization"] as? String, !authorization.isEmpty { request.setValue(String(authorization.prefix(4000)), forHTTPHeaderField: "Authorization") }
        if let apiKey = json["apiKey"] as? String, !apiKey.isEmpty { request.setValue(String(apiKey.prefix(4000)), forHTTPHeaderField: "x-api-key") }
        let semaphore = DispatchSemaphore(value: 0)
        var result = packed(502, "text/plain", "request failed")
        let task = session.dataTask(with: request) { data, response, error in
            if let error {
                result = packed(502, "text/plain", error.localizedDescription)
            } else if let http = response as? HTTPURLResponse {
                let type = http.mimeType ?? "application/octet-stream"
                let payload = data ?? Data()
                let limited = payload.count > bodyCap ? payload.prefix(bodyCap) : payload[...]
                result = packed(http.statusCode, type, Data(limited))
            }
            semaphore.signal()
        }
        task.resume()
        _ = semaphore.wait(timeout: .now() + 50)
        return result
    }

    private func safeFile(_ requestPath: String) -> URL? {
        let path = requestPath.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
        if path.contains("\\") || path.contains("\0") { return nil }
        let relative = path == "/" ? "index.html" : path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if relative.isEmpty || relative.split(separator: "/").contains(where: { $0 == ".." || $0 == "." }) { return nil }
        let file = root.appendingPathComponent(relative)
        let base = root.standardizedFileURL.path
        let full = file.standardizedFileURL.path
        if full != base && !full.hasPrefix(base + "/") { return nil }
        return file
    }

    private func mime(_ url: URL) -> String {
        switch url.pathExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "json", "map": return "application/json"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "gif": return "image/gif"
        case "svg": return "image/svg+xml"
        case "webp": return "image/webp"
        case "mp3": return "audio/mpeg"
        case "wav": return "audio/wav"
        case "ogg": return "audio/ogg"
        default: return "application/octet-stream"
        }
    }
}

private func packed(_ status: Int, _ type: String, _ data: Data) -> String {
    let limited = data.count > bodyCap ? data.prefix(bodyCap) : data[...]
    return "\(status)\n\(type)\n\(Data(limited).base64EncodedString())"
}

private func packed(_ status: Int, _ type: String, _ text: String) -> String {
    packed(status, type, Data(text.utf8))
}

private func publicHost(_ name: String) -> Bool {
    var info: UnsafeMutablePointer<addrinfo>?
    if getaddrinfo(name, nil, nil, &info) != 0 { return false }
    defer { freeaddrinfo(info) }
    var cursor = info
    var any = false
    while let item = cursor {
        any = true
        if let address = item.pointee.ai_addr, reserved(address) { return false }
        cursor = item.pointee.ai_next
    }
    return any
}

private func reserved(_ pointer: UnsafeMutablePointer<sockaddr>) -> Bool {
    if pointer.pointee.sa_family == sa_family_t(AF_INET) {
        let address = pointer.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr }
        var bytes = [UInt8](repeating: 0, count: 4)
        var copy = address
        memcpy(&bytes, &copy, 4)
        return reservedV4(Int(bytes[0]), Int(bytes[1]))
    }
    if pointer.pointee.sa_family == sa_family_t(AF_INET6) {
        let address = pointer.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { $0.pointee.sin6_addr }
        var bytes = [UInt8](repeating: 0, count: 16)
        var copy = address
        memcpy(&bytes, &copy, 16)
        let loop = bytes[0..<15].allSatisfy { $0 == 0 } && bytes[15] == 1
        if loop { return true }
        if (bytes[0] & 0xfe) == 0xfc { return true }
        if bytes[0] == 0xfe && (bytes[1] & 0xc0) == 0x80 { return true }
    }
    return true
}

private func reservedV4(_ a: Int, _ b: Int) -> Bool {
    if a == 0 || a == 10 || a == 127 || a >= 224 { return true }
    if a == 100 && (64...127).contains(b) { return true }
    if a == 169 && b == 254 { return true }
    if a == 172 && (16...31).contains(b) { return true }
    if a == 192 && (b == 168 || b == 0) { return true }
    return a == 198 && (b == 18 || b == 19)
}

private struct Request {
    var method: String
    var path: String
    var length: Int
}

private func headerValue(_ header: String, _ name: String) -> String {
    let want = name.lowercased() + ":"
    for line in header.components(separatedBy: "\r\n") where line.lowercased().hasPrefix(want) {
        return line.split(separator: ":", maxSplits: 1).last.map { $0.trimmingCharacters(in: .whitespaces) } ?? ""
    }
    return ""
}

private func parse(_ header: String) -> Request? {
    let lines = header.components(separatedBy: "\r\n")
    guard let start = lines.first else { return nil }
    let parts = start.split(separator: " ")
    if parts.count < 2 { return nil }
    var length = 0
    for line in lines.dropFirst() {
        let lower = line.lowercased()
        if lower.hasPrefix("content-length:") {
            length = Int(line.split(separator: ":", maxSplits: 1).last?.trimmingCharacters(in: .whitespaces) ?? "") ?? 0
        }
    }
    if length < 0 || length > bodyCap + 800_000 { return nil }
    return Request(method: String(parts[0]), path: String(parts[1]), length: length)
}

private func readUntilHeader(_ fd: Int32) -> String? {
    var data = Data()
    var byte = [UInt8](repeating: 0, count: 1)
    while data.count < 16_384 {
        let count = read(fd, &byte, 1)
        if count <= 0 { return nil }
        data.append(byte[0])
        if data.count >= 4, data.suffix(4).elementsEqual([13, 10, 13, 10]) {
            return String(data: data, encoding: .utf8)
        }
    }
    return nil
}

private func readCount(_ fd: Int32, _ count: Int) -> Data {
    var data = Data()
    var buffer = [UInt8](repeating: 0, count: 8192)
    while data.count < count {
        let want = min(buffer.count, count - data.count)
        let got = read(fd, &buffer, want)
        if got <= 0 { break }
        data.append(buffer, count: got)
    }
    return data
}

private func writeAll(_ fd: Int32, _ data: Data) {
    data.withUnsafeBytes { raw in
        guard let base = raw.baseAddress else { return }
        var sent = 0
        while sent < data.count {
            let wrote = write(fd, base.advanced(by: sent), data.count - sent)
            if wrote <= 0 { return }
            sent += wrote
        }
    }
}
