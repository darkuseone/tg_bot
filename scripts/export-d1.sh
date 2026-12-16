#!/usr/bin/env bash
# Backup of the production D1 before any migration or deploy.
# Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment (never paste them in chat).
# Output: backups/<UTC time>/ — full SQL dump + JSON of buyers, purchases, files and a short summary.
set -euo pipefail
: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN as an environment secret}"
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID as an environment secret}"
DB=markus-brown
OUT="backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
npx wrangler d1 export "$DB" --remote --output "$OUT/full.sql"
for t in users purchases charge_log product_files media_files; do
  npx wrangler d1 execute "$DB" --remote --json --command "SELECT * FROM $t" > "$OUT/$t.json"
done
npx wrangler d1 execute "$DB" --remote --json --command \
  "SELECT product, refunded, delivered, COUNT(*) AS n, SUM(amount) AS stars FROM purchases GROUP BY product, refunded, delivered" \
  > "$OUT/summary.json" || true
sha256sum "$OUT"/* > "$OUT/SHA256SUMS"
echo "Backup saved to $OUT (keep it out of git: backups/ is ignored)."
