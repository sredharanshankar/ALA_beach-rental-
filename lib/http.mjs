import { metric } from "@vercel/functions";
import { DbConfigError, getDb } from "./db.mjs";
import { AppError } from "./service.mjs";

const COOKIE_NAME = "ala_session";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function readSessionToken(request) {
    const header = request.headers.get("cookie") || "";
    for (const part of header.split(";")) {
        const idx = part.indexOf("=");
        if (idx === -1) continue;
        const name = part.slice(0, idx).trim();
        if (name === COOKIE_NAME) {
            return decodeURIComponent(part.slice(idx + 1).trim());
        }
    }
    return "";
}

function isHttps(request) {
    const proto = request.headers.get("x-forwarded-proto");
    if (proto) return proto.split(",")[0].trim() === "https";
    return new URL(request.url).protocol === "https:";
}

export function sessionCookieHeader(request, token) {
    const parts = [
        `${COOKIE_NAME}=${encodeURIComponent(token)}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        token ? `Max-Age=${MAX_AGE_SECONDS}` : "Max-Age=0",
    ];
    if (isHttps(request)) parts.push("Secure");
    return parts.join("; ");
}

export function jsonWithSession(request, token, data, status = 200) {
    return Response.json(data, {
        status,
        headers: {
            "Set-Cookie": sessionCookieHeader(request, token),
            "Cache-Control": "no-store",
        },
    });
}

export async function readJsonBody(request) {
    try {
        return await request.json();
    } catch {
        throw new AppError(400, "Invalid JSON request body.");
    }
}

export async function withHandler(request, metricBase, handler) {
    const startedAt = performance.now();
    let outcome = "success";
    try {
        const db = await getDb();
        return await handler(db);
    } catch (error) {
        if (error instanceof AppError || error instanceof DbConfigError) {
            outcome = "client_error";
            return Response.json({ error: error.message }, { status: error.status });
        }
        outcome = "error";
        console.error(`[${metricBase}]`, error);
        return Response.json({ error: "Internal server error." }, { status: 500 });
    } finally {
        metric(metricBase, 1, { outcome });
        metric(`${metricBase}.duration_ms`, performance.now() - startedAt, { outcome });
    }
}
