package main

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"
)

const launcherVersion = "0.1.0"

type ReleaseInfo struct {
	Tag         string `json:"tag_name"`
	Name        string `json:"name"`
	Prerelease  bool   `json:"prerelease"`
	PublishedAt string `json:"published_at"`
	AssetName   string
	DownloadURL string
	Size        int64
	Kind        string // "v2" or "v1"
}

type DownloadState struct {
	Phase      string // "idle" | "downloading" | "extracting" | "done" | "cancelled" | "error"
	Version    string
	Downloaded int64
	Total      int64
	Message    string
}

type ConnectivityResult struct {
	OK        bool
	LatencyMS int64
	Message   string
}

type LauncherUpdateInfo struct {
	Checked    bool
	HasUpdate  bool
	LatestTag  string
	ReleaseURL string
	Message    string
	// Kind classifies Message for display-time localization in the UI:
	// "found" | "latest" | "none" | "failed" | "http"; empty uses Message as-is.
	Kind       string
	HTTPStatus int
}

type ghRelease struct {
	TagName     string    `json:"tag_name"`
	Name        string    `json:"name"`
	HTMLURL     string    `json:"html_url"`
	Prerelease  bool      `json:"prerelease"`
	PublishedAt string    `json:"published_at"`
	Assets      []ghAsset `json:"assets"`
}

type ghAsset struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
	Size               int64  `json:"size"`
}

func normalizeRepo(repo string) (string, error) {
	trimmed := strings.Trim(strings.TrimSpace(repo), "/")
	if trimmed == "" {
		return defaultRepo, nil
	}
	parts := strings.Split(trimmed, "/")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", fmt.Errorf("仓库格式必须为 owner/repo")
	}
	return trimmed, nil
}

