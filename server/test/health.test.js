const { test } = require("node:test");
const asserts = require("node:assert/strict");
const request = require("supertest");

process.env.JWT_SECRET = "test-secret";

const { createApp } = require("../src/app");

const app = createApp({
    query: async () => ({ rows: [] }),
});

test("GET /health returns 200", async () => {
    const res = await request(app).get("/health");

    asserts.equal(res.status, 200);
    asserts.equal(res.body.status, "ok");
    asserts.equal(typeof res.body.version, "string");
});