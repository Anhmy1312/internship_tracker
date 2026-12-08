# Internship Application Tracker

A fullstack application for tracking internship applications. It includes a React + TypeScript client, an Express + PostgreSQL API, JWT authentication, automated tests, CI, deployment notes, and a backup/restore runbook.

## Tech stack

| Layer | Choice |
|---|---|
| Client | React 19, TypeScript, Vite 8 |
| Server | Node.js, Express 5, PostgreSQL |
| Database | PostgreSQL, Neon, PGlite for tests |
| Auth | JWT, bcrypt, Zod, rate limiting |
| Testing | node:test, Supertest, GitHub Actions |
| Deploy | Oracle Cloud VM, Caddy, HTTPS, systemd |
| Backup | pg_dump, checksum verification, restore drill |

## Repository structure

```text
client/   React + TypeScript frontend
server/   Express API, PostgreSQL schema, tests, scripts
docs/     Guides, runbooks, evidence
```

## Architecture

```mermaid
flowchart LR
    Browser["React + TypeScript<br/>browser"] -->|"fetch + JWT"| API["Express API"]
    API --> Auth["JWT auth +<br/>rate limiting"]
    API --> Validate["Zod validation"]
    API -->|"parameterized SQL"| DB[("PostgreSQL")]
```

Request flow for a filtered application page:

```text
GET /applications?search=google&status=applied&page=2&pageSize=5
  -> requireAuth
  -> Zod query validation
  -> SQL WHERE user_id = $1 AND status = $2 ...
  -> COUNT(*) for total items
  -> LIMIT 5 OFFSET 5
  -> { items, page, pageSize, total, totalPages }
```

## Screenshots

![Application list with inline status updates](docs/evidence/21-pages-smoke-final.png)

## Run locally

Start the API:

```bash
cd server
npm install
npm run dev
```

Start the client in another terminal:

```bash
cd client
npm install
npm run dev
```

Open:

```text
http://localhost:5173
```

The API runs at:

```text
http://localhost:3000
```

## Environment

Server (`server/.env`):

```text
DATABASE_URL=postgresql://user:password@host/db?sslmode=require
PORT=3000
CORS_ORIGIN=http://localhost:5173
API_VERSION=0.1.0
JWT_SECRET=change-me-run-node-crypto-randomBytes
JWT_EXPIRES_IN=1h
TRUST_PROXY=1
```

Set `TRUST_PROXY` only when the API runs behind exactly one reverse proxy. It
lets rate limiting use the client IP from `X-Forwarded-For` instead of the
proxy address.

Client (`client/.env`):

```text
VITE_API_URL=http://localhost:3000/applications
```

Do not commit `.env`, database dumps, tokens, or secrets.

## API overview

- `GET /health`
- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/me`
- `GET /applications?search=&status=&sort=&page=&pageSize=`
- `POST /applications`
- `PATCH /applications/:id`
- `DELETE /applications/:id`

Applications are scoped to the authenticated user.

`GET /applications` supports server-side search, status filtering, sorting
(`deadline`, `company`, `created`), and pagination. It returns an envelope:

```json
{
  "items": [],
  "page": 1,
  "pageSize": 5,
  "total": 0,
  "totalPages": 1
}
```

`pageSize` is capped at 50. Search matches company, role, location, and notes
without case sensitivity.

`/auth/login` and `/auth/register` are rate limited per IP: 10 login attempts
per 15 minutes and 5 registrations per hour. Exceeding a limit returns `429`
with a `Retry-After` header. The store is in-memory; a multi-instance
deployment would need a shared store such as Redis.

## Testing

Run server tests:

```bash
cd server
npm test
```

The server test suite includes:

- Health check
- PGlite smoke test
- Auth register/login/JWT tests
- Auth rate limiting tests
- Application CRUD and user isolation tests
- Application search, filter, sort, and pagination tests

Run client checks:

```bash
cd client
npm run lint
npm run build
```

## CI

GitHub Actions runs:

- Server tests
- Client lint
- Client build

Workflow file:

```text
.github/workflows/ci.yml
```

## Deployment

The API is deployed to an Oracle Cloud VM with:

- Node.js
- systemd
- Caddy
- HTTPS

Production health endpoint:

```text
https://internship-tracker.duckdns.org/health
```

The client is deployed separately to GitHub Pages.

## Backup and restore

Backup and restore documentation:

```text
docs/backup-restore.md
```

Scripts:

```text
server/scripts/backup-db.sh
server/scripts/restore-db.sh
```

Backup and restore drills use checksum verification. Do not commit dump files or `.env`.

## Notes

- Keep development and production databases separate.
- Do not restore onto production during drills.
- Keep PR #12 open as a close-out unless explicitly deciding to merge.
