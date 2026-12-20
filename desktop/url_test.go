package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSiteURL(t *testing.T) {
	d := t.TempDir()
	f := filepath.Join(d, "a.exe")
	defaultURL = "https://default.example"
	cases := []struct{ tail, want string }{
		{"", "https://default.example"},
		{"\nPSURL:https://shop.example/app/\n", "https://shop.example/app/"},
		{"\nPSURL:https://a.example/\nPSURL:https://b.example/", "https://b.example/"},
		{"\nPSURL:javascript:alert(1)", "https://default.example"},
		{"\nPSURL:http://evil.example", "https://default.example"},
	}
	for _, c := range cases {
		os.WriteFile(f, append([]byte("MZ fake exe body"), c.tail...), 0o644)
		if got := siteURL(f); got != c.want {
			t.Errorf("tail %q: got %q want %q", c.tail, got, c.want)
		}
	}
}
