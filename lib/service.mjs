import crypto from "node:crypto";
import { promisify } from "node:util";
import {
    beaches, findItem, isOpen, normalizeCode, normalizeEmail, normalizePhone,
    paymentMethods, rentalTotal, returnCode,
} from "./catalog.mjs";

const scrypt = promisify(crypto.scrypt);
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const INITIAL_INVENTORY = [20, 10, 20];

export class AppError extends Error {
    constructor(status, message) {
        super(message);
        this.name = "AppError";
        this.status = status;
    }
}

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
    const derived = await scrypt(password, salt, 32);
    return { salt, hash: Buffer.from(derived).toString("hex") };
}

async function verifyPassword(password, salt, expectedHash) {
    const derived = await scrypt(password, salt, 32);
    const actual = Buffer.from(derived);
    const expected = Buffer.from(expectedHash, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function mapBooking(row) {
    return {
        id: row.id,
        beach: row.beach,
        itemId: row.item_id,
        quantity: Number(row.quantity),
        hours: Number(row.hours),
        method: row.method,
        status: row.status,
        paid: Number(row.paid),
        start: row.start_ts == null ? null : Number(row.start_ts),
        end: row.end_ts == null ? null : Number(row.end_ts),
        created: Number(row.created_at),
        refundRequested: Boolean(Number(row.refund_requested)),
    };
}

function mapTransaction(row) {
    return {
        bookingId: row.booking_id,
        title: row.title,
        amount: Number(row.amount),
        status: row.status,
        method: row.method,
        beach: row.beach,
        date: Number(row.created_at),
    };
}

function mapIssue(row) {
    return {
        kind: row.kind,
        message: row.message,
        date: Number(row.created_at),
    };
}

async function computeInventory(db) {
    const inventory = Object.fromEntries(beaches.map(beach => [beach, [...INITIAL_INVENTORY]]));
    const openRows = await db.query(
        `SELECT beach, item_id, quantity FROM bookings WHERE status IN ('reserved', 'active', 'returnRequested')`
    );
    for (const row of openRows) {
        const counts = inventory[row.beach];
        const item = findItem(row.item_id);
        if (!counts || !item) continue;
        const qty = Number(row.quantity);
        item.stock.forEach((used, index) => {
            counts[index] = Math.max(0, counts[index] - used * qty);
        });
    }
    return inventory;
}

async function createSession(db, email) {
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = Date.now() + SESSION_TTL_MS;
    await db.query(
        `INSERT INTO sessions (token_hash, user_email, expires_at) VALUES ($1, $2, $3)`,
        [hashToken(token), email, expiresAt]
    );
    return { token, expiresAt };
}

export async function resolveUser(db, token) {
    if (!token) return null;
    const tokenHash = hashToken(token);
    const rows = await db.query(
        `SELECT u.email, u.name, u.phone, s.expires_at
         FROM sessions s
         JOIN users u ON u.email = s.user_email
         WHERE s.token_hash = $1`,
        [tokenHash]
    );
    const row = rows[0];
    if (!row) return null;
    if (Number(row.expires_at) <= Date.now()) {
        await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
        return null;
    }
    return { name: row.name, email: row.email, phone: row.phone };
}

export async function getStateForUser(db, user) {
    const inventory = await computeInventory(db);
    if (!user) {
        return { profile: null, bookings: [], transactions: [], upis: [], issues: [], inventory };
    }
    const [bookingRows, transactionRows, upiRows, issueRows] = await Promise.all([
        db.query(`SELECT * FROM bookings WHERE user_email = $1 ORDER BY created_at DESC`, [user.email]),
        db.query(`SELECT * FROM transactions WHERE user_email = $1 ORDER BY created_at DESC`, [user.email]),
        db.query(`SELECT upi FROM upis WHERE user_email = $1 ORDER BY created_at ASC`, [user.email]),
        db.query(`SELECT kind, message, created_at FROM issues WHERE user_email = $1 ORDER BY created_at DESC`, [user.email]),
    ]);
    return {
        profile: user,
        bookings: bookingRows.map(mapBooking),
        transactions: transactionRows.map(mapTransaction),
        upis: upiRows.map(row => row.upi),
        issues: issueRows.map(mapIssue),
        inventory,
    };
}

export async function getClientState(db, token) {
    const user = await resolveUser(db, token);
    return getStateForUser(db, user);
}

export async function signUp(db, { name, email, phone, password }) {
    const cleanName = String(name ?? "").trim();
    const account = normalizeEmail(email);
    const mobile = normalizePhone(phone);
    const secret = String(password ?? "");
    if (!cleanName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account) || !/^\d{10}$/.test(mobile) || secret.length < 6) {
        throw new AppError(400, "Enter a name, valid email, 10-digit mobile number, and a password with at least six characters.");
    }
    const existingEmail = await db.query(`SELECT email FROM users WHERE email = $1`, [account]);
    if (existingEmail.length) throw new AppError(409, "An account already uses this email.");
    const existingPhone = await db.query(`SELECT email FROM users WHERE phone = $1`, [mobile]);
    if (existingPhone.length) throw new AppError(409, "An account already uses this mobile number.");

    const { salt, hash } = await hashPassword(secret);
    try {
        await db.query(
            `INSERT INTO users (email, name, phone, salt, hash, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
            [account, cleanName, mobile, salt, hash, Date.now()]
        );
    } catch (error) {
        if (/unique|constraint/i.test(String(error?.message))) {
            throw new AppError(409, "An account already uses this email or mobile number.");
        }
        throw error;
    }

    const session = await createSession(db, account);
    const user = { name: cleanName, email: account, phone: mobile };
    return { token: session.token, state: await getStateForUser(db, user) };
}

export async function signIn(db, { email, password }) {
    const account = normalizeEmail(email);
    const secret = String(password ?? "");
    const rows = await db.query(`SELECT email, name, phone, salt, hash FROM users WHERE email = $1`, [account]);
    const person = rows[0];
    if (!person || !(await verifyPassword(secret, person.salt, person.hash))) {
        throw new AppError(401, "Check your email and password, or create an account first.");
    }
    const session = await createSession(db, person.email);
    const user = { name: person.name, email: person.email, phone: person.phone };
    return { token: session.token, state: await getStateForUser(db, user) };
}

export async function signInByPhone(db, { phone, password }) {
    const mobile = normalizePhone(phone);
    const secret = String(password ?? "");
    const rows = await db.query(`SELECT email, name, phone, salt, hash FROM users WHERE phone = $1`, [mobile]);
    const person = rows[0];
    if (!person || !(await verifyPassword(secret, person.salt, person.hash))) {
        throw new AppError(401, "Check your mobile number and password, or create an account first.");
    }
    const session = await createSession(db, person.email);
    const user = { name: person.name, email: person.email, phone: person.phone };
    return { token: session.token, state: await getStateForUser(db, user) };
}

export async function signOut(db, token) {
    if (token) {
        await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(token)]);
    }
    return getStateForUser(db, null);
}

async function requireUser(db, token) {
    const user = await resolveUser(db, token);
    if (!user) throw new AppError(401, "Log in to use the rental service.");
    return user;
}

async function nextBookingId(db) {
    const rows = await db.query(
        `INSERT INTO sequences (name, val) VALUES ('next_booking', 409)
         ON CONFLICT (name) DO UPDATE SET val = sequences.val + 1
         RETURNING val`
    );
    return "ALA-" + (Number(rows[0].val) - 1);
}

async function recordTransaction(db, userEmail, bookingId, title, amount, status, method, beach, createdAt = Date.now()) {
    await db.query(
        `INSERT INTO transactions (id, booking_id, user_email, title, amount, status, method, beach, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [crypto.randomUUID(), bookingId, userEmail, title, amount, status, method, beach, createdAt]
    );
}

async function settleCash(db, userEmail, booking) {
    const dueRows = await db.query(
        `SELECT id, amount FROM transactions WHERE user_email = $1 AND booking_id = $2 AND status LIKE 'Due at %'`,
        [userEmail, booking.id]
    );
    let extraPaid = 0;
    for (const row of dueRows) {
        extraPaid += Number(row.amount);
        await db.query(`UPDATE transactions SET status = 'Paid' WHERE id = $1`, [row.id]);
    }
    if (extraPaid > 0) {
        booking.paid += extraPaid;
        await db.query(`UPDATE bookings SET paid = $1 WHERE id = $2`, [booking.paid, booking.id]);
    }
}

async function findUserBooking(db, userEmail, codeOrId) {
    const code = normalizeCode(codeOrId);
    const rows = await db.query(`SELECT * FROM bookings WHERE user_email = $1`, [userEmail]);
    const match = rows.map(mapBooking).find(booking => booking.id === code || returnCode(booking) === code);
    if (!match) throw new AppError(404, "Booking not found in this profile.");
    return { booking: match, code };
}

export async function handleBookingAction(db, token, payload) {
    const user = await requireUser(db, token);
    const action = payload?.action;

    if (action === "reserve") {
        const { beach, itemId, quantity, hours, method } = payload;
        const item = findItem(itemId);
        if (!item || !beaches.includes(beach) || !paymentMethods.includes(method)
            || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(hours) || hours < 1 || hours > 8) {
            throw new AppError(400, "Choose equipment, a quantity, and a rental duration.");
        }
        const existingOpen = await db.query(
            `SELECT id FROM bookings WHERE user_email = $1 AND status IN ('reserved', 'active', 'returnRequested') LIMIT 1`,
            [user.email]
        );
        if (existingOpen.length) {
            throw new AppError(409, "You already have a current booking. Open My rentals to manage it.");
        }
        const inventory = await computeInventory(db);
        const counts = inventory[beach];
        const available = Math.max(0, Math.min(...item.stock.flatMap((required, index) =>
            required ? [Math.floor(counts[index] / required)] : [])));
        if (quantity > available) throw new AppError(409, "That quantity is no longer available.");

        const id = await nextBookingId(db);
        const now = Date.now();
        const booking = {
            id, beach, itemId, quantity, hours, method,
            status: "reserved", paid: 0, start: null, end: null, created: now, refundRequested: false,
        };
        const total = rentalTotal(booking);
        if (method !== "Cash at station") booking.paid = total;

        await db.query(
            `INSERT INTO bookings (id, user_email, beach, item_id, quantity, hours, method, status, paid, start_ts, end_ts, created_at, refund_requested)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL, $10, 0)`,
            [id, user.email, beach, itemId, quantity, hours, method, "reserved", booking.paid, now]
        );
        await recordTransaction(
            db, user.email, id, "Booking payment", total,
            method === "Cash at station" ? "Due at pickup" : "Paid", method, beach, now
        );
        return { booking, state: await getStateForUser(db, user) };
    }

    if (action === "pickup") {
        const { booking } = await findUserBooking(db, user.email, payload.code);
        if (booking.status !== "reserved") throw new AppError(409, "This booking is no longer awaiting pickup.");
        const start = Date.now();
        const end = start + booking.hours * 3600000;
        await db.query(`UPDATE bookings SET status = 'active', start_ts = $1, end_ts = $2 WHERE id = $3`, [start, end, booking.id]);
        await settleCash(db, user.email, booking);
        return { state: await getStateForUser(db, user) };
    }

    if (action === "requestReturn") {
        const { booking } = await findUserBooking(db, user.email, payload.id);
        if (booking.status !== "active") throw new AppError(409, "Only an active booking can be returned.");
        await db.query(`UPDATE bookings SET status = 'returnRequested' WHERE id = $1`, [booking.id]);
        return { state: await getStateForUser(db, user) };
    }

    if (action === "confirmReturn") {
        const { booking, code } = await findUserBooking(db, user.email, payload.code);
        if (code !== returnCode(booking)) throw new AppError(400, "Verify the separate return code first.");
        if (booking.status !== "returnRequested") throw new AppError(409, "The visitor must request a return first.");
        await db.query(`UPDATE bookings SET status = 'returned' WHERE id = $1`, [booking.id]);
        await settleCash(db, user.email, booking);
        return { state: await getStateForUser(db, user) };
    }

    if (action === "extend") {
        const { booking } = await findUserBooking(db, user.email, payload.id);
        const hours = Number(payload.hours);
        const method = payload.method;
        if (booking.status !== "active" || booking.end <= Date.now()) {
            throw new AppError(409, "This rental cannot be extended.");
        }
        if (!paymentMethods.includes(method) || !Number.isInteger(hours) || hours < 1 || booking.hours + hours > 8) {
            throw new AppError(400, "Choose extra time within the eight-hour limit.");
        }
        const amount = findItem(booking.itemId).rate * booking.quantity * hours;
        const newHours = booking.hours + hours;
        const newEnd = booking.end + hours * 3600000;
        const newPaid = booking.paid + (method !== "Cash at station" ? amount : 0);
        await db.query(
            `UPDATE bookings SET hours = $1, end_ts = $2, paid = $3 WHERE id = $4`,
            [newHours, newEnd, newPaid, booking.id]
        );
        await recordTransaction(
            db, user.email, booking.id, "Rental extension", amount,
            method === "Cash at station" ? "Due at return" : "Paid", method, booking.beach
        );
        return { state: await getStateForUser(db, user) };
    }

    if (action === "refund") {
        const { booking } = await findUserBooking(db, user.email, payload.id);
        if (booking.status === "reserved") {
            await db.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [booking.id]);
            await db.query(
                `UPDATE transactions SET status = 'Cancelled' WHERE user_email = $1 AND booking_id = $2 AND status = 'Due at pickup'`,
                [user.email, booking.id]
            );
            if (booking.paid) {
                await recordTransaction(db, user.email, booking.id, "Booking refund", -booking.paid, "Refunded", booking.method, booking.beach);
            }
        } else if (booking.status === "returned" && booking.paid > 0 && !booking.refundRequested) {
            await db.query(`UPDATE bookings SET refund_requested = 1 WHERE id = $1`, [booking.id]);
            await recordTransaction(db, user.email, booking.id, "Refund request", booking.paid, "Refund requested", booking.method, booking.beach);
        } else {
            throw new AppError(409, "This booking is no longer eligible for a refund.");
        }
        return { state: await getStateForUser(db, user) };
    }

    throw new AppError(400, "Unsupported booking action.");
}

export async function handleAccountAction(db, token, payload) {
    const user = await requireUser(db, token);
    const action = payload?.action;

    if (action === "changeUpi") {
        const upi = String(payload.value ?? "").trim();
        const previous = payload.previous ? String(payload.previous) : "";
        if (!/^[A-Za-z0-9._-]{2,99}@[A-Za-z0-9.-]{2,40}$/.test(upi)) {
            throw new AppError(400, "Enter a UPI ID like name@bank.");
        }
        const existing = await db.query(`SELECT upi FROM upis WHERE user_email = $1`, [user.email]);
        if (existing.some(entry => entry.upi !== previous && entry.upi.toLowerCase() === upi.toLowerCase())) {
            throw new AppError(409, "That UPI ID is already saved.");
        }
        if (previous) {
            await db.query(`UPDATE upis SET upi = $1 WHERE user_email = $2 AND upi = $3`, [upi, user.email, previous]);
        } else {
            await db.query(`INSERT INTO upis (user_email, upi, created_at) VALUES ($1, $2, $3)`, [user.email, upi, Date.now()]);
        }
        return { state: await getStateForUser(db, user) };
    }

    if (action === "removeUpi") {
        await db.query(`DELETE FROM upis WHERE user_email = $1 AND upi = $2`, [user.email, String(payload.upi ?? "")]);
        return { state: await getStateForUser(db, user) };
    }

    if (action === "saveReview") {
        const rating = Number(payload.rating);
        const message = String(payload.message ?? "").trim();
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            throw new AppError(400, "Choose a star rating.");
        }
        await db.query(
            `INSERT INTO reviews (id, user_email, rating, message, created_at) VALUES ($1, $2, $3, $4, $5)`,
            [crypto.randomUUID(), user.email, rating, message, Date.now()]
        );
        return { state: await getStateForUser(db, user) };
    }

    if (action === "reportIssue") {
        const kind = String(payload.kind ?? "Other").trim();
        const message = String(payload.message ?? "").trim();
        if (!message) throw new AppError(400, "Describe the issue so the station team has the details.");
        await db.query(
            `INSERT INTO issues (id, user_email, kind, message, created_at) VALUES ($1, $2, $3, $4, $5)`,
            [crypto.randomUUID(), user.email, kind, message, Date.now()]
        );
        return { state: await getStateForUser(db, user) };
    }

    throw new AppError(400, "Unsupported account action.");
}

export { isOpen };
