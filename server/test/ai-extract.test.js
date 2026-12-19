const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createTestApp } = require("./helpers/test-app");
const { createExtractor } = require("../src/ai/extract");
const { AiError } = require("../src/ai/provider");

const PASSWORD = "password123";

const JD_TEXT =
    "We are hiring a QA Intern to test web applications. " +
    "Requirements: JavaScript, API testing, bug reporting. " +
    "Location: Ho Chi Minh City. Deadline: 2027-01-15.";

const VALID_OUTPUT = {
    company: "Acme",
    role: "QA Intern",
    location: "Ho Chi Minh City",
    deadline: "2027-01-15",
    skills: ["JavaScript", "API testing", "bug reporting"],
};

function auth(token) {
    return { Authorization: `Bearer ${token}` };
}

async function register(app, email) {
    const res = await request(app).post("/auth/register").send({
        email,
        password: PASSWORD,
        name: "AI Tester",
    });
    assert.equal(res.status, 201);
    return res.body.token;
}

describe("POST /ai/extract", () => {
    it("trả 401 khi thiếu token", async () => {
        const { app, db } = await createTestApp();
        const res = await request(app).post("/ai/extract").send({ text: JD_TEXT });
        assert.equal(res.status, 401);
        await db.close();
    });

    it("trả 400 khi text quá ngắn", async () => {
        const { app, db } = await createTestApp();
        const token = await register(app, "ai.short@example.com");
        const res = await request(app).post("/ai/extract").set(auth(token)).send({ text: "too short" });
        assert.equal(res.status, 400);
        await db.close();
    });

    it("trả 400 khi text quá dài", async () => {
        const { app, db } = await createTestApp();
        const token = await register(app, "ai.long@example.com");
        const res = await request(app).post("/ai/extract").set(auth(token)).send({ text: "x".repeat(8001) });
        assert.equal(res.status, 400);
        await db.close();
    });

    it("trả 200 với output đã validate", async () => {
        const { app, db } = await createTestApp({ ai: { extract: async () => VALID_OUTPUT }, });
        const token = await register(app, "ai.ok@example.com");
        const res = await request(app).post("/ai/extract").set(auth(token)).send({ text: JD_TEXT });
        assert.equal(res.status, 200);
        assert.deepEqual(res.body, VALID_OUTPUT);
        await db.close();
    });

    it("trả 422 khi model trả output sai", async () => {
        const { app, db } = await createTestApp({
            ai: {
                extract: async () => { throw new AiError("AI_OUTPUT_INVALID", "bad output"); },
            },
        });
        const token = await register(app, "ai.bad@example.com");
        const res = await request(app)
            .post("/ai/extract")
            .set(auth(token))
            .send({ text: JD_TEXT });

        assert.equal(res.status, 422);
        await db.close();
    });

    it("trả 504 khi provider timeout", async () => {
        const { app, db } = await createTestApp({
            ai: {
                extract: async () => { throw new AiError("AI_TIMEOUT", "timeout"); },
            },
        });
        const token = await register(app, "ai.timeout@example.com");
        const res = await request(app)
            .post("/ai/extract")
            .set(auth(token))
            .send({ text: JD_TEXT });

        assert.equal(res.status, 504);
        await db.close();
    });

    it("trả 429 khi vượt rate limit", async () => {
        const { app, db } = await createTestApp({
            ai: { extract: async () => VALID_OUTPUT },
            aiLimits: { windowMs: 60_000, limit: 2 },
        });
        const token = await register(app, "ai.limit@example.com");

        for (let i = 0; i < 2; i++) {
            const res = await request(app)
                .post("/ai/extract")
                .set(auth(token))
                .send({ text: JD_TEXT });
            assert.equal(res.status, 200);
        }

        const third = await request(app)
            .post("/ai/extract")
            .set(auth(token))
            .send({ text: JD_TEXT });

        assert.equal(third.status, 429);
        await db.close();
    });
});

describe("createExtractor", () => {
    it("bỏ được code fence ```json", async () => {
        const extractor = createExtractor({
            chat: async () => "```json\n" + JSON.stringify(VALID_OUTPUT) + "\n```",
        });

        const result = await extractor.extract(JD_TEXT);
        assert.deepEqual(result, VALID_OUTPUT);
    });

    it("throw AI_OUTPUT_INVALID khi JSON hỏng", async () => {
        const extractor = createExtractor({
            chat: async () => "not json",
        });

        await assert.rejects(
            () => extractor.extract(JD_TEXT),
            (error) => error.code === "AI_OUTPUT_INVALID",
        );
    });

    it("throw AI_OUTPUT_INVALID khi sai schema", async () => {
        const extractor = createExtractor({
            chat: async () => JSON.stringify({ company: 123 }),
        });

        await assert.rejects(
            () => extractor.extract(JD_TEXT),
            (error) => error.code === "AI_OUTPUT_INVALID",
        );
    });
});