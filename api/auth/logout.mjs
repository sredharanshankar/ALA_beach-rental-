import { jsonWithSession, readSessionToken, withHandler } from "../../lib/http.mjs";
import { signOut } from "../../lib/service.mjs";

export async function POST(request) {
    return withHandler(request, "auth.logout", async db => {
        const state = await signOut(db, readSessionToken(request));
        return jsonWithSession(request, "", state);
    });
}
