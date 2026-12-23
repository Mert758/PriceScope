#!/bin/bash
# Applies every migration to a throw-away local Postgres and checks the security rules. Needs PostgreSQL 15+ (no Supabase project).
set -e
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
D=$(mktemp -d); RUN=""
[ "$(id -u)" = 0 ] && { chown postgres "$D"; RUN="runuser -u postgres --"; }
trap '$RUN "$BIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
$RUN "$BIN/initdb" -D "$D/db" -U postgres -A trust >/dev/null
$RUN "$BIN/pg_ctl" -D "$D/db" -o "-k $D -c listen_addresses=''" -w -l "$D/log" start >/dev/null
P="psql -h $D -U postgres -v ON_ERROR_STOP=1 -q"
$P -f tests/db_shim.sql
for f in migrations/*.sql; do
  # pg_cron / pg_net exist only on Supabase
  sed -E '/create extension if not exists pg_(cron|net)/d' "$f" | $P -f - >/dev/null 2>"$D/err" || { echo "migration failed: $f"; cat "$D/err"; exit 1; }
done
$P -At -f tests/rls_test.sql 2>&1 | sed 's/^.*NOTICE:  //' | grep -v '^$' | grep -E '^ok|FAILED|ERROR|All database' 
exit ${PIPESTATUS[0]}
