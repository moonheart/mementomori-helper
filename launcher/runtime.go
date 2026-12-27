package main

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"golang.org/x/text/encoding/simplifiedchinese"
)

const maxLogLines = 500

type RuntimeState struct {
	Phase         string // "stopped" | "starting" | "running" | "error"
	Port          int
	PreferredPort int
	PortFallback  bool
	URL           string
	Version       string
	PID           int
	Message       string
}

type logEntry struct {
	ID   uint64
	Text string
}

type ProcessManager struct {
	mu          sync.Mutex
	cmd         *exec.Cmd
	stopping    bool
	nextID      uint64
	logs        []logEntry
	onLog       func([]logEntry)
	onStatus    func(RuntimeState)
	onCrashExit func(error)
}

func NewProcessManager(onLog func([]logEntry), onStatus func(RuntimeState), onCrashExit func(error)) *ProcessManager {
	return &ProcessManager{
		onLog:       onLog,
		onStatus:    onStatus,
		onCrashExit: onCrashExit,
	}
}

func (pm *ProcessManager) pushLog(line string) {
	pm.mu.Lock()
	pm.nextID++
	if len(pm.logs) >= maxLogLines {
		pm.logs = append([]logEntry(nil), pm.logs[1:]...)
	}
	pm.logs = append(pm.logs, logEntry{ID: pm.nextID, Text: line})
	snap := append([]logEntry(nil), pm.logs...)
	pm.mu.Unlock()
	if pm.onLog != nil {
		pm.onLog(snap)
	}
}

func (pm *ProcessManager) ClearLogs() {
	pm.mu.Lock()
	pm.logs = nil
	pm.mu.Unlock()
	if pm.onLog != nil {
		pm.onLog(nil)
	}
}

func (pm *ProcessManager) Start(inst InstanceProfile, proxy string) (RuntimeState, error) {
	safeVer, err := sanitizeVersionName(inst.Version)
	if err != nil {
		return RuntimeState{}, err
	}
	versionDir := filepath.Join(versionsDir(), safeVer)
	exe, kind := findExeInDir(versionDir)
	if exe == "" {
		return RuntimeState{}, fmt.Errorf("版本 %s 未安装或缺少可执行文件", safeVer)
	}
	exeName := filepath.Base(exe)

	pm.Stop()

	preferredPort := inst.Port
	if preferredPort <= 0 || preferredPort > 65535 {
		preferredPort = defaultPort
	}
	port := pickFreePort(preferredPort)
	portFallback := port != preferredPort
	dataDir := strings.TrimSpace(inst.DataDir)
	if dataDir == "" {
		dataDir = filepath.Join(appBaseDir(), "data")
	}
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return RuntimeState{}, fmt.Errorf("创建数据目录失败: %w", err)
	}
	urlStr := fmt.Sprintf("http://127.0.0.1:%d", port)
	pm.onStatus(RuntimeState{
		Phase:         "starting",
		Port:          port,
		PreferredPort: preferredPort,
		PortFallback:  portFallback,
		URL:           urlStr,
		Version:       safeVer,
		Message:       fmt.Sprintf("正在启动 %s（端口 %d）...", safeVer, port),
	})
	if portFallback {
		pm.pushLog(fmt.Sprintf("[LAUNCHER] 首选端口 %d 已被占用，已自动切换至 %d", preferredPort, port))
	}

	prepareExecutable(exe)
	cmd := exec.Command(exe, "--contentRoot", versionDir)
	cmd.Dir = dataDir
	env := append(os.Environ(),
		"ASPNETCORE_URLS="+urlStr,
		"ASPNETCORE_CONTENTROOT="+versionDir,
		"Game__AutoRequestDelay=500",
	)
	if inst.ProxyBackend && strings.TrimSpace(proxy) != "" {
		p := strings.TrimSpace(proxy)
		env = append(env,
			"HTTP_PROXY="+p,
			"HTTPS_PROXY="+p,
			"ALL_PROXY="+p,
			"NO_PROXY=127.0.0.1,localhost",
		)
	}
	cmd.Env = env
	hideConsoleWindow(cmd)

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return RuntimeState{}, err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return RuntimeState{}, err
	}
	if err := cmd.Start(); err != nil {
		return RuntimeState{}, fmt.Errorf("启动失败: %w", err)
	}

	pid := cmd.Process.Pid
	attachChildToJob(pid)
	pm.mu.Lock()
	pm.cmd = cmd
	pm.stopping = false
	pm.mu.Unlock()

	go pm.readPipe(stdout, "OUT")
	go pm.readPipe(stderr, "ERR")

	exited := make(chan error, 1)
	ready := make(chan struct{})
	go func() {
		err := cmd.Wait()
		pm.mu.Lock()
		wasOurs := pm.cmd == cmd
		wasStopping := pm.stopping
		if wasOurs {
			pm.cmd = nil
		}
		pm.mu.Unlock()
		select {
		case <-ready:
			// Crashed AFTER becoming ready!
			if wasOurs && !wasStopping {
				pm.pushLog(fmt.Sprintf("[LAUNCHER] %s 异常退出: %v", exeName, err))
				pm.onStatus(RuntimeState{Phase: "error", Version: safeVer, Message: fmt.Sprintf("Exited: %v", err)})
				if pm.onCrashExit != nil {
					pm.onCrashExit(err)
				}
			}
		default:
			exited <- err
		}
	}()

	pm.pushLog(fmt.Sprintf("[LAUNCHER] 已启动 %s (%s) %s (PID %d) %s, data_dir=%s", exeName, kind, safeVer, pid, urlStr, dataDir))

	client := &http.Client{
		Transport: &http.Transport{Proxy: nil},
		Timeout:   3 * time.Second,
	}
	deadline := time.Now().Add(5 * time.Minute)
	for {
		select {
		case werr := <-exited:
			err := fmt.Errorf("%s 提前退出: %v", exeName, werr)
			pm.pushLog("[LAUNCHER] " + err.Error())
			pm.onStatus(RuntimeState{Phase: "error", Version: safeVer, Message: err.Error()})
			return RuntimeState{}, err
		default:
		}
		pm.mu.Lock()
		stillOurs := pm.cmd == cmd
		pm.mu.Unlock()
		if !stillOurs {
			return RuntimeState{}, fmt.Errorf("服务在启动期间被停止")
		}

		if resp, rerr := client.Get(urlStr); rerr == nil {
			resp.Body.Close()
			if resp.StatusCode < 500 {
				close(ready)
				state := RuntimeState{
					Phase:         "running",
					Port:          port,
					PreferredPort: preferredPort,
					PortFallback:  portFallback,
					URL:           urlStr,
					Version:       safeVer,
					PID:           pid,
					Message:       "运行中",
				}
				pm.pushLog("[LAUNCHER] 服务已就绪: " + urlStr)
				pm.onStatus(state)
				return state, nil
			}
		}

		if time.Now().After(deadline) {
			pm.Stop()
			err := fmt.Errorf("等待服务就绪超时")
			pm.onStatus(RuntimeState{Phase: "error", Version: safeVer, Message: err.Error()})
			return RuntimeState{}, err
		}
		time.Sleep(800 * time.Millisecond)
	}
}

