# Guide — Auth, test, CI, backup & restore

> Dành cho nhánh `week-5-auth`, cập nhật 28/11/2026.
> Mục tiêu: tự làm từng lab, hiểu vì sao, có test xanh và evidence.
> Không deploy production trong thời gian freeze 25–29/11.

---

## 0. Trạng thái hiện tại

```text
Branch:      week-5-auth
Auth:        đã có code (JWT, bcrypt, /auth/register, /auth/login, /auth/me)
Tests:       chưa có
CI:          chỉ có deploy-pages.yml
Backup:      chưa có script/runbook
Production:  main bb457b4, không đụng trong lúc làm bài
```

Các file quan trọng:

```text
server/src/app.js          routes + auth middleware
server/src/auth.js         hash, verify, signToken, requireAuth
server/src/db.js           pg Pool
server/src/validation.js   zod schema
server/db/schema.sql       users, applications
server/src/index.js        start server
client/src/api/auth.ts     login/register/getMe
client/src/auth/token.ts   localStorage token
```

Nguyên tắc:

```text
1. Test trước, code sau (với behavior mới).
2. Mỗi lab là một slice nhỏ, chạy được, không để repo broken.
3. Không commit secret, không dùng DB production để test.
4. Làm xong mỗi lab: chạy test + ghi lại kết quả.
```

---

## Lab 1 — Dựng test harness và test `/health`

### Mục tiêu

Chạy được 1 test bằng `node:test` + `supertest`, chưa cần database thật.

### Cài đặt

```powershell
cd "D:\Roadmap SWE\internship\internship_tracker\server"
npm install --save-dev supertest
```

### Tạo file

```text
server/test/health.test.js
```

Khung:

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

// Phải set trước khi require app
process.env.DATABASE_URL = "postgresql://test/test";
process.env.JWT_SECRET = "test-secret";

const { app } = require("../src/app");

test("GET /health returns 200", async () => {
    const res = await request(app).get("/health");

    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ok");
    assert.equal(typeof res.body.version, "string");
});
```

### Thêm script

`server/package.json`:

```json
"scripts": {
  "test": "node --test test/health.test.js"
}
```

### Chạy

```powershell
npm test
```

Kỳ vọng:

```text
tests 1
pass  1
fail  0
```

### Vì sao phải set env trước?

`app.js` require `./db`, mà `db.js` ném lỗi nếu thiếu `DATABASE_URL`. `auth.js` ném lỗi nếu thiếu `JWT_SECRET`. Set dummy trước khi require là đủ; `/health` không query DB nên không cần kết nối thật.

### Done khi

- [ ] `npm test` xanh.
- [ ] Hiểu vì sao test pass dù chưa có DB.
- [ ] Biết cách chạy một file test riêng: `node --test test/health.test.js`.

---

## Lab 2 — Refactor `createApp({ query })` + PGlite

### Mục tiêu

Test được auth và applications mà không cần Neon/Docker.

### Vấn đề hiện tại

`app.js` đang import trực tiếp:

```js
const { query } = require("./db");
```

Nên test không thể bơm DB in-memory.

### Việc cần làm

1. Đổi `app.js` thành factory:

```js
function createApp({ query }) {
    const app = express();
    // toàn bộ route giữ nguyên
    return app;
}

module.exports = { createApp };
```

2. `index.js` nối DB thật:

```js
const { query } = require("./db");
const { createApp } = require("./app");

const app = createApp({ query });
```

3. Cài PGlite:

```powershell
npm install --save-dev @electric-sql/pglite
```

4. Tạo helper:

```text
server/test/helpers/test-app.js
```

Nội dung gợi ý:

```js
const fs = require("node:fs");
const path = require("node:path");

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";
process.env.API_VERSION = "test";

