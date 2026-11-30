import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { closeDb } from "../lib/db.mjs";
import * as health from "../api/health.mjs";
import * as stateHandler from "../api/state.mjs";
import * as signup from "../api/auth/signup.mjs";
import * as login from "../api/auth/login.mjs";
import * as phoneLogin from "../api/auth/phone-login.mjs";
import * as logout from "../api/auth/logout.mjs";
import * as bookings from "../api/bookings.mjs";
import * as account from "../api/account.mjs";
import { Store, items as storeItems, rentalTotal } from "../public/store.mjs";
import { items as catalogItems } from "../lib/catalog.mjs";

const routeMap = new Map([
    ["/api/health", health],
    ["/api/state", stateHandler],
    ["/api/auth/signup", signup],
    ["/api/auth/login", login],
    ["/api/auth/phone-login", phoneLogin],
    ["/api/auth/logout", logout],
    ["/api/bookings", bookings],
    ["/api/account", account],
]);

function createCookieFetcher() {
    let sessionCookie = "";
    return async (url, init = {}) => {
        const parsed = new URL(url, "https://ala.example.com");
        const mod = routeMap.get(parsed.pathname);
        if (!mod) return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
        const method = (init.method || "GET").toUpperCase();
        const handler = mod[method];
        const headers = new Headers(init.headers || {});
        if (sessionCookie) headers.set("cookie", sessionCookie);
        const req = new Request(parsed.toString(), { method, headers, body: init.body });
        const res = await handler(req);
        const setCookie = res.headers.get("set-cookie");
        if (setCookie) {
            if (/Max-Age=0\b/.test(setCookie)) sessionCookie = "";
            else sessionCookie = setCookie.split(";")[0];
        }
        return res;
    };
}

test("Store + API + database persist signup, page refresh, logout, re-login, and rentals", async t => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "ala-db-test-"));
    const dbPath = path.join(tmpDir, "ala.db");
    process.env.ALA_LOCAL_DB = dbPath;

    t.after(async () => {
        await closeDb();
        delete process.env.ALA_LOCAL_DB;
        rmSync(tmpDir, { recursive: true, force: true });
    });

    const fetcher = createCookieFetcher();
    const healthRes = await fetcher("/api/health");
    assert.equal(healthRes.status, 200);
    assert.equal((await healthRes.json()).ok, true);

    // 1. Sign up
    const store1 = new Store(fetcher);
    await store1.init();
    assert.equal(store1.profile, null);

    await store1.signUp({
        name: "Sredharan",
        email: "User@Example.com",
        phone: "+91 98765 43210",
        password: "secret123",
    });
    assert.equal(store1.profile.email, "user@example.com");
    assert.equal(store1.profile.phone, "9876543210");

    // 2. Simulate page refresh (fresh Store instance with same browser cookie)
    const storeAfterRefresh = new Store(fetcher);
    await storeAfterRefresh.init();
    assert.equal(storeAfterRefresh.profile.email, "user@example.com");

    // 3. Sign out and refresh
    await storeAfterRefresh.signOut();
    assert.equal(storeAfterRefresh.profile, null);
    const storeLoggedOutRefresh = new Store(fetcher);
    await storeLoggedOutRefresh.init();
    assert.equal(storeLoggedOutRefresh.profile, null);

    // 4. Wrong password fails, duplicate email blocked
    await assert.rejects(
        () => storeLoggedOutRefresh.signIn("user@example.com", "wrong-password"),
        /Check your email and password/
    );
    await assert.rejects(
        () => storeLoggedOutRefresh.signUp({ name: "Other", email: "user@example.com", phone: "9876543211", password: "secret123" }),
        /already uses this email/
    );

    // 5. Re-login with same email & password
    await storeLoggedOutRefresh.signIn("user@example.com", "secret123");
    assert.equal(storeLoggedOutRefresh.profile.email, "user@example.com");

    // 6. Verify finalized pricing and full booking lifecycle
    const expectedRates = { chair: 50, umbrella: 65, mat: 30, regular: 75, medium: 120, large: 260 };
    assert.deepEqual(Object.fromEntries(storeItems.map(i => [i.id, i.rate])), expectedRates);
    assert.deepEqual(Object.fromEntries(catalogItems.map(i => [i.id, i.rate])), expectedRates);

    const booking = await storeLoggedOutRefresh.reserve({
        beach: "Besant Nagar Beach",
        itemId: "chair",
        quantity: 2,
        hours: 2,
        method: "Cash at station",
    });
    assert.equal(booking.id, "ALA-408");
    assert.equal(rentalTotal(booking), 200); // 50 * 2 * 2
    assert.equal(storeLoggedOutRefresh.available("Besant Nagar Beach", "chair"), 18);

    await storeLoggedOutRefresh.pickup("ALA-408");
    assert.equal(storeLoggedOutRefresh.current.status, "active");
    assert.equal(storeLoggedOutRefresh.current.paid, 200);

    await storeLoggedOutRefresh.extend("ALA-408", 1, "UPI");
    assert.equal(storeLoggedOutRefresh.current.hours, 3);
    assert.equal(storeLoggedOutRefresh.current.paid, 300);

    await storeLoggedOutRefresh.requestReturn("ALA-408");
    await storeLoggedOutRefresh.confirmReturn("ALA-R408");
    assert.equal(storeLoggedOutRefresh.bookings[0].status, "returned");

    await storeLoggedOutRefresh.refund("ALA-408");
    assert.equal(storeLoggedOutRefresh.bookings[0].refundRequested, true);

    await storeLoggedOutRefresh.changeUpi("ala@okaxis", "");
    await storeLoggedOutRefresh.saveReview(5, "Great chairs!");
    await storeLoggedOutRefresh.reportIssue("Other", "Sand on mat");

    // 7. Simulate full database/server restart + sign out + phone re-login
    await storeLoggedOutRefresh.signOut();
    await closeDb();

    const storeAfterRestart = new Store(fetcher);
    await storeAfterRestart.init();
    assert.equal(storeAfterRestart.profile, null);

    await storeAfterRestart.signInByPhone("9876543210", "secret123");
    assert.equal(storeAfterRestart.profile.email, "user@example.com");
    assert.equal(storeAfterRestart.bookings.length, 1);
    assert.equal(storeAfterRestart.bookings[0].id, "ALA-408");
    assert.deepEqual(storeAfterRestart.upis, ["ala@okaxis"]);
    assert.equal(storeAfterRestart.issues.length, 1);
});

test("Vercel runtime without DATABASE_URL fails closed with 503", async t => {
    const prevVercel = process.env.VERCEL;
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.VERCEL = "1";
    delete process.env.DATABASE_URL;
    await closeDb();

    t.after(async () => {
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
        if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
        await closeDb();
    });

    const res = await stateHandler.GET(new Request("https://ala.vercel.app/api/state"));
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.match(body.error, /DATABASE_URL/);
});
