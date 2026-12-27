const crypto = require("node:crypto");
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");
const { lookup } = require("node:dns").promises;
const { ALLOWED_POST, officialRelease, reserved } = require("./release-check.cjs");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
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

function allowedPostPath(url) {
  const pathName = url.pathname;
  if (url.hostname === "api.x.ai") return pathName === "/v1/chat/completions";
  if (url.hostname === "openrouter.ai") return pathName === "/api/v1/chat/completions";
  if (url.hostname === "api.groq.com") return pathName === "/openai/v1/chat/completions" || pathName === "/openai/v1/audio/transcriptions";
  if (url.hostname === "api.openai.com") return pathName === "/v1/chat/completions" || pathName === "/v1/audio/transcriptions";
  if (url.hostname === "api.anthropic.com") return pathName === "/v1/messages";
  if (url.hostname === "generativelanguage.googleapis.com") return pathName.startsWith("/v1beta/");
  if (url.hostname === "api.kartaview.org") return pathName.startsWith("/1.0/");
  return false;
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
    if (url.protocol !== "https:" || !ALLOWED_POST.has(url.hostname) || !allowedPostPath(url)) {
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

function officialFeed(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash
    && url.hostname === "github.com"
    && url.pathname === "/kodai-rr/Smooth-oRion/releases.atom";
}

function redirectHost(hostname) {
  return hostname === "github.com"
    || hostname === "release-assets.githubusercontent.com"
    || hostname === "objects.githubusercontent.com"
    || hostname === "github-releases.githubusercontent.com";
}

function mapTileTarget(url) {
  const kind = url.searchParams.get("kind");
  const values = ["z", "x", "y"].map((key) => url.searchParams.get(key) || "");
  if ((kind !== "street" && kind !== "satellite") || values.some((value) => !/^\d{1,2}$/.test(value))) return "";
  const [z, x, y] = values.map(Number);
  const span = 2 ** z;
  if (z > 18 || x >= span || y >= span) return "";
  const layer = kind === "satellite" ? "World_Imagery" : "World_Street_Map";
  return `https://server.arcgisonline.com/ArcGIS/rest/services/${layer}/MapServer/tile/${z}/${y}/${x}`;
}

function getHttps(target, hops = 0) {
  return new Promise((resolve) => {
    let url;
    try {
      url = new URL(target);
    } catch {
      resolve(packed(400, "text/plain", "That address is not available."));
      return;
    }
    const first = hops === 0;
    if (first && !officialFeed(target)) {
      resolve(packed(400, "text/plain", "That address is not available."));
      return;
    }
    if (!first && (url.protocol !== "https:" || !redirectHost(url.hostname))) {
      resolve(packed(502, "text/plain", "Could not reach GitHub"));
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
        method: "GET",
        headers: { "User-Agent": "SmoothOrion", Accept: "application/atom+xml, application/xml, text/xml" },
        timeout: 20000,
      }, (response) => {
        const location = response.headers.location;
        if (response.statusCode >= 300 && response.statusCode < 400 && location && hops < 3) {
          response.resume();
          let next;
          try {
            next = new URL(location, url).href;
          } catch {
            resolve(packed(502, "text/plain", "Could not reach GitHub"));
            return;
          }
          resolve(getHttps(next, hops + 1));
          return;
        }
        const chunks = [];
        let total = 0;
        response.on("data", (chunk) => {
          if (total >= 2_000_000) return;
          const take = chunk.subarray(0, 2_000_000 - total);
          chunks.push(take);
          total += take.length;
        });
        response.on("end", () => {
          const type = String(response.headers["content-type"] || "application/xml").split(";")[0];
          resolve(packed(response.statusCode || 502, type, Buffer.concat(chunks)));
        });
      });
      request.on("timeout", () => request.destroy(new Error("timed out")));
      request.on("error", () => resolve(packed(502, "text/plain", "Could not reach GitHub")));
      request.end();
    }).catch(() => resolve(packed(400, "text/plain", "That address is not available.")));
  });
}

