package main

import (
	"bytes"
	"os"
	"strings"
)

var defaultURL = "" // set at build time: -ldflags "-X main.defaultURL=https://..."

// siteURL reads "PSURL:<url>" from the last bytes of the exe.
func siteURL(exe string) string {
	b, err := os.ReadFile(exe)
	if err == nil {
		tail := b
		if len(tail) > 8192 {
			tail = tail[len(tail)-8192:]
		}
		if i := bytes.LastIndex(tail, []byte("PSURL:")); i >= 0 {
			u := strings.TrimSpace(string(tail[i+6:]))
			if strings.HasPrefix(u, "https://") || strings.HasPrefix(u, "http://localhost") {
				if j := strings.IndexAny(u, "\r\n\x00 "); j >= 0 {
					u = u[:j]
				}
				return u
			}
		}
	}
	return defaultURL
}

