#!/bin/bash
# Builds the demo version from web/ : demo/build.sh OUTPUT-FOLDER   (static files, no server, no real data)
set -e
cd "$(dirname "$0")/.."; OUT=${1:?output folder}; mkdir -p "$OUT"
cp -r web/*.js web/*.css web/privacy.html web/terms.html web/img web/icons "$OUT/"; rm -f "$OUT/sw.js"; cp demo/demo.js "$OUT/"
cat > "$OUT/config.js" <<'JS'
/* demo: never connected to a server */
window.PS_CONFIG = { supabaseUrl: '', supabaseAnonKey: '', vapidPublicKey: '', previewUrl: '', siteName: 'PriceScope', demo: true };
try{ delete window.SpeechRecognition; delete window.webkitSpeechRecognition; }catch{} window.SpeechRecognition = window.webkitSpeechRecognition = undefined;   // no microphone in the demo's frame
JS
cat >> "$OUT/styles.css" <<'CSS'
.demobar{display:flex;gap:6px 14px;align-items:center;flex-wrap:wrap;padding:6px 20px;background:#8B5CFF;color:#fff;font-size:13px}.demobar div{display:flex;gap:4px;margin-inline-start:auto;flex-wrap:wrap}.demobar button{min-height:34px;padding:4px 12px;border:1px solid rgb(255 255 255/.55);border-radius:5px;background:none;color:#fff;cursor:pointer;font-weight:600}.demobar button[aria-current]{background:#fff;color:#3b1d94}.gmset{display:none}@media print{.demobar{display:none}}
CSS
python3 - "$OUT" <<'PY'
import re, sys
s = open('web/index.html').read()
s = re.sub(r'<title>.*?</title>', '<title>PriceScope demo</title>\n<meta name="claude:search" content="Clickable demo of PriceScope, a competitor price tracking program for online shops, with invented example data. Look around the dark holographic command centre, price charts, market map, price decisions and reports, or switch to the website and the admin panel. Also: SaaS dashboard, price monitoring.">\n<meta name="robots" content="noindex">', s, flags=re.S)
s = re.sub(r'<meta name="description".*?>\n|<meta (property="og|name="twitter)[^>]*>\n|<link rel="canonical"[^>]*>\n|<meta name="robots" content="index[^>]*>\n|<meta name="google-site[^>]*>\n|<script type="application/ld\+json">.*?</script>\n|<link rel="manifest"[^>]*>\n', '', s, flags=re.S)
s = re.sub(r'<script>/\* the first address.*?</script>\n', '', s)
s = s.replace(', viewport-fit=cover', '').replace('<script src="admin.js"></script>', '<script src="admin.js"></script>\n<script src="demo.js"></script>')
a = "try { await PS.api.init(); } catch (e) { console.error(e); }"; assert a in s; s = s.replace(a, a + "\n    await PS.demoStart();")
s = re.sub(r"  if \('serviceWorker' in navigator.*?\n  \}\n", '', s, flags=re.S)
open(sys.argv[1] + '/index.html', 'w').write(s)
PY
