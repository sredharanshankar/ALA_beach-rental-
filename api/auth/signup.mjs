import { jsonWithSession, readJsonBody, withHandler } from "../../lib/http.mjs";
import { signUp } from "../../lib/service.mjs";

export async function POST(request) {
    return withHandler(request, "auth.signup", async db => {
        const body = await readJsonBody(request);
        const { token, state } = await signUp(db, body);
        return jsonWithSession(request, token, state, 201);
    });
}
