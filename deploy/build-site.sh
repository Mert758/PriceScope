#!/bin/bash
# Builds the website for its own domain (for example on Cloudflare Pages):
#   build command: bash deploy/build-site.sh dist      output folder: dist
# DOMAIN (default: the free pages.dev address; set it when an own domain is connected) goes into the canonical address, share image, robots.txt and sitemap.
# GOOGLE_VERIFICATION (optional): the code from Google Search Console, if you verify with an HTML tag.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:-dist}; OLD="https://pricescope.pages.dev"
# On Cloudflare Pages the project's own free address is used (CF_PAGES_URL is https://<build>.<project>.pages.dev).
if [ -z "${DOMAIN:-}" ]; then DOMAIN=pricescope.pages.dev; [[ "${CF_PAGES_URL:-}" =~ ^https://[a-z0-9-]+\.([a-z0-9-]+\.pages\.dev)/?$ ]] && DOMAIN=${BASH_REMATCH[1]}; fi
rm -rf "$OUT"; cp -r web "$OUT"; rm -f "$OUT/netlify.toml" "$OUT/vercel.json" "$OUT/.nojekyll"
sed -i "s#$OLD#https://$DOMAIN#g" "$OUT/index.html" "$OUT/robots.txt" "$OUT/sitemap.xml"
sed -i "s#<lastmod>[^<]*</lastmod>#<lastmod>$(date -u +%F)</lastmod>#" "$OUT/sitemap.xml"
if [ -n "${GOOGLE_VERIFICATION:-}" ]; then
  [[ "$GOOGLE_VERIFICATION" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "GOOGLE_VERIFICATION is not a valid code"; exit 1; }
  sed -i "s#<!-- google-site-verification[^>]*-->#<meta name=\"google-site-verification\" content=\"$GOOGLE_VERIFICATION\">#" "$OUT/index.html"
fi
cat > "$OUT/_headers" <<'H'
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(self), geolocation=()
/sw.js
  Cache-Control: no-cache
H
if [ "https://$DOMAIN" != "$OLD" ]; then sed -i 's#location.replace("[^"]*"#location.replace("https://'"$DOMAIN"'/"#' "$OUT/index.html"; if grep -rlI "$OLD" "$OUT"; then echo "old address left"; exit 1; fi; fi
echo "built $OUT for https://$DOMAIN"
