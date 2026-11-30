#!/usr/bin/env bash
set -euo pipefail

umask 077

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$SERVER_DIR/.env"
BACKUP_DIR="${BACKUP_DIR:-$SERVER_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

for cmd in pg_dump pg_restore sha256sum; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "ERROR: missing command: $cmd" >&2
        exit 1
    fi
done

case "$RETENTION_DAYS" in
    ''|*[!0-9]*)
        echo "ERROR: RETENTION_DAYS must be a positive integer" >&2
        exit 1
    ;;
esac

if [ "$RETENTION_DAYS" -lt 1 ]; then
    echo "ERROR: RETENTION_DAYS must be >= 1" >&2
    exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
    echo "ERROR: env file not found: $ENV_FILE" >&2
    exit 1
fi

# Read DATABASE_URL without `source`, so `&` in the URL is not interpreted by shell.
DATABASE_URL="$(awk '/^DATABASE_URL=/{sub(/^DATABASE_URL=/, ""); print; exit}' "$ENV_FILE" | tr -d '\r')"
DATABASE_URL="${DATABASE_URL%\"}"
DATABASE_URL="${DATABASE_URL#\"}"
DATABASE_URL="${DATABASE_URL%\'}"
DATABASE_URL="${DATABASE_URL#\'}"

if [ -z "$DATABASE_URL" ]; then
    echo "ERROR: DATABASE_URL is empty in $ENV_FILE" >&2
    exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TS="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/internship-tracker-$TS.dump"
CHECKSUM="$FILE.sha256"
SUCCESS=0

cleanup() {
    if [ "$SUCCESS" -ne 1 ]; then
        rm -f -- "$FILE" "$CHECKSUM"
    fi
}
trap cleanup EXIT

echo "pg_dump: $(pg_dump --version)"
echo "Backing up to: $FILE"

pg_dump "$DATABASE_URL" \
    --format=custom \
    --no-owner \
    --no-privileges \
    --file="$FILE"

if ! pg_restore --list "$FILE" >/dev/null; then
    echo "ERROR: pg_restore --list failed; backup file is invalid" >&2
    exit 1
fi

chmod 600 "$FILE"

(
    cd "$BACKUP_DIR"
    sha256sum "$(basename "$FILE")" > "$(basename "$CHECKSUM")"
    chmod 600 "$(basename "$CHECKSUM")"
)

SIZE="$(du -h "$FILE" | awk '{print $1}')"
SHA="$(awk '{print $1}' "$CHECKSUM")"

echo "Backup OK"
echo "File: $FILE"
echo "Size: $SIZE"
echo "SHA256: $SHA"
echo "Retention: ${RETENTION_DAYS} days"

SUCCESS=1

find "$BACKUP_DIR" -maxdepth 1 -type f \
    \( -name 'internship-tracker-*.dump' -o -name 'internship-tracker-*.dump.sha256' \) \
    -mtime +"$RETENTION_DAYS" \
    -print -delete