const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createTestApp } = require("./helpers/test-app");
const { createToolRunner, TOOL_DEFINITIONS } = require("../src/ai/tools");
const { createAssistant } = require("../src/ai/assistant");
const { AiError } = require("../src/ai/provider");

const PASSWORD = "password123";

function auth(token) {
    return { Authorization: `Bearer ${token}` };
}

async function register(app, email, name = "Tester") {
    const res = await request(app).post("/auth/register").send({
        email,
        password: PASSWORD,
        name,
    });
    assert.equal(res.status, 201);
    return res.body;
}

async function createApplication(app, token, data) {
    const res = await request(app).post("/applications").set(auth(token)).send(data);
    assert.equal(res.status, 201);
    return res.body;
}

function toolCall(id, name, args) {
    return {
        id,
        type: "function",
        function: {
            name,
            arguments: typeof args === "string" ? args : JSON.stringify(args),
        },
    };
}

function reply(message) {
    return { message, usage: { prompt_tokens: 10, completion_tokens: 5 } };
}

describe("POST /ai/assistant", () => {
    it("trả 401 khi thiếu token", async () => {
        const { app, db } = await createTestApp();
        const res = await request(app).post("/ai/assistant").send({ message: "This week?" });
        assert.equal(res.status, 401);
        await db.close();
    });

    it("trả 400 khi message rỗng, quá ngắn hoặc quá dài", async () => {
        const { app, db } = await createTestApp();
        const { token } = await register(app, "assistant.invalid@example.com");

        for (const message of ["", "x", "x".repeat(1001)]) {
            const res = await request(app)
                .post("/ai/assistant")
                .set(auth(token))
                .send({ message });

            assert.equal(res.status, 400);
        }

        await db.close();
    });

    it("trả 200 với answer và gọi assistant đúng user", async () => {
        let received;
        const expected = {
            answer: "Nộp FPT Software trước 2027-01-31.",
            tools: [{ name: "list_applications", error: false }],
        };

        const { app, db } = await createTestApp({
            assistant: {
                ask: async (input) => {
                    received = input;
                    return expected;
                },
            },
        });

        const user = await register(app, "assistant.ok@example.com");
        const res = await request(app)
            .post("/ai/assistant")
            .set(auth(user.token))
            .send({ message: "Tuần này em nộp gì?" });

        assert.equal(res.status, 200);
        assert.deepEqual(res.body, expected);
        assert.equal(received.userId, Number(user.user.id));
        assert.equal(received.message, "Tuần này em nộp gì?");
        await db.close();
    });

    it("map lỗi AI sang HTTP status", async () => {
        const cases = [
            ["AI_OUTPUT_INVALID", 422],
            ["AI_STEP_LIMIT", 422],
            ["AI_TIMEOUT", 504],
            ["AI_DISABLED", 503],
            ["AI_NOT_CONFIGURED", 503],
            ["AI_PROVIDER_ERROR", 502],
        ];
        const originalError = console.error;
        console.error = () => { };

        try {
            for (const [code, status] of cases) {
                const { app, db } = await createTestApp({
                    assistant: {
                        ask: async () => {
                            throw new AiError(code, "boom");
                        },
                    },
                });

                const { token } = await register(app, `assistant.${code.toLowerCase()}@example.com`,);
                const res = await request(app)
                    .post("/ai/assistant")
                    .set(auth(token))
                    .send({ message: "hello" });

                assert.equal(res.status, status, code);
                await db.close();
            }
        } finally {
            console.error = originalError;
        }
    });

    it("dùng chung rate limit AI theo user", async () => {
        const { app, db } = await createTestApp({
            assistant: { ask: async () => ({ answer: "ok", tools: [] }) },
            aiLimits: { windowMs: 60_000, limit: 2 },
        });

        const { token } = await register(app, "assistant.limit@example.com");

        for (let i = 0; i < 2; i++) {
            const res = await request(app)
                .post("/ai/assistant")
                .set(auth(token))
                .send({ message: "hello" });

            assert.equal(res.status, 200);
        }

        const third = await request(app)
            .post("/ai/assistant")
            .set(auth(token))
            .send({ message: "hello" });

        assert.equal(third.status, 429);
        await db.close();
    });
});

