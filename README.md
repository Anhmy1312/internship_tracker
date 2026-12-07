# Internship Application Tracker

A fullstack application for tracking internship applications. It includes a React + TypeScript client, an Express + PostgreSQL API, JWT authentication, automated tests, CI, deployment notes, and a backup/restore runbook.

## Tech stack

| Layer | Choice |
|---|---|
| Client | React 19, TypeScript, Vite 8 |
| Server | Node.js, Express 5, PostgreSQL |
| Database | PostgreSQL, Neon, PGlite for tests |
| Auth | JWT, bcrypt, Zod |
| Testing | node:test, Supertest, GitHub Actions |
| Deploy | Oracle Cloud VM, Caddy, HTTPS, systemd |
| Backup | pg_dump, checksum verification, restore drill |

## Repository structure

```text
client/   React + TypeScript frontend
server/   Express API, PostgreSQL schema, tests, scripts
docs/     Guides, runbooks, evidence
```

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
```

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
