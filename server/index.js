import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getChargePayload, refresh, startChargeCache } from "./chargeCache.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const assetsDir = path.join(root, "assets");

loadEnv(path.join(root, ".env"));

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 3000);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
};

function loadEnv(file) {
  if (!existsSync(file)) return;
  const text = readFileSync(file, "utf8");
  for (const line of text.split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function resolveInside(dir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^[/\\]+/, "");
  const full = path.resolve(dir, relative);
  const base = dir.endsWith(path.sep) ? dir : dir + path.sep;
  if (full !== dir && !full.startsWith(base)) return null;
  return full;
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}

async function sendFile(res, filePath, cacheControl, method) {
  let stat;
  try {
    stat = statSync(filePath);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  if (!stat.isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const body = method === "HEAD" ? null : await readFile(filePath);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;

    if (req.method !== "GET" && req.method !== "HEAD" && !(req.method === "POST" && pathname === "/api/charges/refresh")) {
      res.writeHead(405, { Allow: "GET, HEAD, POST" });
      res.end("Method not allowed");
      return;
    }

    if (pathname === "/api/charges" && req.method === "GET") {
      sendJson(res, 200, getChargePayload());
      return;
    }

    if (pathname === "/api/charges/refresh" && req.method === "POST") {
      req.resume();
      const payload = await refresh({ reason: "manual" });
      sendJson(res, 200, payload);
      return;
    }

    if (pathname === "/favicon.ico") {
      const logo = resolveInside(assetsDir, "/pit.png");
      await sendFile(res, logo, "public, max-age=86400", req.method);
      return;
    }

    if (pathname.startsWith("/assets/")) {
      const filePath = resolveInside(assetsDir, pathname.slice("/assets".length));
      if (!filePath) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bad path");
        return;
      }
      await sendFile(res, filePath, "public, max-age=86400", req.method);
      return;
    }

    const relative = pathname === "/" ? "/index.html" : pathname;
    const filePath = resolveInside(publicDir, relative);
    if (!filePath) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad path");
      return;
    }
    await sendFile(res, filePath, "no-cache", req.method);
  } catch (error) {
    console.error(`${new Date().toISOString()} [server] ${error.message}`);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal error");
    }
  }
});

await startChargeCache();

server.listen(PORT, HOST, () => {
  console.log(`Arrest Log listening on http://${HOST}:${PORT}`);
});
