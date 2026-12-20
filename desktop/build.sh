#!/usr/bin/env bash
# Builds the Windows installer PriceScope-Setup.exe and copies it to web/download/.
# Usage:  ./build.sh https://your-domain.com
# The website also stamps its own address into every download, so the URL here is only a fallback.
set -euo pipefail
cd "$(dirname "$0")"
URL="${1:-https://your-domain.com}"
# icon + manifest resource (only needed when icon.ico or app.manifest change)
[ -f rsrc_windows_amd64.syso ] || go run github.com/akavel/rsrc@v0.10.2 -arch amd64 -ico icon.ico -manifest app.manifest -o rsrc_windows_amd64.syso
go test ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath \
  -ldflags "-s -w -H windowsgui -X main.defaultURL=${URL}" -o PriceScope-Setup.exe .
mkdir -p ../web/download && cp PriceScope-Setup.exe ../web/download/
echo "OK -> web/download/PriceScope-Setup.exe (default URL: ${URL})"
