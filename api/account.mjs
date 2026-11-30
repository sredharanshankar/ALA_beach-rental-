import { readJsonBody, readSessionToken, withHandler } from "../lib/http.mjs";
import { handleAccountAction } from "../lib/service.mjs";

export async function POST(request) {
    return withHandler(request, "account.action", async db => {
        const body = await readJsonBody(request);
        const result = await handleAccountAction(db, readSessionToken(request), body);
        return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    });
}
