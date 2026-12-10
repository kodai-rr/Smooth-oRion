const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");
const { lookup } = require("node:dns").promises;
const { ALLOWED_POST, reserved } = require("./release-check.cjs");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
};

const BODY_CAP = 2_000_000;

function packed(status, type, bytes) {
  const payload = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes || ""), "utf8");
  return `${status}\n${type || "application/octet-stream"}\n${payload.toString("base64")}`;
}

function safeFile(root, requestPath) {
  const decoded = decodeURIComponent(requestPath.split("?")[0]);
  if (decoded.includes("\0") || decoded.includes("\\")) return "";
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  if (!relative || relative.split("/").some((part) => part === ".." || part === ".")) return "";
  const full = path.resolve(root, relative);
  const base = path.resolve(root);
  if (full !== base && !full.startsWith(base + path.sep)) return "";
  return full;
}

async function publicHost(name) {
  const found = await lookup(name, { all: true, verbatim: true });
  if (!found.length) return false;
  return found.every((item) => !reserved(item.address));
}

function postHttps(target, bytes, contentType, authorization, apiKey) {
  return new Promise((resolve) => {
    let url;
    try {
      url = new URL(target);
    } catch {
      resolve(packed(400, "text/plain", "That address is not available."));
      return;
    }
    if (url.protocol !== "https:" || !ALLOWED_POST.has(url.hostname)) {
      resolve(packed(400, "text/plain", "That address is not available."));
      return;
    }
    publicHost(url.hostname).then((ok) => {
      if (!ok) {
        resolve(packed(400, "text/plain", "That address is not available."));
        return;
      }
      const request = https.request({
        protocol: "https:",
        hostname: url.hostname,
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: {
          "Content-Length": bytes.length,
          ...(contentType ? { "Content-Type": contentType } : {}),
          ...(authorization ? { Authorization: authorization } : {}),
          ...(apiKey ? { "x-api-key": apiKey } : {}),
        },
        timeout: 45000,
      }, (response) => {
        const chunks = [];
        let total = 0;
        response.on("data", (chunk) => {
          if (total >= BODY_CAP) return;
          const take = chunk.subarray(0, BODY_CAP - total);
          chunks.push(take);
          total += take.length;
        });
        response.on("end", () => {
          const type = String(response.headers["content-type"] || "application/octet-stream").split(";")[0];
          resolve(packed(response.statusCode || 502, type, Buffer.concat(chunks)));
        });
      });
      request.on("timeout", () => request.destroy(new Error("timed out")));
      request.on("error", (error) => resolve(packed(502, "text/plain", error.message || "request failed")));
      request.end(bytes);
    }).catch(() => resolve(packed(400, "text/plain", "That address is not available.")));
  });
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    request.on("data", (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error("too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function createShellServer(root) {
  const server = http.createServer(async (request, response) => {
    const remote = request.socket.remoteAddress || "";
    if (remote !== "127.0.0.1" && remote !== "::ffff:127.0.0.1") {
      response.writeHead(403);
      response.end();
      return;
    }
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (request.method === "POST" && (url.pathname === "/__shell/http" || url.pathname === "/__shell/http-b64")) {
      try {
        const raw = JSON.parse((await readBody(request, BODY_CAP + 800_000)).toString("utf8"));
        const body = url.pathname === "/__shell/http-b64"
          ? Buffer.from(typeof raw.body === "string" ? raw.body : "", "base64")
          : Buffer.from(typeof raw.body === "string" ? raw.body : "", "utf8");
        if (body.length > BODY_CAP) throw new Error("too large");
        const result = await postHttps(
          typeof raw.url === "string" ? raw.url : "",
          body,
          typeof raw.contentType === "string" ? raw.contentType.slice(0, 120) : "",
          typeof raw.authorization === "string" ? raw.authorization.slice(0, 4000) : "",
          typeof raw.apiKey === "string" ? raw.apiKey.slice(0, 4000) : "",
        );
        response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        response.end(result);
      } catch {
        response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        response.end(packed(400, "text/plain", "That request was not accepted."));
      }
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405);
      response.end();
      return;
    }
    const file = safeFile(root, url.pathname);
    if (!file) {
      response.writeHead(404);
      response.end();
      return;
    }
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) {
        response.writeHead(404);
        response.end();
        return;
      }
      const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
      response.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Cache-Control": "no-store" });
      if (request.method === "HEAD") {
        response.end();
        return;
      }
      fs.createReadStream(file).pipe(response);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: typeof address === "object" && address ? address.port : 0 });
    });
  });
}

module.exports = { createShellServer, packed, postHttps };