const SCHEMA = fs.readFileSync(
    path.join(__dirname, "..", "..", "db", "schema.sql"),
    "utf8",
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
```

### Kiểm tra nhanh

Tạo một test tạm:

```js
const { createTestApp } = require("./helpers/test-app");

test("db in-memory works", async () => {
    const { db } = await createTestApp();
    const res = await db.query("SELECT 1 AS ok");
    assert.equal(res.rows[0].ok, 1);
    await db.close();
});
```

### Câu hỏi tự kiểm tra

- Vì sao `import("@electric-sql/pglite")` phải là dynamic import trong file CommonJS?
- `db.query` khác `pool.query` ở điểm nào?
- Nếu quên `await db.close()` thì chuyện gì xảy ra?

### Done khi

- [ ] `createApp({ query })` chạy được.
- [ ] `index.js` vẫn start bình thường.
- [ ] PGlite tạo được schema và query `SELECT 1`.

---

## Lab 3 — Test auth

### Mục tiêu

Viết test cho register, login, JWT, phân quyền.

### File

```text
server/test/auth.test.js
```

### Danh sách case bắt buộc

```text
1.  GET /health -> 200, status ok
2.  register hợp lệ -> 201, có token, không trả password_hash
3.  register trùng email (khác hoa/thường) -> 409
4.  register email sai / password < 8 ký tự -> 400
5.  login đúng -> 200, có token
6.  login sai password -> 401
7.  login email không tồn tại -> 401, body giống hệt case 6
8.  GET /auth/me không token -> 401
9.  GET /auth/me token hợp lệ -> 200, đúng user
10. token bị sửa -> 401
11. token alg none -> 401
12. token hết hạn -> 401
13. token ký bằng secret khác -> 401
```

### Gợi ý

- Đăng ký user qua API, lấy `token` từ response.
- Token giả:

```js
const header = Buffer.from(
    JSON.stringify({ alg: "none", typ: "JWT" }),
).toString("base64url");
const payload = Buffer.from(
    JSON.stringify({ sub: "1" }),
).toString("base64url");
const noneToken = `${header}.${payload}.`;
```

- Token hết hạn:

```js
const jwt = require("jsonwebtoken");
const expired = jwt.sign({}, "test-secret", {
    subject: "1",
    expiresIn: -10,
    algorithm: "HS256",
});
```

- Dùng email khác nhau cho từng test để tránh dính dữ liệu.

### Chạy

```powershell
node --test test/auth.test.js
```

### Câu hỏi tự kiểm tra

- Vì sao login sai email và sai password phải trả cùng một body?
- Nếu token có `sub = "abc"` thì `requireAuth` xử lý thế nào?
- Tại sao phải test token alg none?

### Done khi

- [ ] 13 case trên xanh.
- [ ] Không test nào phụ thuộc thứ tự chạy.
- [ ] Hiểu `requireAuth` lấy `user_id` từ đâu.

---

## Lab 4 — Test applications + phân quyền

### File

```text
server/test/applications.test.js
```

### Danh sách case

```text
1.  Mọi route /applications không token -> 401
2.  Tạo đơn chỉ với company + role -> 201, default status wishlist
3.  Tạo đơn đầy đủ field -> 201, giữ đúng dữ liệu
4.  Thiếu company hoặc role -> 400
5.  User A chỉ thấy đơn của A; B chỉ thấy đơn của B
6.  B đọc đơn A -> 404
7.  B sửa đơn A -> 404
8.  B xoá đơn A -> 404
9.  A sửa đơn của A -> 200, field đổi đúng
10. PATCH rỗng -> 400
11. PATCH status không hợp lệ -> 400
12. GET id không phải số -> 400
13. GET id không tồn tại -> 404
14. DELETE đơn của A -> 204, GET lại -> 404
```

### Điểm cần hiểu

- `app.use("/applications", requireAuth)` chặn toàn bộ nhóm route.
- Mọi query lọc `WHERE user_id = $n`.
- Trả `404` thay vì `403` để không lộ đơn của người khác có tồn tại.

### Done khi

- [ ] 14 case xanh.
- [ ] Giải thích được vì sao B không thể đọc/sửa/xoá đơn A.
- [ ] `npm test` chạy toàn bộ suite xanh.

---

## Lab 5 — CI với GitHub Actions

### Mục tiêu

Mỗi push/PR đều chạy test server + lint/build client.

### File

```text
.github/workflows/ci.yml
```

### Mẫu tham khảo

```yaml
name: CI

on:
  push:
    branches: [main, week-5-auth]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  server:
    name: Server tests
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: server
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: server/package-lock.json

      - run: npm ci

      - run: npm test
        env:
          JWT_SECRET: test-secret
          JWT_EXPIRES_IN: 1h

  client:
    name: Client lint and build
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: client
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: client/package-lock.json

      - run: npm ci

      - run: npm run lint

      - run: npm run build
        env:
          VITE_API_URL: https://internship-tracker.duckdns.org/applications
```

### Trước khi push

Chạy local đúng những lệnh CI sẽ chạy:

```powershell
cd server
npm ci
npm test

cd ..\client
npm ci
npm run lint
npm run build
```

Lưu ý: `npm ci` sẽ xoá `node_modules` và cài lại; chạy khi mạng ổn.

### Sau khi push

- Mở GitHub → Actions → CI.
- Kiểm tra cả 2 job xanh.
- Nếu đỏ, đọc log đúng job, đừng sửa mò.

### Câu hỏi tự kiểm tra

- Vì sao dùng `npm ci` thay vì `npm install` trong CI?
- Nếu `package-lock.json` lệch `package.json` thì chuyện gì xảy ra?
- Vì sao cần `JWT_SECRET` trong job server dù test đã set?

### Done khi

- [ ] Workflow chạy trên push `week-5-auth`.
- [ ] Server job xanh.
- [ ] Client job xanh.

---

## Lab 6 — Backup & restore

### Mục tiêu

Có script backup, script restore có bảo vệ, và một lần restore thử trên Neon branch.

### Cài client tool

VM production chưa có `pg_dump`. Sau freeze 29/11:

```bash
sudo apt-get update
sudo apt-get install -y postgresql-client
pg_dump --version
pg_restore --version
psql --version
```

Trên Windows có thể cài PostgreSQL client từ EDB hoặc `winget`, rồi thêm `bin` vào PATH.

### Script backup

Tạo:

```text
server/scripts/backup-db.sh
```

Yêu cầu:

```text
1. Đọc DATABASE_URL từ server/.env
2. pg_dump --format=custom --no-owner --no-privileges
3. Lưu vào server/backups/ với timestamp UTC
4. Verify bằng pg_restore --list
5. Ghi sha256
6. Xoá file cũ hơn RETENTION_DAYS (mặc định 14)
7. Dừng ngay nếu thiếu pg_dump/pg_restore
```

Lệnh chính:

```bash
pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="$FILE"
```

Nhớ thêm `server/backups/` vào `.gitignore`.

### Script restore

Tạo:

```text
server/scripts/restore-db.sh
```

Yêu cầu an toàn:

```text
1. Bắt buộc CONFIRM_RESTORE=yes
2. Bắt buộc gõ RESTORE (hoặc RESTORE_CONFIRM=RESTORE)
3. Verify checksum nếu có file .sha256
4. In target host/db nhưng không in password
5. pg_restore --clean --if-exists --no-owner --no-privileges
6. Kiểm tra count(*) users, applications sau restore
```

Lệnh chính:

```bash
pg_restore \
  --clean --if-exists \
  --no-owner --no-privileges \
  --dbname="$DATABASE_URL" \
  "$FILE"
```

### Restore drill trên Neon branch

1. Neon Console → tạo branch `restore-drill`.
2. Lấy connection string của branch.
3. Chạy:

```bash
DATABASE_URL="postgresql://...restore-drill..." \
CONFIRM_RESTORE=yes \
RESTORE_CONFIRM=RESTORE \
./scripts/restore-db.sh backups/internship-tracker-<timestamp>.dump
```

4. Kiểm tra:

```bash
psql "$DATABASE_URL" -c "SELECT count(*) FROM users;"
psql "$DATABASE_URL" -c "SELECT count(*) FROM applications;"
```

5. Chạy API trỏ vào branch:

```bash
DATABASE_URL="postgresql://...restore-drill..." PORT=3100 npm start
curl -s http://127.0.0.1:3100/health
```

6. Xoá branch sau khi ghi evidence.

### Tuyệt đối không

```text
- Restore thẳng vào production khi chưa thử branch
- Commit file dump (chứa email người dùng)
- Chạy restore trong lúc API đang ghi dữ liệu
- Xoá dump cũ trước khi restore thành công
```

### Câu hỏi tự kiểm tra

- RPO/RTO của bạn là bao nhiêu?
- `pg_dump --format=custom` khác plain SQL ở điểm nào?
- Vì sao phải `--no-owner --no-privileges`?
- Nếu restore lỗi giữa chừng, rollback thế nào?

### Done khi

- [ ] Backup chạy tay thành công, có checksum.
- [ ] Restore vào Neon branch thành công.
- [ ] Count users/applications khớp trước/sau.
- [ ] Có evidence trong `docs/evidence/`.

---

## Lab 7 — Test backup/restore trong CI (không bắt buộc)

Có thể thêm test dùng PGlite:

```text
server/test/backup-restore.test.js
```

Ý tưởng:

```text
1. Tạo PGlite + schema
2. Insert user + application
3. dumpDataDir("gzip")
4. close
5. PGlite({ loadDataDir: dump })
6. Query lại, so sánh rows
```

Test này chỉ chứng minh logic dump/load data dir, **không thay thế** drill `pg_dump` trên Neon branch.

---

## 8. Definition of Done

```text
[ ] server npm test xanh toàn bộ
[ ] client npm run lint + build xanh
[ ] CI xanh trên GitHub Actions
[ ] Auth có test cho register/login/JWT/phân quyền
[ ] Applications có test CRUD + user isolation
[ ] Backup script chạy được, có checksum
[ ] Restore drill trên Neon branch PASS
[ ] Evidence backup/restore đã ghi
[ ] Không commit .env, dump, token
[ ] Không deploy production trong freeze
```

---

## 9. Commit plan gợi ý

Tách nhỏ, mỗi commit một việc:

```text
1. test(server): add test harness and health test
2. refactor(server): create app factory for testability
3. test(auth): cover register, login and JWT
4. test(applications): cover CRUD and user isolation
5. ci: run server tests and client lint/build
6. feat(backup): add backup/restore scripts and runbook
```

Trước mỗi commit:

```powershell
git status
git diff --stat
npm test
```

---

## 10. Lỗi thường gặp

| Lỗi | Nguyên nhân | Cách sửa |
|---|---|---|
| `DATABASE_URL is not set` | Require app trước khi set env | Set env ở đầu file test |
| `JWT_SECRET is not set` | Thiếu env | Set `JWT_SECRET` trước require |
| `ECONNREFUSED 127.0.0.1:5432` | Đang dùng pg thật | Dùng PGlite hoặc test DB riêng |
| `Cannot use import statement` | PGlite là ESM | Dùng `await import("@electric-sql/pglite")` |
| `npm ci` fail | Lockfile lệch | Chạy `npm install`, commit lockfile |
| `pg_dump: command not found` | Chưa cài client | `apt-get install postgresql-client` |
| `pg_restore: database is being accessed` | API còn connection | Stop API trước khi restore |
| Test pass nhưng CI fail | Khác Node version/env | Chạy local bằng Node 22 |

---

## 11. Evidence mẫu

```text
# Auth + test + CI + backup — 28/11/2026

## Test
- server npm test: __ pass / __ fail
- client lint: PASS / FAIL
- client build: PASS / FAIL

## CI
- Workflow: CI
- Run URL:
- Server job: PASS / FAIL
- Client job: PASS / FAIL

## Backup
- File:
- Size:
- sha256:
- pg_restore --list: OK / FAIL

## Restore drill
- Target: Neon branch restore-drill
- Users trước / sau:
- Applications trước / sau:
- /health sau restore:
- Thời gian:
- Kết quả: PASS / FAIL
```

Lưu tại:

```text
docs/evidence/28-auth-test-ci-backup.txt
```

---

## 12. Thứ tự làm đề xuất

```text
Ngày 1: Lab 1 + Lab 2
Ngày 2: Lab 3
Ngày 3: Lab 4
Ngày 4: Lab 5
Ngày 5: Lab 6 (backup + restore drill)
Ngày 6: Evidence + review
```

Làm xong lab nào, chạy test và ghi kết quả lab đó. Đừng làm hết một lượt rồi mới test.
