//go:build windows

// PriceScope desktop installer / launcher for Windows.
//
// First run (from Downloads): copies itself to %LOCALAPPDATA%\PriceScope, adds a
// Desktop and Start menu shortcut and an "Apps & features" uninstall entry, then
// opens PriceScope. Later runs (from the shortcut) just open PriceScope in its own
// window (Edge or Chrome "app" mode, falling back to the default browser).
//
// The website address is read from the end of this file ("PSURL:<url>"), which the
// website appends when the user downloads it, so one build works for any domain.
package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)


const appName = "PriceScope"

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	msgBox   = user32.NewProc("MessageBoxW")
	uiLang   = kernel32.NewProc("GetUserDefaultUILanguage")
)

func turkish() bool { l, _, _ := uiLang.Call(); return l&0x3ff == 0x1f }

func tr(t, e string) string {
	if turkish() {
		return t
	}
	return e
}

func message(text string, flags uintptr) int {
	tp, _ := syscall.UTF16PtrFromString(text)
	cp, _ := syscall.UTF16PtrFromString(appName)
	r, _, _ := msgBox.Call(0, uintptr(unsafe.Pointer(tp)), uintptr(unsafe.Pointer(cp)), flags)
	return int(r)
}

const (
	mbOK       = 0x0
	mbYesNo    = 0x4
	mbIconInfo = 0x40
	mbIconWarn = 0x30
	idYes      = 6
)

func hidden(name string, args ...string) *exec.Cmd {
	c := exec.Command(name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	return c
}

func psQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }

func installDir() string { return filepath.Join(os.Getenv("LOCALAPPDATA"), appName) }

func install(self string) (string, error) {
	dir := installDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	dst := filepath.Join(dir, appName+".exe")
	data, err := os.ReadFile(self)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(dst, data, 0o755); err != nil {
		return "", err
	}
	// Desktop + Start menu shortcuts (GetFolderPath handles OneDrive-redirected desktops)
	script := fmt.Sprintf(`$w=New-Object -ComObject WScript.Shell;`+
		`foreach($d in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'))){`+
		`$s=$w.CreateShortcut((Join-Path $d 'PriceScope.lnk'));$s.TargetPath=%s;$s.WorkingDirectory=%s;$s.IconLocation=%s;$s.Description='PriceScope';$s.Save()}`,
		psQuote(dst), psQuote(dir), psQuote(dst+",0"))
	if err := hidden("powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script).Run(); err != nil {
		return dst, err
	}
	// "Apps & features" entry so it can be removed like any program
	key := `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\PriceScope`
	for _, kv := range [][2]string{
		{"DisplayName", "PriceScope"}, {"Publisher", "PriceScope"}, {"DisplayIcon", dst},
		{"UninstallString", `"` + dst + `" /uninstall`}, {"InstallLocation", dir},
	} {
		_ = hidden("reg", "add", key, "/v", kv[0], "/t", "REG_SZ", "/d", kv[1], "/f").Run()
	}
	_ = hidden("reg", "add", key, "/v", "NoModify", "/t", "REG_DWORD", "/d", "1", "/f").Run()
	return dst, nil
}

func uninstall() {
	if message(tr("PriceScope bu bilgisayardan kaldırılsın mı? Hesabınız ve verileriniz silinmez.",
		"Remove PriceScope from this computer? Your account and data are not deleted."), mbYesNo|mbIconWarn) != idYes {
		return
	}
	script := `foreach($d in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'))){Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $d 'PriceScope.lnk')}`
	_ = hidden("powershell", "-NoProfile", "-NonInteractive", "-Command", script).Run()
	_ = hidden("reg", "delete", `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\PriceScope`, "/f").Run()
	// the running exe cannot delete itself: let cmd remove the folder a moment later
	_ = hidden("cmd", "/c", "ping -n 3 127.0.0.1 >nul & rmdir /s /q \""+installDir()+"\"").Start()
	message(tr("PriceScope kaldırıldı.", "PriceScope was removed."), mbOK|mbIconInfo)
}

func browser() string {
	pf, pf86, lad := os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)"), os.Getenv("LOCALAPPDATA")
	for _, p := range []string{
		filepath.Join(pf86, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(pf, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(pf, `Google\Chrome\Application\chrome.exe`),
		filepath.Join(pf86, `Google\Chrome\Application\chrome.exe`),
		filepath.Join(lad, `Google\Chrome\Application\chrome.exe`),
	} {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func open(url string) {
	if b := browser(); b != "" {
		if exec.Command(b, "--app="+url, "--window-size=1320,880").Start() == nil {
			return
		}
	}
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

func main() {
	for _, a := range os.Args[1:] {
		if strings.EqualFold(a, "/uninstall") || a == "--uninstall" {
			uninstall()
			return
		}
	}
	self, _ := os.Executable()
	url := siteURL(self)
	if url == "" {
		message(tr("Web sitesi adresi bulunamadı. Lütfen PriceScope’u web sitesinden yeniden indirin.",
			"Website address not found. Please download PriceScope again from the website."), mbOK|mbIconWarn)
		return
	}
	inInstallDir := strings.EqualFold(filepath.Clean(filepath.Dir(self)), filepath.Clean(installDir()))
	if !inInstallDir {
		if _, err := install(self); err != nil {
			message(tr("Kurulum tamamlanamadı: ", "Setup could not finish: ")+err.Error(), mbOK|mbIconWarn)
		} else {
			message(tr("PriceScope kuruldu. Masaüstünüzde ve Başlat menüsünde PriceScope simgesi var.\n\nŞimdi açılıyor…",
				"PriceScope is installed. You will find the PriceScope icon on your desktop and in the Start menu.\n\nOpening now…"), mbOK|mbIconInfo)
		}
	}
	open(url)
}
