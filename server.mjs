import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as health from "./api/health.mjs";
import * as state from "./api/state.mjs";
import * as signup from "./api/auth/signup.mjs";
import * as login from "./api/auth/login.mjs";
import * as phoneLogin from "./api/auth/phone-login.mjs";
import * as logout from "./api/auth/logout.mjs";
import * as bookings from "./api/bookings.mjs";
import * as account from "./api/account.mjs";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(rootDir, "public");

const routes = new Map([
    ["/api/health", health],
    ["/api/state", state],
    ["/api/auth/signup", signup],
    ["/api/auth/login", login],
    ["/api/auth/phone-login", phoneLogin],
    ["/api/auth/logout", logout],
    ["/api/bookings", bookings],
    ["/api/account", account],
]);

const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ttf": "font/ttf",
    ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
};

async function readBody(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return Buffer.concat(chunks);
}

async function toWebRequest(req, origin) {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) value.forEach(item => headers.append(key, item));
        else if (value !== undefined) headers.set(key, value);
    }
    const init = { method: req.method, headers };
    if (req.method !== "GET" && req.method !== "HEAD") {
        init.body = await readBody(req);
    }
    return new Request(origin + req.url, init);
}

async function sendWebResponse(res, webRes) {
    const headers = {};
    for (const [key, value] of webRes.headers.entries()) {
        if (key.toLowerCase() === "set-cookie") continue;
        headers[key] = value;
    }
    const cookies = typeof webRes.headers.getSetCookie === "function" ? webRes.headers.getSetCookie() : [];
    if (cookies.length) headers["set-cookie"] = cookies;
    res.writeHead(webRes.status, headers);
    const body = Buffer.from(await webRes.arrayBuffer());
    res.end(body);
}

export function createAppServer() {
    return http.createServer(async (req, res) => {
        const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
        const mod = routes.get(url.pathname);
        if (mod) {
            const handler = mod[req.method];
            if (!handler) {
                res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
                res.end(JSON.stringify({ error: "Method not allowed." }));
                return;
            }
            try {
                const webReq = await toWebRequest(req, url.origin);
                const webRes = await handler(webReq);
                await sendWebResponse(res, webRes);
            } catch (error) {
                console.error("[server]", error);
                res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
                res.end(JSON.stringify({ error: "Internal server error." }));
            }
            return;
        }

        const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname).replace(/^\/+/, "");
        const resolved = path.resolve(publicDir, relative);
        if (!resolved.startsWith(publicDir + path.sep) && resolved !== publicDir) {
            res.writeHead(403);
            res.end("Forbidden");
            return;
        }
        try {
            const data = await readFile(resolved);
            const ext = path.extname(resolved).toLowerCase();
            res.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" });
            res.end(data);
        } catch {
            res.writeHead(404);
            res.end("Not found");
        }
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const port = Number(process.env.PORT || 3000);
    const server = createAppServer();
    server.listen(port, () => {
        console.log(`ALA Beach Rentals listening on http://localhost:${port}`);
    });
}