describe("createToolRunner", () => {
    let app;
    let db;
    let query;
    let alice;
    let bob;
    let aliceApp;
    let bobApp;

    before(async () => {
        ({ app, db, query } = await createTestApp());
        alice = await register(app, "tools.alice@example.com", "Alice");
        bob = await register(app, "tools.bob@example.com", "Bob");

        aliceApp = await createApplication(app, alice.token, {
            company: "Alice Co",
            role: "QA Intern",
            deadline: "2027-01-10",
            status: "applied",
            notes: "Alice note",
        });
        await createApplication(app, alice.token, {
            company: "Alice Wishlist",
            role: "Frontend Intern",
            deadline: "2027-02-01",
            status: "wishlist",
        });

        bobApp = await createApplication(app, bob.token, {
            company: "Bob Co",
            role: "Backend Intern",
            deadline: "2027-01-05",
            status: "applied",
            notes: "Bob secret",
        });
    });

    after(async () => {
        await db.close();
    });

    it("chỉ trả application của đúng user (BOLA)", async () => {
        const runner = createToolRunner({ query, userId: Number(alice.user.id) });
        const result = await runner.execute("list_applications", {});

        assert.equal(result.count, 2);
        assert.deepEqual(
            result.items.map((item) => item.company).sort(),
            ["Alice Co", "Alice Wishlist"],
        );
        assert.ok(result.items.every((item) => item.company !== "Bob Co"));
    });

    it("lọc theo status và deadline_before", async () => {
        const runner = createToolRunner({ query, userId: Number(alice.user.id) });

        const applied = await runner.execute("list_applications", { status: "applied" });
        assert.equal(applied.count, 1);
        assert.equal(applied.items[0].company, "Alice Co");

        const due = await runner.execute("list_applications", { deadline_before: "2027-01-31" });
        assert.equal(due.count, 1);
        assert.equal(due.items[0].company, "Alice Co");

        const none = await runner.execute("list_applications", { deadline_before: "2026-12-31" });
        assert.equal(none.count, 0);
        assert.deepEqual(none.items, []);
    });

    it("get_application trả chi tiết của mình, không trả của user khác", async () => {
        const aliceRunner = createToolRunner({ query, userId: Number(alice.user.id) });

        const own = await aliceRunner.execute("get_application", { id: aliceApp.id });
        assert.equal(own.found, true);
        assert.equal(own.application.company, "Alice Co");
        assert.equal(own.application.notes, "Alice note");

        const ownAsString = await aliceRunner.execute("get_application", { id: String(aliceApp.id) });
        assert.equal(ownAsString.found, true);

        const bobRes = await aliceRunner.execute("get_application", { id: bobApp.id });
        assert.deepEqual(bobRes, { found: false });

        const missing = await aliceRunner.execute("get_application", { id: 999999 });
        assert.deepEqual(missing, { found: false });
    });

    it("từ chối args sai và args cố chen user_id", async () => {
        const runner = createToolRunner({ query, userId: Number(alice.user.id) });

        const badStatus = await runner.execute("list_applications", { status: "hacker" });
        assert.equal(badStatus.error, "invalid_arguments");

        const injectUser = await runner.execute("list_applications", { user_id: Number(bob.user.id) });
        assert.equal(injectUser.error, "invalid_arguments");

        const badDate = await runner.execute("list_applications", { deadline_before: "31/01/2027" });
        assert.equal(badDate.error, "invalid_arguments");

        for (const id of [0, -1, "abc", 1.5, true]) {
            const badId = await runner.execute("get_application", { id });
            assert.equal(badId.error, "invalid_arguments", `id=${String(id)}`);
        }

        const unknown = await runner.execute("run_sql", { sql: "SELECT * FROM users" });
        assert.deepEqual(unknown, { error: "unknown_tool" });
    });

    it("giới hạn số row trả về", async () => {
        const runner = createToolRunner({ query, userId: Number(alice.user.id), maxRows: 1 });
        const result = await runner.execute("list_applications", {});

        assert.equal(result.count, 1);
        assert.equal(result.truncated, true);
        assert.equal(result.items[0].company, "Alice Co");
    });

    it("trả tool_failed khi query lỗi", async () => {
        const originalError = console.error;
        console.error = () => { };

        try {
            const runner = createToolRunner({
                query: async () => {
                    throw new Error("db down");
                },
                userId: 1,
            });
            const result = await runner.execute("list_applications", {});
            assert.deepEqual(result, { error: "tool_failed" });
        } finally {
            console.error = originalError;
        }
    });
});