function downloadOfficial(target, dest, onProgress, hops = 0) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(target);
    } catch {
      reject(new Error("That download is not a Smooth Orion release."));
      return;
    }
    if (hops === 0 && !officialRelease(target)) {
      reject(new Error("That download is not a Smooth Orion release."));
      return;
    }
    if (hops > 0 && (url.protocol !== "https:" || !redirectHost(url.hostname))) {
      reject(new Error("Could not reach GitHub"));
      return;
    }
    const request = https.request({
      protocol: "https:",
      hostname: url.hostname,
      path: `${url.pathname}${url.search}`,
      method: "GET",
      headers: { "User-Agent": "SmoothOrion" },
      timeout: 120000,
    }, (response) => {
      const location = response.headers.location;
      if (response.statusCode >= 300 && response.statusCode < 400 && location && hops < 4) {
        response.resume();
        let next;
        try {
          next = new URL(location, url).href;
        } catch {
          reject(new Error("Could not reach GitHub"));
          return;
        }
        resolve(downloadOfficial(next, dest, onProgress, hops + 1));
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`GitHub returned ${response.statusCode || 502}`));
        return;
      }
      const total = Number(response.headers["content-length"]) || 0;
      let got = 0;
      const file = fs.createWriteStream(dest);
      response.on("data", (chunk) => {
        got += chunk.length;
        if (total > 0) onProgress(Math.min(88, 8 + Math.round((got / total) * 80)));
      });
      response.pipe(file);
      file.on("finish", () => file.close(() => resolve(dest)));
      file.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new Error("Could not reach GitHub")));
    request.on("error", () => reject(new Error("Could not reach GitHub")));
    request.end();
  });
}

const PAGE_POLICY = "default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' https: wss: ws:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

function createShellServer(root, port) {
  const token = crypto.randomBytes(32).toString("hex");
  let busy = 0;
  const server = http.createServer(async (request, response) => {
    const remote = request.socket.remoteAddress || "";
    if (remote !== "127.0.0.1" && remote !== "::ffff:127.0.0.1") {
      response.writeHead(403);
      response.end();
      return;
    }
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (request.method === "POST" && (url.pathname === "/__shell/http" || url.pathname === "/__shell/http-b64")) {
      if (request.headers["x-orion-shell"] !== token) {
        response.writeHead(403);
        response.end();
        return;
      }
      if (busy >= 4) {
        response.writeHead(429);
        response.end();
        return;
      }
      busy += 1;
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
      } finally {
        busy -= 1;
      }
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/tile") {
      const target = mapTileTarget(url);
      if (!target) {
        response.writeHead(400);
        response.end();
        return;
      }
      const tileUrl = new URL(target);
      const upstream = https.request({
        protocol: "https:",
        hostname: tileUrl.hostname,
        path: tileUrl.pathname,
        method: "GET",
        headers: { "User-Agent": "SmoothOrion" },
        timeout: 15000,
      }, (tile) => {
        const type = String(tile.headers["content-type"] || "");
        if (tile.statusCode !== 200 || !type.startsWith("image/")) {
          tile.resume();
          response.writeHead(502);
          response.end();
          return;
        }
        response.writeHead(200, {
          "Content-Type": type,
          "Cache-Control": "public, max-age=3600",
          "Cross-Origin-Resource-Policy": "same-origin",
        });
        tile.pipe(response);
      });
      upstream.on("timeout", () => upstream.destroy(new Error("timed out")));
      upstream.on("error", () => {
        if (!response.headersSent) response.writeHead(502);
        response.end();
      });
      upstream.end();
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
      response.writeHead(200, {
        "Content-Type": type,
        "Content-Length": stat.size,
        "Cache-Control": "no-store",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "credentialless",
        "Content-Security-Policy": PAGE_POLICY,
      });
      if (request.method === "HEAD") {
        response.end();
        return;
      }
      fs.createReadStream(file).pipe(response);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, token, port: typeof address === "object" && address ? address.port : 0 });
    });
  });
}

module.exports = { createShellServer, packed, postHttps, getHttps, downloadOfficial, mapTileTarget, SHELL_PORT: 39241 };
