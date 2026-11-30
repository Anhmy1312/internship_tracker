const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createTestApp } = require("./helpers/test-app");

test("db in-memory works", async () => {
    const { db } = await createTestApp();

    const res = await db.query("SELECT 1 AS ok");
    assert.equal(res.rows[0].ok, 1);

    await db.close();
})