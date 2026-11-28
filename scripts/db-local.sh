#!/usr/bin/env bash
# Starts a throwaway local Postgres 16 for development and tests (no Docker needed).
# On Supabase you never run this: migrations are applied with `supabase db push`.
set -euo pipefail
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}"
DATA="${PGDATA_DIR:-$PWD/.data/pg}"
PORT="${PGPORT:-54329}"
# Postgres refuses to run as root; drop to the postgres user when needed.
AS=""
if [ "$(id -u)" = "0" ]; then AS="runuser -u postgres --"; fi
if [ ! -d "$DATA" ]; then
  mkdir -p "$DATA"
  [ -n "$AS" ] && chown -R postgres "$(dirname "$DATA")"
  $AS "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
fi
if ! $AS "$PGBIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
  $AS "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/../pg.log" start >/dev/null
fi
sleep 1
psql -h 127.0.0.1 -p "$PORT" -U postgres -tc "select 1 from pg_database where datname='compintel'" | grep -q 1 \
  || psql -h 127.0.0.1 -p "$PORT" -U postgres -c "create database compintel" >/dev/null
psql -h 127.0.0.1 -p "$PORT" -U postgres -tc "select 1 from pg_database where datname='compintel_test'" | grep -q 1 \
  || psql -h 127.0.0.1 -p "$PORT" -U postgres -c "create database compintel_test" >/dev/null
echo "Postgres running: postgres://postgres@127.0.0.1:$PORT/compintel"
