import { readJsonBody, readSessionToken, withHandler } from "../lib/http.mjs";
import { handleBookingAction } from "../lib/service.mjs";

export async function POST(request) {
    return withHandler(request, "bookings.action", async db => {
        const body = await readJsonBody(request);
        const result = await handleBookingAction(db, readSessionToken(request), body);
        return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    });
}
