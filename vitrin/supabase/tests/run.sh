#!/bin/bash
# Applies the migrations to a throw-away local Postgres and checks who can see what.
set -e
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}; D=$(mktemp -d); RUN=""
[ "$(id -u)" = 0 ] && { chown postgres "$D"; RUN="runuser -u postgres --"; }
trap '$RUN "$BIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
$RUN "$BIN/initdb" -D "$D/db" -U postgres -A trust >/dev/null
$RUN "$BIN/pg_ctl" -D "$D/db" -o "-k $D -c listen_addresses=''" -w -l "$D/log" start >/dev/null
P="psql -h $D -U postgres -v ON_ERROR_STOP=1 -qAt"
$P -f tests/shim.sql; for f in migrations/*.sql; do $P -f "$f"; done
$P -f tests/access.sql 2>&1 | sed 's/^.*NOTICE:  //' | grep -v '^$'
exit ${PIPESTATUS[0]}