func sanitizeVersionName(version string) (string, error) {
	v := strings.TrimSpace(version)
	if v == "" || strings.Contains(v, "/") || strings.Contains(v, `\`) || strings.Contains(v, "..") {
		return "", fmt.Errorf("无效的版本名: %s", version)
	}
	return v, nil
}

func applyMirror(rawURL, mirror string) string {
	m := strings.TrimSpace(mirror)
	if m == "" {
		return rawURL
	}
	if !strings.HasSuffix(m, "/") {
		m += "/"
	}
	return m + rawURL
}

func buildHTTPClient(proxyStr string, timeout time.Duration) (*http.Client, error) {
	tr := http.DefaultTransport.(*http.Transport).Clone()
	p := strings.TrimSpace(proxyStr)
	if p != "" {
		u, err := url.Parse(p)
		if err != nil {
			return nil, fmt.Errorf("无效的代理地址 %q: %w", p, err)
		}
		tr.Proxy = http.ProxyURL(u)
	} else {
		tr.Proxy = nil
	}
	return &http.Client{
		Transport: tr,
		Timeout:   timeout,
	}, nil
}

func listInstalledVersions() []string {
	entries, err := os.ReadDir(versionsDir())
	if err != nil {
		return nil
	}
	var out []string
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if exe, _ := findExeInDir(filepath.Join(versionsDir(), e.Name())); exe != "" {
			out = append(out, e.Name())
		}
	}
	slices.Sort(out)
	slices.Reverse(out)
	return out
}

func deleteVersion(version string) error {
	safe, err := sanitizeVersionName(version)
	if err != nil {
		return err
	}
	return os.RemoveAll(filepath.Join(versionsDir(), safe))
}

func compareSemver(a, b string) int {
	parse := func(s string) [3]int {
		s = strings.TrimPrefix(strings.TrimPrefix(strings.TrimSpace(s), "launcher-"), "v")
		if idx := strings.IndexAny(s, "-+"); idx >= 0 {
			s = s[:idx]
		}
		parts := strings.Split(s, ".")
		var out [3]int
		for i := 0; i < 3 && i < len(parts); i++ {
			n, _ := strconv.Atoi(parts[i])
			out[i] = n
		}
		return out
	}
	pa, pb := parse(a), parse(b)
	for i := 0; i < 3; i++ {
		if pa[i] < pb[i] {
			return -1
		}
		if pa[i] > pb[i] {
			return 1
		}
	}
	return 0
}

func applyAuthHeader(req *http.Request, token string) {
	if t := strings.TrimSpace(token); t != "" {
		req.Header.Set("Authorization", "Bearer "+t)
	}
}

func checkLauncherUpdate(repo, mirror, proxy, token string) LauncherUpdateInfo {
	normRepo, err := normalizeRepo(repo)
	if err != nil {
		return LauncherUpdateInfo{Checked: true, Kind: "failed", Message: err.Error()}
	}
	apiURL := applyMirror(fmt.Sprintf("https://api.github.com/repos/%s/releases?per_page=30", normRepo), mirror)
	client, err := buildHTTPClient(proxy, 15*time.Second)
	if err != nil {
		return LauncherUpdateInfo{Checked: true, Kind: "failed", Message: err.Error()}
	}
	req, err := http.NewRequest(http.MethodGet, apiURL, nil)
	if err != nil {
		return LauncherUpdateInfo{Checked: true, Kind: "failed", Message: err.Error()}
	}
	req.Header.Set("User-Agent", "Helper-Launcher/"+launcherVersion)
	req.Header.Set("Accept", "application/vnd.github+json")
	applyAuthHeader(req, token)
	resp, err := client.Do(req)
	if err != nil {
		return LauncherUpdateInfo{Checked: true, Kind: "failed", Message: err.Error()}
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return LauncherUpdateInfo{Checked: true, Kind: "http", HTTPStatus: resp.StatusCode}
	}
	var raw []ghRelease
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return LauncherUpdateInfo{Checked: true, Kind: "failed", Message: err.Error()}
	}
	for _, r := range raw {
		if strings.HasPrefix(r.TagName, "launcher-v") {
			if compareSemver(r.TagName, launcherVersion) > 0 {
				return LauncherUpdateInfo{
					Checked:    true,
					HasUpdate:  true,
					LatestTag:  r.TagName,
					ReleaseURL: r.HTMLURL,
					Kind:       "found",
				}
			}
			return LauncherUpdateInfo{
				Checked:   true,
				LatestTag: r.TagName,
				Kind:      "latest",
			}
		}
	}
	return LauncherUpdateInfo{
		Checked: true,
		Kind:    "none",
	}
}

func fetchReleases(repo, mirror, proxy, token string) ([]ReleaseInfo, error) {
	normRepo, err := normalizeRepo(repo)
	if err != nil {
		return nil, err
	}
	apiURL := applyMirror(fmt.Sprintf("https://api.github.com/repos/%s/releases?per_page=30", normRepo), mirror)
	client, err := buildHTTPClient(proxy, 20*time.Second)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequest(http.MethodGet, apiURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Helper-Launcher/"+launcherVersion)
	req.Header.Set("Accept", "application/vnd.github+json")
	applyAuthHeader(req, token)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("GitHub API 返回 HTTP %d", resp.StatusCode)
	}
	var raw []ghRelease
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}

	rid := currentRID()
	wantV2Zip := fmt.Sprintf("MementoMori-%s.zip", rid)
	wantV2Tar := fmt.Sprintf("MementoMori-%s.tar.gz", rid)
	wantV1Zip := fmt.Sprintf("publish-%s.zip", rid)

	var out []ReleaseInfo
	seen := make(map[string]bool)
	appendIfMatch := func(r ghRelease) {
		if seen[r.TagName] || strings.HasPrefix(r.TagName, "launcher-") {
			return
		}
		for _, a := range r.Assets {
			kind := ""
			switch a.Name {
			case wantV2Zip, wantV2Tar:
				kind = "v2"
			case wantV1Zip:
				kind = "v1"
			}
			if kind != "" {
				seen[r.TagName] = true
				out = append(out, ReleaseInfo{
					Tag:         r.TagName,
					Name:        r.Name,
					Prerelease:  r.Prerelease,
					PublishedAt: r.PublishedAt,
					AssetName:   a.Name,
					DownloadURL: a.BrowserDownloadURL,
					Size:        a.Size,
					Kind:        kind,
				})
				return
			}
		}
	}

	for _, r := range raw {
		appendIfMatch(r)
	}

	// Best-effort fetch of the rolling `dev` prerelease if it wasn't in the first 30.
	if !seen["dev"] {
		devURL := applyMirror(fmt.Sprintf("https://api.github.com/repos/%s/releases/tags/dev", normRepo), mirror)
		if dreq, derr := http.NewRequest(http.MethodGet, devURL, nil); derr == nil {
			dreq.Header.Set("User-Agent", "Helper-Launcher/"+launcherVersion)
			dreq.Header.Set("Accept", "application/vnd.github+json")
			applyAuthHeader(dreq, token)
			if dresp, derr := client.Do(dreq); derr == nil {
				if dresp.StatusCode >= 200 && dresp.StatusCode < 300 {
					var devRel ghRelease
					if json.NewDecoder(dresp.Body).Decode(&devRel) == nil {
						appendIfMatch(devRel)
					}
				}
				dresp.Body.Close()
			}
		}
	}

	return out, nil
}

func testConnectivity(repo, mirror, proxy, token string) ConnectivityResult {
	start := time.Now()
	normRepo, err := normalizeRepo(repo)
	if err != nil {
		return ConnectivityResult{OK: false, Message: err.Error()}
	}
	apiURL := applyMirror(fmt.Sprintf("https://api.github.com/repos/%s/releases?per_page=1", normRepo), mirror)
	client, err := buildHTTPClient(proxy, 12*time.Second)
	if err != nil {
		return ConnectivityResult{OK: false, Message: err.Error()}
	}
	req, err := http.NewRequest(http.MethodGet, apiURL, nil)
	if err != nil {
		return ConnectivityResult{OK: false, Message: err.Error()}
	}
	req.Header.Set("User-Agent", "Helper-Launcher/"+launcherVersion)
	applyAuthHeader(req, token)
	resp, err := client.Do(req)
	ms := time.Since(start).Milliseconds()
	if err != nil {
		return ConnectivityResult{OK: false, LatencyMS: ms, Message: err.Error()}
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return ConnectivityResult{OK: true, LatencyMS: ms, Message: fmt.Sprintf("HTTP %d (%d ms)", resp.StatusCode, ms)}
	}
	return ConnectivityResult{OK: false, LatencyMS: ms, Message: fmt.Sprintf("HTTP %d", resp.StatusCode)}
}

func installRelease(ctx context.Context, rel ReleaseInfo, mirror, proxy string, onProgress func(DownloadState)) (string, error) {
	safeVer, err := sanitizeVersionName(rel.Tag)
	if err != nil {
		return "", err
	}
	finalURL := applyMirror(rel.DownloadURL, mirror)
	onProgress(DownloadState{
		Phase:   "downloading",
		Version: safeVer,
		Message: fmt.Sprintf("正在下载 %s...", rel.AssetName),
	})

	if err := os.MkdirAll(tmpDir(), 0o755); err != nil {
		return "", err
	}
	archivePath := filepath.Join(tmpDir(), rel.AssetName)
	defer os.Remove(archivePath)

	client, err := buildHTTPClient(proxy, 10*time.Minute)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, finalURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "Helper-Launcher/"+launcherVersion)
	resp, err := client.Do(req)
	if err != nil {
		if errors.Is(err, context.Canceled) {
			return "", context.Canceled
		}
		return "", fmt.Errorf("下载失败: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("下载返回 HTTP %d", resp.StatusCode)
	}

	outFile, err := os.Create(archivePath)
	if err != nil {
		return "", err
	}
	buf := make([]byte, 64*1024)
	var downloaded int64
	total := resp.ContentLength
	lastEmit := time.Now()
	for {
		if err := ctx.Err(); err != nil {
			outFile.Close()
			return "", err
		}
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := outFile.Write(buf[:n]); werr != nil {
				outFile.Close()
				return "", werr
			}
			downloaded += int64(n)
			if time.Since(lastEmit) >= 120*time.Millisecond {
				onProgress(DownloadState{
					Phase:      "downloading",
					Version:    safeVer,
					Downloaded: downloaded,
					Total:      total,
					Message:    fmt.Sprintf("正在下载 %s...", rel.AssetName),
				})
				lastEmit = time.Now()
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			outFile.Close()
			if errors.Is(rerr, context.Canceled) || ctx.Err() != nil {
				return "", context.Canceled
			}
			return "", fmt.Errorf("网络读取错误: %w", rerr)
		}
	}
	outFile.Close()

	onProgress(DownloadState{
		Phase:      "extracting",
		Version:    safeVer,
		Downloaded: downloaded,
		Total:      max(total, downloaded),
		Message:    fmt.Sprintf("正在解压 %s...", rel.AssetName),
	})

	extractDir := filepath.Join(tmpDir(), "extract-"+safeVer)
	_ = os.RemoveAll(extractDir)
	if err := os.MkdirAll(extractDir, 0o755); err != nil {
		return "", err
	}
	defer os.RemoveAll(extractDir)

	switch {
	case strings.HasSuffix(rel.AssetName, ".zip"):
		err = extractZip(archivePath, extractDir)
	case strings.HasSuffix(rel.AssetName, ".tar.gz"), strings.HasSuffix(rel.AssetName, ".tgz"):
		err = extractTarGz(archivePath, extractDir)
	default:
		err = fmt.Errorf("不支持的压缩格式: %s", rel.AssetName)
	}
	if err != nil {
		return "", err
	}

	sourceRoot := findSingleRootDir(extractDir)
	targetDir := filepath.Join(versionsDir(), safeVer)
	if err := os.MkdirAll(versionsDir(), 0o755); err != nil {
		return "", err
	}
	if err := os.RemoveAll(targetDir); err != nil {
		return "", err
	}
	if err := os.Rename(sourceRoot, targetDir); err != nil {
		return "", fmt.Errorf("移动版本目录失败: %w", err)
	}

	exe, _ := findExeInDir(targetDir)
	if exe == "" {
		return "", fmt.Errorf("解压结果中未找到 MementoMori.Api 或 MementoMori.WebUI")
	}
	prepareExecutable(exe)

	onProgress(DownloadState{
		Phase:      "done",
		Version:    safeVer,
		Downloaded: downloaded,
		Total:      max(total, downloaded),
		Message:    fmt.Sprintf("已安装 %s", safeVer),
	})
	return safeVer, nil
}

func extractZip(archivePath, dest string) error {
	r, err := zip.OpenReader(archivePath)
	if err != nil {
		return err
	}
	defer r.Close()
	for _, f := range r.File {
		target := filepath.Join(dest, f.Name)
		if !strings.HasPrefix(filepath.Clean(target), filepath.Clean(dest)+string(os.PathSeparator)) {
			continue
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, f.Mode())
		if err != nil {
			rc.Close()
			return err
		}
		_, err = io.Copy(out, rc)
		rc.Close()
		out.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func extractTarGz(archivePath, dest string) error {
	f, err := os.Open(archivePath)
	if err != nil {
		return err
	}
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil {
		return err
	}
	defer gz.Close()
	tr := tar.NewReader(gz)
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		target := filepath.Join(dest, hdr.Name)
		if !strings.HasPrefix(filepath.Clean(target), filepath.Clean(dest)+string(os.PathSeparator)) {
			continue
		}
		switch hdr.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return err
			}
			out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, os.FileMode(hdr.Mode))
			if err != nil {
				return err
			}
			_, err = io.Copy(out, tr)
			out.Close()
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func findSingleRootDir(dir string) string {
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || !entries[0].IsDir() {
		return dir
	}
	return filepath.Join(dir, entries[0].Name())
}

func prepareExecutable(exe string) {
	if runtime.GOOS != "windows" {
		_ = os.Chmod(exe, 0o755)
	}
	if runtime.GOOS == "darwin" {
		_ = exec.Command("xattr", "-d", "com.apple.quarantine", exe).Run()
	}
}
