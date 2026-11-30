const fs = require("node:fs");
const { request } = require("node:http");
const path = require("node:path");

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";
process.env.API_VERSION = "test";

const SCHEMA = fs.readFileSync(
    path.join(__dirname, "..", "..", "db", "schema.sql"), "utf-8",
);

async function createTestApp() {
    const { PGlite } = await import("@electric-sql/pglite");
    const db = new PGlite();
    await db.exec(SCHEMA);

    const query = (text, params) => db.query(text, params);
    const { createApp } = require("../../src/app");

    return { app: createApp({ query }), db };
}

module.exports = { createTestApp };