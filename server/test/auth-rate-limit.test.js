const { describe, before, after, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createTestApp } = require("./helpers/test-app");

const PASSWORD = "password123";

describe("auth rate limiting", () => {
    let app;
    let db;

    before(async () => {
        ({ app, db } = await createTestApp({
            authLimits: {
                login: { windowMs: 60_000, limit: 3 },
                register: { windowMs: 60_000, limit: 3 },
            },
        }));
    });

    after(async () => {
        await db.close();
    });

    it("login trả về 429 sau khi vượt qua giới hạn", async () => {
        for (let attempt = 1; attempt <= 3; attempt += 1) {
            const res = await request(app).post("/auth/login").send({
                email: "nobody@example.com",
                password: "wrong-password",
            });

            assert.equal(res.status, 401);
        }

        const blocked = await request(app).post("/auth/login").send({
            email: "nobody@example.com",
            password: "wrong-password",
        });

        assert.equal(blocked.status, 429);
        assert.deepEqual(blocked.body, { error: "Too many login attempts. Try again later." });
        assert.ok(blocked.headers["retry-after"]);
    });

    it("register trả 429 sau khi vượt giới hạn", async () => {
        for (let attempt = 1; attempt <= 3; attempt += 1) {
            const res = await request(app).post("/auth/register").send({
                email: `user${attempt}@example.com`,
                password: PASSWORD,
                name: "Rate Limit",
            });

            assert.equal(res.status, 201);
        }

        const blocked = await request(app).post("/auth/register").send({
            email: "user4@example.com",
            password: PASSWORD,
            name: "Rate Limit",
        });

        assert.equal(blocked.status, 429);
        assert.deepEqual(blocked.body, { error: "Too many registration attempts. Try again later." });
        assert.ok(blocked.headers["retry-after"]);
    });

    it("login thành công không bị tính vào giới hạn", async () => {
        const { app: localApp, db: localDb } = await createTestApp({
            authLimits: {
                login: { windowMs: 60_000, limit: 3 },
                register: { limit: 1000 },
            },
        });

        try {
            const res = await request(localApp).post("/auth/register").send({
                email: "rate@example.com",
                password: PASSWORD,
                name: "Rate",
            });

            assert.equal(res.status, 201);

            for (let attempt = 1; attempt <= 3; attempt += 1) {
                const log = await request(localApp).post("/auth/login").send({
                    email: "rate@example.com",
                    password: PASSWORD,
                });

                assert.equal(log.status, 200);
            }

            const fourth = await request(localApp).post("/auth/login").send({
                email: "rate@example.com",
                password: PASSWORD,
            });
            assert.equal(fourth.status, 200);
        } finally {
            await localDb.close();
        }
    });
});

