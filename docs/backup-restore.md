# Backup & restore runbook

## Mục tiêu

- Backup database Neon định kỳ.
- Restore drill trên branch tạm, không restore production.
- Có checksum và evidence cho mỗi lần drill.

## Yêu cầu

- PostgreSQL client 17: `pg_dump`, `pg_restore`, `psql`.
- Node.js + `dotenv`.
- Quyền truy cập Neon Console.
- `DATABASE_URL` production nằm trong `server/.env`.
- Không commit file dump hoặc `.env`.

## Backup

```bash
cd /opt/internship-tracker/server
./scripts/backup-db.sh
```

Script tạo file trong `server/backups/`, verify bằng `pg_restore --list`, và ghi `.sha256`.

Kiểm tra:

```bash
cd /opt/internship-tracker/server/backups
sha256sum -c internship-tracker-<timestamp>.dump.sha256
pg_restore --list internship-tracker-<timestamp>.dump | head
```

## Restore drill

1. Neon Console -> Branches -> Create branch `restore-drill` từ production.
2. Copy connection string của branch.
3. Chạy:

```bash
cd /opt/internship-tracker/server

DATABASE_URL="postgresql://...restore-drill..." \
CONFIRM_RESTORE=yes \
RESTORE_CONFIRM=RESTORE \
./scripts/restore-db.sh backups/internship-tracker-<timestamp>.dump
```

4. Kiểm tra counts:

```bash
psql "$DATABASE_URL" -Atc \
  "select 'users=' || count(*) from users; select 'applications=' || count(*) from applications;"
```

5. Chạy API port 3100:

```bash
DATABASE_URL="postgresql://...restore-drill..." \
PORT=3100 node src/index.js
```

Session khác:

```bash
curl -sS http://127.0.0.1:3100/health
```

6. Xoá branch `restore-drill` sau khi ghi evidence.

## An toàn

- Restore script từ chối target trùng production.
- Chỉ dùng `--single-transaction` để lỗi giữa chừng thì rollback.
- Không restore khi API đang ghi dữ liệu.
- Không xoá dump cũ trước khi restore thành công.
- Không commit dump, `.env`, connection string.

## RPO / RTO

- RPO: 24 giờ nếu backup hằng ngày; hiện tại là thời gian từ lần backup gần nhất.
- RTO: khoảng 10–15 phút gồm tạo branch, restore, kiểm tra counts và health.

## Lỗi thường gặp

- `server version mismatch`: dùng `pg_dump`/`pg_restore` bản 17.
- `password authentication failed`: sai branch/project hoặc chưa cập nhật `.env`.
- `DATABASE_URL` rỗng: URL có `&` chưa bọc nháy kép.
- `sha256sum -c` báo không tìm thấy file: chạy trong thư mục `backups/`.
