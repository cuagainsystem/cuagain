#!/usr/bin/env bash
# Joins every migration, in order, into ONE file you can paste into the Supabase SQL editor
# when setting up a brand-new project (for example the production project).
#   bash scripts/build-schema.sh
# Output: supabase/production_schema.sql  (do not edit it by hand; rebuild it after adding a migration)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
OUT=supabase/production_schema.sql
{
  echo "-- CUAgain: complete database setup for a NEW, EMPTY Supabase project."
  echo "-- Built from supabase/migrations by scripts/build-schema.sh. Run it once, in the SQL editor."
  echo "-- Do NOT run it on a project that already has these tables."
  for f in supabase/migrations/*.sql; do
    echo
    echo "-- ====================================================================="
    echo "-- $(basename "$f")"
    echo "-- ====================================================================="
    cat "$f"
  done
} > "$OUT"
echo "Wrote $OUT ($(wc -l < "$OUT") lines, $(ls supabase/migrations/*.sql | wc -l) migrations)"
