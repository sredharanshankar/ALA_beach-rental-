import { readSessionToken, withHandler } from "../lib/http.mjs";
import { getClientState } from "../lib/service.mjs";

export async function GET(request) {
    return withHandler(request, "state.fetch", async db => {
        const state = await getClientState(db, readSessionToken(request));
        return Response.json(state, { headers: { "Cache-Control": "no-store" } });
    });
}
