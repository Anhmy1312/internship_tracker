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

        const rows = [
            {
                company: "Google",
                role: "Software Engineer Intern",
                location: "Ho Chi Minh",
                status: "applied",
                deadline: "2026-12-31",
                notes: "Referral from Nam",
            },
            {
                company: "Alpha Labs",
                role: "Backend Intern",
                location: "Ha Noi",
                status: "wishlist",
                deadline: "2026-12-15",
                notes: "",
            },
            {
                company: "Beta Corp",
                role: "Fullstack Intern",
                location: "Da Nang",
                status: "interview",
                deadline: "",
                notes: "onsite round",
            },
            {
                company: "Gamma",
                role: "Frontend Intern",
                location: "Remote",
                status: "applied",
                deadline: "2027-01-10",
                notes: "100% remote",
            },
            {
                company: "Delta",
                role: "QA Intern",
                location: "Ho Chi Minh",
                status: "rejected",
                deadline: "2026-11-30",
                notes: "",
            },
        ];

        for (const row of rows) {
            await createApplication(app, alice.token, row);
        }

        await createApplication(app, bob.token, {
            company: "Google",
            role: "Backend Intern",
            status: "applied",
        });
    });

    after(async () => {
        await db.close();
    });

    it("trả envelope và sort deadline mặc định", async () => {
        const res = await request(app).get("/applications").set(auth(alice.token));

        assert.equal(res.status, 200);
        assert.equal(res.body.page, 1);
        assert.equal(res.body.pageSize, 10);
        assert.equal(res.body.total, 5);
        assert.equal(res.body.totalPages, 1);
        assert.deepEqual(
            res.body.items.map((item) => item.company),
            ["Delta", "Alpha Labs", "Google", "Gamma", "Beta Corp"],
        );
    });

    it("search không phân biệt hoa thường trên company", async () => {
        const res = await request(app).get("/applications?search=GOOGLE")
            .set(auth(alice.token));

        assert.equal(res.body.total, 1);
        assert.equal(res.body.items[0].company, "Google");
    });

    it("search áp dụng cho role, location, notes", async () => {
        const byRole = await request(app)
            .get("/applications?search=backend")
            .set(auth(alice.token));
        const byLocation = await request(app)
            .get("/applications?search=ha%20noi")
            .set(auth(alice.token));
        const byNotes = await request(app)
            .get("/applications?search=onsite")
            .set(auth(alice.token));

        assert.equal(byRole.body.items[0].company, "Alpha Labs");
        assert.equal(byLocation.body.items[0].company, "Alpha Labs");
        assert.equal(byNotes.body.items[0].company, "Beta Corp");
    });

    it("filter status kết hợp search", async () => {
        const res = await request(app).get("/applications?search=intern&status=applied")
            .set(auth(alice.token));

        assert.equal(res.body.total, 2);
        assert.deepEqual(
            res.body.items.map((item) => item.company), ["Google", "Gamma"],
        );
    });

    it("phân trang trả đúng items và total", async () => {
        const res = await request(app).get("/applications?page=2&pageSize=2")
            .set(auth(alice.token));

        assert.equal(res.body.page, 2);
        assert.equal(res.body.pageSize, 2);
        assert.equal(res.body.total, 5);
        assert.equal(res.body.totalPages, 3);
        assert.deepEqual(
            res.body.items.map((item) => item.company),
            ["Google", "Gamma"],
        );
    });

    it("page vượt quá được kẹp về trang cuối", async () => {
        const res = await request(app)
            .get("/applications?page=99&pageSize=2")
            .set(auth(alice.token));

        assert.equal(res.body.page, 3);
        assert.deepEqual(
            res.body.items.map((item) => item.company),
            ["Beta Corp"],
        );
    });

    it("sort company theo alphabet", async () => {
        const res = await request(app)
            .get("/applications?sort=company")
            .set(auth(alice.token));

        assert.deepEqual(
            res.body.items.map((item) => item.company),
            ["Alpha Labs", "Beta Corp", "Delta", "Gamma", "Google"],
        );
    });

    it("sort created đưa bản ghi mới nhất lên đầu", async () => {
        const res = await request(app)
            .get("/applications?sort=created")
            .set(auth(alice.token));

        assert.deepEqual(
            res.body.items.map((item) => item.company),
            ["Delta", "Gamma", "Beta Corp", "Alpha Labs", "Google"],
        );
    });

    it("không rò dữ liệu của user khác", async () => {
        const res = await request(app)
            .get("/applications?search=Fullstack")
            .set(auth(bob.token));

        assert.equal(res.body.total, 0);
        assert.deepEqual(res.body.items, []);
    });

    it("search ký tự % được escape, không match tất cả", async () => {
        const res = await request(app)
            .get("/applications?search=%25")
            .set(auth(alice.token));

        assert.equal(res.body.total, 1);
        assert.equal(res.body.items[0].company, "Gamma");
    });

    it("query không hợp lệ trả 400", async () => {
        const urls = [
            "/applications?page=0",
            "/applications?pageSize=51",
            "/applications?sort=salary",
            "/applications?status=hired",
        ];

        for (const url of urls) {
            const res = await request(app)
                .get(url)
                .set(auth(alice.token));

            assert.equal(res.status, 400, url);
            assert.equal(res.body.error, "Invalid input", url);
        }
    });
})