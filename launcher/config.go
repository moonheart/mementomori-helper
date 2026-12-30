package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	appDirName  = "HelperLauncher"
	defaultRepo = "moonheart/mementomori-helper"
	defaultPort = 5290
)

type InstanceProfile struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Version      string `json:"version"`
	Port         int    `json:"port"`
	AutoStart    bool   `json:"autoStart"`
	AutoRestart  bool   `json:"autoRestart"`
	DataDir      string `json:"dataDir"`
	ProxyBackend bool   `json:"proxyBackend"`
}

type LauncherConfig struct {
	Language    string            `json:"language"`    // "auto", "en", "zh-Hans", "zh-Hant", "ja", "ko"
	DisplayMode string            `json:"displayMode"` // "webview" or "browser"
	Repo        string            `json:"repo"`
	Channel     string            `json:"channel"` // "all", "v2", "v1"
	Mirror      string            `json:"mirror"`
	Proxy       string            `json:"proxy"`
	GitHubToken string            `json:"githubToken,omitempty"`
	ActiveID    string            `json:"activeId"`
	OpenTabs    []string          `json:"openTabs,omitempty"`
	ActiveTab   string            `json:"activeTab,omitempty"`
	Instances   []InstanceProfile `json:"instances"`

	// Legacy single-instance fields kept only for automatic migration.
	Port           int    `json:"port,omitempty"`
	AutoStart      bool   `json:"autoStart,omitempty"`
	ProxyBackend   bool   `json:"proxyBackend,omitempty"`
	CurrentVersion string `json:"currentVersion,omitempty"`
	DataDir        string `json:"dataDir,omitempty"`
}

func defaultInstance() InstanceProfile {
	return InstanceProfile{
		ID:        "default",
		Name:      "Default",
		Port:      defaultPort,
		AutoStart: true,
		DataDir:   filepath.Join(appBaseDir(), "data"),
	}
}

func defaultConfig() LauncherConfig {
	def := defaultInstance()
	return LauncherConfig{
		Language:    LangAuto,
		DisplayMode: "webview",
		Repo:        defaultRepo,
		Channel:     "all",
		ActiveID:    def.ID,
		Instances:   []InstanceProfile{def},
	}
}

func appBaseDir() string {
	if runtime.GOOS == "windows" {
		if base := os.Getenv("LOCALAPPDATA"); base != "" {
			return filepath.Join(base, appDirName)
		}
	}
	if base, err := os.UserConfigDir(); err == nil && base != "" {
		return filepath.Join(base, appDirName)
	}
	return filepath.Join(".", appDirName)
}

func configPath() string {
	return filepath.Join(appBaseDir(), "config.json")
}

func versionsDir() string {
	return filepath.Join(appBaseDir(), "versions")
}

func tmpDir() string {
	return filepath.Join(appBaseDir(), "tmp")
}

func apiExePath(versionDir string) string {
	exe, _ := findExeInDir(versionDir)
	return exe
}

// findExeInDir locates either the v2 (MementoMori.Api) or v1 (MementoMori.WebUI) executable.
func findExeInDir(versionDir string) (string, string) {
	v2Name := "MementoMori.Api"
	v1Name := "MementoMori.WebUI"
	if runtime.GOOS == "windows" {
		v2Name += ".exe"
		v1Name += ".exe"
	}
	v2Path := filepath.Join(versionDir, v2Name)
	if _, err := os.Stat(v2Path); err == nil {
		return v2Path, "v2"
	}
	v1Path := filepath.Join(versionDir, v1Name)
	if _, err := os.Stat(v1Path); err == nil {
		return v1Path, "v1"
	}
	return "", ""
}

func currentRID() string {
	switch runtime.GOOS {
	case "windows":
		return "win-x64"
	case "darwin":
		if runtime.GOARCH == "arm64" {
			return "osx-arm64"
		}
		return "osx-x64"
	default:
		switch runtime.GOARCH {
		case "arm64":
			return "linux-arm64"
		case "arm":
			return "linux-arm"
		default:
			return "linux-x64"
		}
	}
}

