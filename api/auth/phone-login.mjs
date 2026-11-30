import { jsonWithSession, readJsonBody, withHandler } from "../../lib/http.mjs";
import { signInByPhone } from "../../lib/service.mjs";

export async function POST(request) {
    return withHandler(request, "auth.phone_login", async db => {
        const body = await readJsonBody(request);
        const { token, state } = await signInByPhone(db, body);
        return jsonWithSession(request, token, state);
    });
}
