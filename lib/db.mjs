import { mkdirSync } from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

export class DbConfigError extends Error {
    constructor(message) {
        super(message);
        this.name = "DbConfigError";
        this.status = 503;
    }
}

const schemaStatements = [
    `CREATE TABLE IF NOT EXISTS users (
        email TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phone TEXT NOT NULL UNIQUE,
        salt TEXT NOT NULL,
        hash TEXT NOT NULL,
        created_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        expires_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_email)`,
    `CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        beach TEXT NOT NULL,
        item_id TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        hours INTEGER NOT NULL,
        method TEXT NOT NULL,
        status TEXT NOT NULL,
        paid INTEGER NOT NULL,
        start_ts BIGINT,
        end_ts BIGINT,
        created_at BIGINT NOT NULL,
        refund_requested INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_email)`,
    `CREATE INDEX IF NOT EXISTS idx_bookings_beach_status ON bookings (beach, status)`,
    `CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        booking_id TEXT NOT NULL,
        user_email TEXT NOT NULL,
        title TEXT NOT NULL,
        amount INTEGER NOT NULL,
        status TEXT NOT NULL,
        method TEXT NOT NULL,
        beach TEXT NOT NULL,
        created_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions (user_email)`,
    `CREATE TABLE IF NOT EXISTS upis (
        user_email TEXT NOT NULL,
        upi TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (user_email, upi)
    )`,
    `CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        rating INTEGER NOT NULL,
        message TEXT NOT NULL,
        created_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS issues (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        kind TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sequences (
        name TEXT PRIMARY KEY,
        val INTEGER NOT NULL
    )`,
];

function createPostgresExecutor(connectionString) {
    const sql = neon(connectionString);
    return {
        kind: "postgres",
        async query(text, params = []) {
            return await sql.query(text, params);
        },
    };
}

export async function createSqliteExecutor(filePath) {
    const { DatabaseSync } = await import("node:sqlite");
    if (filePath !== ":memory:") {
        mkdirSync(path.dirname(filePath), { recursive: true });
    }
    const db = new DatabaseSync(filePath);
    db.exec("PRAGMA journal_mode = WAL;");
    return {
        kind: "sqlite",
        async query(text, params = []) {
            const sqliteSql = text.replace(/\$(\d+)/g, "?$1");
            const stmt = db.prepare(sqliteSql);
            if (/^\s*(SELECT|WITH)\b/i.test(sqliteSql) || /\bRETURNING\b/i.test(sqliteSql)) {
                return stmt.all(...params);
            }
            stmt.run(...params);
            return [];
        },
        close() {
            db.close();
        },
    };
}

let cached = null;

export async function getDb() {
    if (!cached) {
        cached = (async () => {
            const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
            let executor;
            if (connectionString) {
                executor = createPostgresExecutor(connectionString);
            } else if (!process.env.VERCEL) {
                const localPath = process.env.ALA_LOCAL_DB || path.join(process.cwd(), ".data", "ala-local.db");
                executor = await createSqliteExecutor(localPath);
            } else {
                throw new DbConfigError(
                    "Database is not configured. Connect Neon Postgres (DATABASE_URL) in your Vercel project settings and redeploy."
                );
            }
            for (const statement of schemaStatements) {
                await executor.query(statement);
            }
            return executor;
        })().catch(error => {
            cached = null;
            throw error;
        });
    }
    return cached;
}

export async function ensureSchema(executor) {
    for (const statement of schemaStatements) {
        await executor.query(statement);
    }
}

export async function closeDb() {
    if (!cached) return;
    const executor = await cached.catch(() => null);
    cached = null;
    if (executor?.close) executor.close();
}
