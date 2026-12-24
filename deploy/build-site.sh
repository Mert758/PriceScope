#!/bin/bash
# Builds the website for its own domain (for example on Cloudflare Pages):
#   build command: bash deploy/build-site.sh dist      output folder: dist
# DOMAIN (default pricescope.com.tr) goes into the canonical address, share image, robots.txt and sitemap.
# GOOGLE_VERIFICATION (optional): the code from Google Search Console, if you verify with an HTML tag.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:-dist}; DOMAIN=${DOMAIN:-pricescope.com.tr}; OLD="https://mert758.github.io/PriceScope"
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
if grep -rqI "mert758.github.io" "$OUT"; then echo "old address left:"; grep -rlI "mert758.github.io" "$OUT"; exit 1; fi
echo "built $OUT for https://$DOMAIN"
