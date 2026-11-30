const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { createTestApp } = require("./helpers/test-app");

const PASSWORD = "password123";

function auth(token) {
    return { Authorization: `Bearer ${token}` };
}

async function register(app, email, name = "Test") {
    const res = await request(app).post("/auth/register").send({
        email,
        password: PASSWORD,
        name,
    });

    assert.equal(res.status, 201);
    return res.body;
}

// function noneToken(userId) {
//     const header = Buffer.from(
//         JSON.stringify({ alg: "none", typ: "JWT" }),
//     ).toString("base64url");

//     const payload = Buffer.from(
//         JSON.stringify({ sub: "1" }),
//     ).toString("base64url");

//     return `${header}.${payload}`;
// }

describe("auth", () => {
    let app;
    let db;

    before(async () => {
        ({ app, db } = await createTestApp());
    });

    after(async () => {
        await db.close();
    });

    it("register hợp lệ trả 201, token và không trả password_hash", async () => {
        const res = await request(app).post("/auth/register").send({
            email: "alice@gmail.com",
            password: PASSWORD,
            name: "Alice",
        });

        assert.equal(res.status, 201);
        assert.equal(typeof res.body.token, "string");
        assert.equal(res.body.user.email, "alice@gmail.com");
        assert.equal(res.body.user.name, "Alice");
        assert.equal(res.body.user.password_hash, undefined);
    });

    it("register trùng email (khác hoa/thường) trả 409", async () => {
        await register(app, "dup@example.com", "First");

        const res = await request(app).post("/auth/register").send({
            email: "DUP@example.com",
            password: PASSWORD,
            name: "Second",
        });

        assert.equal(res.status, 409);
        assert.deepEqual(res.body, { error: "Email already registered" });
    });

    it("register email sai trả 400", async () => {
        const res = await request(app).post("/auth/register").send({
            email: "not-an-email",
            password: PASSWORD,
            name: "Bad Email",
        });

        assert.equal(res.status, 400);
        assert.equal(res.body.error, "Invalid input");
        assert.ok(res.body.details.some((item) => item.path.includes("email")));
    });

    it("register mật khẩu sai phải dưới 8 ký tự trả 400", async () => {
        const res = await request(app).post("/auth/register").send({
            email: "short@example.com",
            password: "1234567",
            name: "Short",
        });

        assert.equal(res.status, 400);
        assert.equal(res.body.error, "Invalid input");
        assert.ok(res.body.details.some((item) => item.path.includes("password")));
    });

    it("login đúng trả 200 và token", async () => {
        await register(app, "login@example.com", "Login User");

        const res = await request(app).post("/auth/login").send({
            email: "login@example.com",
            password: PASSWORD,
        });

        assert.equal(res.status, 200);
        assert.equal(typeof res.body.token, "string");
        assert.ok(res.body.token.length > 0);
        assert.equal(res.body.user.email, "login@example.com");
        assert.equal(res.body.user.name, "Login User");
        assert.equal(res.body.user.password_hash, undefined);
    });

    it("login mật khẩu sai trả 401", async () => {
        await register(app, "wrongpass@example.com", "Wrong Pass");

        const res = await request(app).post("/auth/login").send({
            email: "wrongpass@example.com",
            password: "wrong-password",
        });

        assert.equal(res.status, 401);
        assert.deepEqual(res.body, { error: "Invalid credentials" });
    });

    it("login email không tồn tại sai trả 401", async () => {
        const res = await request(app).post("/auth/login").send({
            email: "nobody@example.com",
            password: PASSWORD,
        });

        assert.equal(res.status, 401);
        assert.deepEqual(res.body, { error: "Invalid credentials" });
    });

    it("/auth/me không token trả 401", async () => {
        const res = await request(app).get("/auth/me");

        assert.equal(res.status, 401);
        assert.deepEqual(res.body, { error: "Unauthorized" });
    });

    it("/auth/me token hợp lê trả 200 và đúng user", async () => {
        const { token, user } = await register(app, "me@example.com", "Me User");

        const res = await request(app).get("/auth/me").set(auth(token));

        assert.equal(res.status, 200);
        assert.deepEqual(res.body, {
            user: {
                id: user.id,
                email: "me@example.com",
                name: "Me User",
            },
        });
    });

    it("token bị sửa trả 401", async () => {
        const { token } = await register(app, "tampered@example.com", "Tampered");

        const [header, payload, signature] = token.split(".");
        const tampered = `${header}.${payload}.${signature[0] === "a" ? "b" : "a"
            }${signature.slice(1)}`;

        const res = await request(app).get("/auth/me").set(auth(tampered));

        assert.equal(res.status, 401);
        assert.deepEqual(res.body, { error: "Unauthorized" });
    });

    it("token bị alg none trả 401", async () => {
        const { user } = await register(app, "none@example.com", "None");

        const header = Buffer.from(
            JSON.stringify({ alg: "none", typ: "JWT" }),
        ).toString("base64url");
        const payload = Buffer.from(
            JSON.stringify({ sub: String(user.id) }),
        ).toString("base64url");
        const unsigned = `${header}.${payload}.`;

        const res = await request(app).get("/auth/me").set(auth(unsigned));

        assert.equal(res.status, 401);
        assert.deepEqual(res.body, { error: "Unauthorized" });
    });

    it("token bị hết hạn trả 401", async () => {
        const { user } = await register(app, "expired@example.com", "Expired");

        const expired = jwt.sign({}, "test-secret", {
            subject: String(user.id),
            expiresIn: -10,
            algorithm: "HS256",
        });

        const res = await request(app).get("/auth/me").set(auth(expired));

        assert.equal(res.status, 401);
        assert.deepEqual(res.body, { error: "Unauthorized" });
    });

    it("token ký secret khác trả 401", async () => {
        const { user } = await register(app, "wrong-secret@example.com", "Wrong");

        const forged = jwt.sign({}, "wrong-secret", {
            subject: String(user.id),
            expiresIn: "1h",
            algorithm: "HS256",
        });

        const res = await request(app).get("/auth/me").set(auth(forged));

        assert.equal(res.status, 401);
        assert.deepEqual(res.body, { error: "Unauthorized" });
    });
})
