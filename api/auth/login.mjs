import { jsonWithSession, readJsonBody, withHandler } from "../../lib/http.mjs";
import { signIn } from "../../lib/service.mjs";

export async function POST(request) {
    return withHandler(request, "auth.login", async db => {
        const body = await readJsonBody(request);
        const { token, state } = await signIn(db, body);
        return jsonWithSession(request, token, state);
    });
}
