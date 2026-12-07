const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createTestApp } = require("./helpers/test-app");

const PASSWORD = "password123";

function auth(token) {
    return { Authorization: `Bearer ${token}` };
}

async function register(app, email, name) {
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

describe("applications", () => {
    let app;
    let db;
    let alice;
    let bob;

    before(async () => {
        ({ app, db } = await createTestApp());
        alice = await register(app, "alice.app@example.com", "Alice");
        bob = await register(app, "bob.app@example.com", "Bob");
    });

    after(async () => {
        await db.close();
    });

    it("Mọi route /applications đều cần token", async () => {
        const responses = await Promise.all([
            request(app).get("/applications"),
            request(app).post("/applications").send({ company: "A", role: "B" }),
            request(app).get("/applications/1"),
            request(app).patch("/applications/1").send({ status: "applied" }),
            request(app).delete("/applications/1"),
        ]);

        for (const res of responses) {
            assert.equal(res.status, 401);
            assert.deepEqual(res.body, { error: "Unauthorized" });
        }
    });

    it("Tạo đơn tối thiếu dùng default", async () => {
        const body = await createApplication(app, alice.token, {
            company: "Minimal Co",
            role: "Intern",
        });

        assert.equal(body.company, "Minimal Co");
        assert.equal(body.role, "Intern");
        assert.equal(body.status, "wishlist");
        assert.equal(body.remote, false);
        assert.equal(body.jdUrl, "");
        assert.equal(body.location, "");
        assert.equal(body.deadline, "");
        assert.equal(body.notes, "");
    });

    it("Tạo đơn đầy đủ fiel trả 201", async () => {
        const body = await createApplication(app, alice.token, {
            company: "Full Co",
            role: "Backend Intern",
            jdUrl: "https://example.com/jd",
            location: "Ho Chi Minh City",
            remote: true,
            deadline: "2026-12-31",
            status: "applied",
            notes: "Referral",
        });

        assert.equal(body.company, "Full Co");
        assert.equal(body.role, "Backend Intern");
        assert.equal(body.jdUrl, "https://example.com/jd");
        assert.equal(body.remote, true);
        assert.equal(body.deadline, "2026-12-31");
        assert.equal(body.status, "applied");
        assert.equal(body.notes, "Referral");
    });

    it("Tạo đơn thiếu company trả 400", async () => {
        const res = await request(app).post("/applications").set(auth(alice.token))
            .send({ role: "Frontend Intern" });

        assert.equal(res.status, 400);
        assert.equal(res.body.error, "Invalid input");
        assert.ok(res.body.details.some((item) => item.path.includes("company")),);

    });

    it("Tạo đơn thiếu role trả 400", async () => {
        const res = await request(app).post("/applications").set(auth(alice.token))
            .send({ company: "Fullstack Co" });

        assert.equal(res.status, 400);
        assert.equal(res.body.error, "Invalid input");
        assert.ok(res.body.details.some((item) => item.path.includes("role")),);
    });

    it("User A chỉ thấy đơn của A; B chỉ thấy đơn của B", async () => {
        await createApplication(app, alice.token, {
            company: "Alice Only Co",
            role: "Intern",
        });

        await createApplication(app, bob.token, {
            company: "Bob Only Co",
            role: "Intern",
        });

        const aliceList = await request(app).get("/applications").set(auth(alice.token));
        const bobList = await request(app).get("/applications").set(auth(bob.token));

        assert.equal(aliceList.status, 200);
        assert.equal(bobList.status, 200);

        assert.ok(aliceList.body.items.some((item) => item.company === "Alice Only Co"),);
        assert.ok(!aliceList.body.items.some((item) => item.company === "Bob Only Co"),);

        assert.ok(bobList.body.items.some((item) => item.company === "Bob Only Co"),);
        assert.ok(!bobList.body.items.some((item) => item.company === "Alice Only Co"),);
    });

    it("B đọc đơn A trả 404", async () => {
        const created = await createApplication(app, alice.token, {
            company: "Read Private Co",
            role: "Intern",
        });

        const res = await request(app).get(`/applications/${created.id}`).set(auth(bob.token));

        assert.equal(res.status, 404);
        assert.deepEqual(res.body, { error: "Application not found" });
    });

    it("B sửa đơn A trả 404", async () => {
        const created = await createApplication(app, alice.token, {
            company: "Update Private Co",
            role: "Intern",
        });

        const res = await request(app).patch(`/applications/${created.id}`).set(auth(bob.token)).send({ status: "offer" });

        assert.equal(res.status, 404);
        assert.deepEqual(res.body, { error: "Application not found" });

        const stillThere = await request(app).get(`/applications/${created.id}`).set(auth(alice.token));

        assert.equal(stillThere.status, 200);
        assert.equal(stillThere.body.status, "wishlist");
    });

    it("B xoá đơn A trả 404", async () => {
        const created = await createApplication(app, alice.token, {
            company: "Delete Private Co",
            role: "Intern",
        });

        const res = await request(app).delete(`/applications/${created.id}`).set(auth(bob.token));

        assert.equal(res.status, 404);
        assert.deepEqual(res.body, { error: "Application not found" });

        const stillThere = await request(app).get(`/applications/${created.id}`).set(auth(alice.token));

        assert.equal(stillThere.status, 200);
    });

    it("A sửa đơn của A trả 200 và field đổi đúng", async () => {
        const created = await createApplication(app, alice.token, {
            company: "Update Co",
            role: "Intern",
        });

        const res = await request(app).patch(`/applications/${created.id}`).set(auth(alice.token)).send({
            status: "interview",
            notes: "Call booked",
        });

        assert.equal(res.status, 200);
        assert.equal(res.body.status, "interview");
        assert.equal(res.body.notes, "Call booked");

        assert.equal(res.body.company, "Update Co");
        assert.equal(res.body.role, "Intern");

        const after = await request(app).get(`/applications/${created.id}`).set(auth(alice.token));

        assert.equal(after.status, 200);
        assert.equal(after.body.status, "interview");
        assert.equal(after.body.notes, "Call booked");
    });

    it("PATCH rỗng trả 400", async () => {
        const created = await createApplication(app, alice.token, {
            company: "Empty Patch Co",
            role: "Intern",
        });

        const res = await request(app).patch(`/applications/${created.id}`).set(auth(alice.token)).send({});

        assert.equal(res.status, 400);
        assert.equal(res.body.error, "No field to update");
    });

    it("PATCH status không hợp lệ trả 400", async () => {
        const created = await createApplication(app, alice.token, {
            company: "Patch Status Co",
            role: "Intern",
        });

        const res = await request(app).patch(`/applications/${created.id}`).set(auth(alice.token)).send({ status: "hired" });

        assert.equal(res.status, 400);
        assert.equal(res.body.error, "Invalid input");
        assert.ok(res.body.details.some((item) => item.path.includes("status")),);

        const after = await request(app).get(`/applications/${created.id}`).set(auth(alice.token));

        assert.equal(after.status, 200);
        assert.equal(after.body.status, "wishlist");
    });

    it("GET id không phải số trả 400", async () => {
        const res = await request(app).get("/applications/not-a-number").set(auth(alice.token));

        assert.equal(res.status, 400);
        assert.deepEqual(res.body, { error: "Invalid id" });
    });

    it("GET id không tồn tại trả 404", async () => {
        const res = await request(app).get("/applications/999999").set(auth(alice.token));

        assert.equal(res.status, 404);
        assert.deepEqual(res.body, { error: "Application not found" });
    });

    it("DELETE đơn của A trả 204, GET lại trả 404", async () => {
        const created = await createApplication(app, alice.token, {
            company: "Delete Own Co",
            role: "Intern",
        });

        const deleted = await request(app).delete(`/applications/${created.id}`).set(auth(alice.token));

        assert.equal(deleted.status, 204);

        const after = await request(app).get(`/applications/${created.id}`).set(auth(alice.token));

        assert.equal(after.status, 404);
        assert.deepEqual(after.body, { error: "Application not found" });
    });
})