#!/usr/bin/env bash
set -euo pipefail

umask 077

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$SERVER_DIR/.env"

usage() {
    cat >&2 <<EOF
Usage:
    DATABASE_URL='postgresql://...' \\
    CONFIRM_RESTORE=yes \\
    RESTORE_CONFIRM=RESTORE \\
    $0 <backup.dump>

DATABASE_URL must point to the restore target, not production.
EOF
    exit 1
}

[ "$#" -eq 1 ] || usage

FILE="$1"

if [ "${CONFIRM_RESTORE:-}" != "yes" ]; then
    echo "ERROR: CONFIRM_RESTORE=yes is required" >&2
    exit 1
fi

if [ -z "${DATABASE_URL:-}" ]; then
    echo "ERROR: DATABASE_URL is required" >&2
    exit 1
fi

if [ ! -f "$FILE" ]; then
    echo "ERROR: backup file not found: $FILE" >&2
    exit 1
fi

for cmd in pg_restore psql sha256sum node; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "ERROR: missing command: $cmd" >&2
        exit 1
    fi
done

FILE="$(cd -- "$(dirname -- "$FILE")" && pwd)/$(basename -- "$FILE")"
BACKUP_DIR="$(dirname -- "$FILE")"
BASE="$(basename -- "$FILE")"

if [ -f "$FILE.sha256" ]; then
    echo "Verifying checksum..."
    ( cd "$BACKUP_DIR" && sha256sum -c "$BASE.sha256" )
else
    echo "WARNING: checksum file not found: $FILE.sha256"
fi

if ! pg_restore --list "$FILE" >/dev/null; then
    echo "ERROR: invalid pg_dump archive: $FILE" >&2
    exit 1
fi

TARGET="$(DATABASE_URL="$DATABASE_URL" node -e 'const u = new URL(process.env.DATABASE_URL); process.stdout.write(u.hostname + "\t" + u.pathname.replace(/^\//, ""));')"
read -r TARGET_HOST TARGET_DB <<< "$TARGET"

if [ -z "$TARGET_HOST" ] || [ -z "$TARGET_DB" ]; then
    echo "ERROR: cannot parse target from DATABASE_URL" >&2
    exit 1
fi

normalize_host() {
    printf '%s' "$1" | sed 's/-pooler//'
}

if [ -f "$ENV_FILE" ]; then
    PROD_URL="$(awk '/^DATABASE_URL=/{sub(/^DATABASE_URL=/, ""); print; exit}' "$ENV_FILE" | tr -d '\r')"
    PROD_URL="${PROD_URL%\"}"
    PROD_URL="${PROD_URL#\"}"
    PROD_URL="${PROD_URL%\'}"
    PROD_URL="${PROD_URL#\'}"

    if [ -n "$PROD_URL" ]; then
        PROD_HOST="$(DATABASE_URL="$PROD_URL" node -e 'const u = new URL(process.env.DATABASE_URL); process.stdout.write(u.hostname);')"

        if [ "$(normalize_host "$TARGET_HOST")" = "$(normalize_host "$PROD_HOST")" ] \
            && [ "${ALLOW_PRODUCTION_RESTORE:-}" != "yes" ]; then
            echo "ERROR: target is production: $TARGET_HOST/$TARGET_DB" >&2
            echo "Refusing restore. Use the restore-drill branch." >&2
            exit 1
        fi
    fi
fi

echo "Backup: $FILE"
echo "Target: $TARGET_HOST/$TARGET_DB"
echo "WARNING: pg_restore --clean will drop and recreate objects in the target database."

if [ "${RESTORE_CONFIRM:-}" != "RESTORE" ]; then
    echo "Type RESTORE to continue:"
    read -r ANSWER
    if [ "$ANSWER" != "RESTORE" ]; then
        echo "Aborted." >&2
        exit 1
    fi
fi

pg_restore \
    --clean --if-exists \
    --no-owner --no-privileges \
    --single-transaction \
    --dbname="$DATABASE_URL" \
    "$FILE"

echo "Restore OK"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc \
    "select 'users=' || count(*) from users; select 'applications=' || count(*) from applications;"