func (pm *ProcessManager) Stop() {
	pm.mu.Lock()
	cmd := pm.cmd
	pm.cmd = nil
	pm.stopping = true
	pm.mu.Unlock()
	if cmd != nil && cmd.Process != nil {
		_ = cmd.Process.Kill()
		pm.pushLog("[LAUNCHER] 已停止 MementoMori.Api")
	}
	if pm.onStatus != nil {
		pm.onStatus(RuntimeState{Phase: "stopped", Message: "已停止"})
	}
}

func (pm *ProcessManager) readPipe(r io.ReadCloser, tag string) {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)
	for scanner.Scan() {
		pm.pushLog(fmt.Sprintf("[%s] %s", tag, decodeLogLine(scanner.Bytes())))
	}
}

// decodeLogLine handles UTF-8 output as well as GBK/GB18030 bytes emitted by
// .NET console apps on Chinese Windows when stdout is redirected.
func decodeLogLine(raw []byte) string {
	if utf8.Valid(raw) {
		return string(raw)
	}
	if decoded, err := simplifiedchinese.GB18030.NewDecoder().Bytes(raw); err == nil {
		return string(decoded)
	}
	return string(raw)
}

func pickFreePort(preferred int) int {
	if preferred <= 0 || preferred > 65535 {
		preferred = defaultPort
	}
	for port := preferred; port < preferred+50 && port <= 65535; port++ {
		addr := fmt.Sprintf("127.0.0.1:%d", port)
		if conn, err := net.DialTimeout("tcp", addr, 80*time.Millisecond); err == nil {
			conn.Close()
			continue
		}
		if ln, err := net.Listen("tcp", addr); err == nil {
			ln.Close()
			return port
		}
	}
	if ln, err := net.Listen("tcp", "127.0.0.1:0"); err == nil {
		port := ln.Addr().(*net.TCPAddr).Port
		ln.Close()
		return port
	}
	return preferred
}