describe("createAssistant", () => {
    let app;
    let db;
    let query;
    let alice;
    let bob;

    before(async () => {
        ({ app, db, query } = await createTestApp());
        alice = await register(app, "assist.alice@example.com", "Alice");
        bob = await register(app, "assist.bob@example.com", "Bob");

        await createApplication(app, alice.token, {
            company: "Alice Co",
            role: "QA Intern",
            deadline: "2027-01-10",
            status: "applied",
        });
        await createApplication(app, bob.token, {
            company: "Bob Secret Co",
            role: "Backend Intern",
            deadline: "2027-01-08",
            status: "applied",
        });
    });

    after(async () => {
        await db.close();
    });

    it("gọi tool list_applications rồi trả lời bằng dữ liệu của đúng user", async () => {
        const calls = [];
        const scripted = [
            reply({
                role: "assistant",
                content: null,
                tool_calls: [toolCall("call_1", "list_applications", {})],
            }),
            reply({
                role: "assistant",
                content: "Bạn cần nộp Alice Co trước 2027-01-10.",
            }),
        ];

        const assistant = createAssistant({
            query,
            today: () => "2026-12-20",
            chat: async (input) => {
                calls.push(input);
                return scripted.shift();
            },
        });

        const result = await assistant.ask({
            userId: Number(alice.user.id),
            message: "Tuần này em nộp gì?",
        });

        assert.equal(result.answer, "Bạn cần nộp Alice Co trước 2027-01-10.");
        assert.deepEqual(result.tools, [{ name: "list_applications", error: false }]);
        assert.equal(calls.length, 2);
        assert.deepEqual(calls[0].tools, TOOL_DEFINITIONS);
        assert.match(calls[0].messages[0].content, /Today's date is 2026-12-20/);

        const toolMessage = calls[1].messages.find((item) => item.role === "tool");
        assert.equal(toolMessage.tool_call_id, "call_1");

        const payload = JSON.parse(toolMessage.content);
        assert.equal(payload.count, 1);
        assert.equal(payload.items[0].company, "Alice Co");
        assert.ok(!toolMessage.content.includes("Bob Secret Co"));
    });

    it("args sai thì trả lỗi thân thiện cho model và vẫn trả lời tiếp", async () => {
        const scripted = [
            reply({
                role: "assistant",
                content: null,
                tool_calls: [toolCall("call_bad", "get_application", "{ not_json }")],
            }),
            reply({
                role: "assistant",
                content: null,
                tool_calls: [toolCall("call_bad2", "list_applications", { status: "unknown" })],
            }),

            reply({ role: "assistant", content: "Mình chưa tìm thấy đơn phù hợp." }),
        ];

        const seen = [];
        const assistant = createAssistant({
            query,
            chat: async (input) => {
                seen.push(input.messages.at(-1));
                return scripted.shift();
            },
        });

        const result = await assistant.ask({
            userId: Number(alice.user.id),
            message: "Đơn của mình?",
        });

        assert.equal(result.answer, "Mình chưa tìm thấy đơn phù hợp.");
        assert.deepEqual(result.tools, [
            { name: "get_application", error: true },
            { name: "list_applications", error: true },
        ]);

        assert.deepEqual(JSON.parse(seen[1].content), { error: "invalid_arguments" });
        assert.equal(JSON.parse(seen[2].content).error, "invalid_arguments");
    });

    it("get_application không lộ đơn của user khác", async () => {
        const bobList = await request(app).get("/applications").set(auth(bob.token));
        const bobId = bobList.body.items[0].id;

        const scripted = [
            reply({
                role: "assistant",
                content: null,
                tool_calls: [toolCall("call_bob", "get_application", { id: bobId })],
            }),
            reply({ role: "assistant", content: "Không tìm thấy đơn đó." }),
        ];

        let toolPayload;
        const assistant = createAssistant({
            query,
            chat: async (input) => {
                const last = input.messages.at(-1);
                if (last.role === "tool") {
                    toolPayload = JSON.parse(last.content);
                }
                return scripted.shift();
            },
        });

        const result = await assistant.ask({
            userId: Number(alice.user.id),
            message: "Xem đơn của Bob",
        });

        assert.equal(result.answer, "Không tìm thấy đơn đó.");
        assert.deepEqual(toolPayload, { found: false });
    });

    it("throw AI_STEP_LIMIT khi model gọi tool quá số bước", async () => {
        const originalWarn = console.warn;
        console.warn = () => { };

        try {
            const assistant = createAssistant({
                query,
                maxSteps: 2,
                chat: async () =>
                    reply({
                        role: "assistant",
                        content: null,
                        tool_calls: [toolCall("loop", "list_applications", {})],
                    }),
            });

            await assert.rejects(
                () => assistant.ask({ userId: Number(alice.user.id), message: "loop" }),
                (error) => error instanceof AiError && error.code === "AI_STEP_LIMIT",
            );
        } finally {
            console.warn = originalWarn;
        }
    });

    it("throw AI_OUTPUT_INVALID khi câu trả lời rỗng", async () => {
        const assistant = createAssistant({
            query,
            chat: async () => reply({ role: "assistant", content: "   " }),
        });

        await assert.rejects(
            () => assistant.ask({ userId: Number(alice.user.id), message: "hello" }),
            (error) => error instanceof AiError && error.code === "AI_OUTPUT_INVALID",
        );
    });
});