import { withHandler } from "../lib/http.mjs";

export async function GET(request) {
    return withHandler(request, "health.check", async db => {
        await db.query("SELECT 1");
        return Response.json({ ok: true, driver: db.kind }, { headers: { "Cache-Control": "no-store" } });
    });
}