func loadConfig() LauncherConfig {
	cfg := defaultConfig()
	data, err := os.ReadFile(configPath())
	if err != nil {
		return cfg
	}
	var loaded LauncherConfig
	if err := json.Unmarshal(data, &loaded); err != nil {
		return defaultConfig()
	}
	loaded.Language = normalizeLang(loaded.Language)
	if strings.TrimSpace(loaded.Repo) == "" {
		loaded.Repo = defaultRepo
	}
	if loaded.DisplayMode != "browser" {
		loaded.DisplayMode = "webview"
	}
	if loaded.Channel != "v1" && loaded.Channel != "v2" {
		loaded.Channel = "all"
	}

	// Migrate legacy single-instance config transparently.
	if len(loaded.Instances) == 0 {
		inst := defaultInstance()
		if loaded.CurrentVersion != "" {
			inst.Version = loaded.CurrentVersion
		}
		if loaded.Port > 0 && loaded.Port <= 65535 {
			inst.Port = loaded.Port
		}
		if strings.TrimSpace(loaded.DataDir) != "" {
			inst.DataDir = strings.TrimSpace(loaded.DataDir)
		}
		inst.AutoStart = loaded.AutoStart
		inst.ProxyBackend = loaded.ProxyBackend
		loaded.Instances = []InstanceProfile{inst}
		loaded.ActiveID = inst.ID
	}

	// Normalize every instance.
	for i := range loaded.Instances {
		inst := &loaded.Instances[i]
		if strings.TrimSpace(inst.ID) == "" {
			inst.ID = fmt.Sprintf("inst-%d", i+1)
		}
		if strings.TrimSpace(inst.Name) == "" {
			inst.Name = inst.ID
		}
		if inst.Port <= 0 || inst.Port > 65535 {
			inst.Port = defaultPort + i
		}
		if strings.TrimSpace(inst.DataDir) == "" {
			if inst.ID == "default" {
				inst.DataDir = filepath.Join(appBaseDir(), "data")
			} else {
				inst.DataDir = filepath.Join(appBaseDir(), "instances", inst.ID)
			}
		}
	}

	// Clear legacy fields so future saves stay clean.
	loaded.Port = 0
	loaded.AutoStart = false
	loaded.ProxyBackend = false
	loaded.CurrentVersion = ""
	loaded.DataDir = ""

	if !hasInstance(loaded.Instances, loaded.ActiveID) {
		loaded.ActiveID = loaded.Instances[0].ID
	}
	// Filter OpenTabs to valid instance IDs only.
	var validTabs []string
	for _, id := range loaded.OpenTabs {
		if hasInstance(loaded.Instances, id) {
			validTabs = append(validTabs, id)
		}
	}
	loaded.OpenTabs = validTabs
	if loaded.ActiveTab != "home" && !hasInstance(loaded.Instances, loaded.ActiveTab) {
		loaded.ActiveTab = "home"
	}
	return loaded
}

func hasInstance(list []InstanceProfile, id string) bool {
	for _, p := range list {
		if p.ID == id {
			return true
		}
	}
	return false
}

func findInstance(cfg LauncherConfig, id string) (InstanceProfile, int) {
	for i, p := range cfg.Instances {
		if p.ID == id {
			return p, i
		}
	}
	if len(cfg.Instances) > 0 {
		return cfg.Instances[0], 0
	}
	return defaultInstance(), -1
}

func saveConfig(cfg LauncherConfig) error {
	p := configPath()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, data, 0o644)
}

func openDirectory(path string) error {
	p := strings.TrimSpace(path)
	if p == "" {
		return fmt.Errorf("empty directory path")
	}
	if err := os.MkdirAll(p, 0o755); err != nil {
		return err
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer", p)
	case "darwin":
		cmd = exec.Command("open", p)
	default:
		cmd = exec.Command("xdg-open", p)
	}
	return cmd.Start()
}
