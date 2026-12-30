package main

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/desktop"
	"github.com/nsgo-dev/nsgo/ui"
)

//go:embed assets/icon.png
var appIconPNG []byte

func main() {
	if !acquireSingleInstance() {
		return
	}
	defer releaseSingleInstance()
	nsgo.Run(App)
}

type launcherApp struct {
	scope           *core.Scope
	pmMu            sync.Mutex
	managers        map[string]*ProcessManager
	webRefs         map[string]*core.Ref
	restartCounts   map[string]int
	config          *core.Signal[LauncherConfig]
	runtimeStates   *core.Signal[map[string]RuntimeState]
	logsByInst      *core.Signal[map[string][]logEntry]
	downloadState   *core.Signal[DownloadState]
	installed       *core.Signal[[]string]
	releases        *core.Signal[[]ReleaseInfo]
	loadingReleases *core.Signal[bool]
	errorMsg        *core.Signal[string]
	loginAtStartup  *core.Signal[bool]
	launcherUpdate  *core.Signal[LauncherUpdateInfo]
	checkingUpdate  *core.Signal[bool]
	openTabs        *core.Signal[[]string]
	activeTab       *core.Signal[string]
	homeSection     *core.Signal[string] // "overview" | "general" | "instances" | "network" | "versions" | "logs"

	dlMu     sync.Mutex
	dlCancel context.CancelFunc
}

func App(app *core.Scope) {
	desktop.SetShutdownMode(app, desktop.ShutdownOnExplicit)

	cfg := loadConfig()
	initialTabs := slices.Clone(cfg.OpenTabs)
	initialActiveTab := cfg.ActiveTab
	if initialActiveTab == "" {
		initialActiveTab = "home"
	}
	la := &launcherApp{
		scope:         app,
		managers:      make(map[string]*ProcessManager),
		webRefs:       make(map[string]*core.Ref),
		restartCounts: make(map[string]int),
		config: core.NewSignalFunc(app, cfg, func(a, b LauncherConfig) bool {
			return a.Language == b.Language &&
				a.DisplayMode == b.DisplayMode &&
				a.Repo == b.Repo &&
				a.Channel == b.Channel &&
				a.Mirror == b.Mirror &&
				a.Proxy == b.Proxy &&
				a.GitHubToken == b.GitHubToken &&
				a.ActiveID == b.ActiveID &&
				a.ActiveTab == b.ActiveTab &&
				slices.Equal(a.OpenTabs, b.OpenTabs) &&
				slices.Equal(a.Instances, b.Instances)
		}),
		runtimeStates: core.NewSignalFunc(app, make(map[string]RuntimeState), func(a, b map[string]RuntimeState) bool {
			return maps.Equal(a, b)
		}),
		logsByInst: core.NewSignalFunc(app, make(map[string][]logEntry), func(a, b map[string][]logEntry) bool {
			return false
		}),
		downloadState:   core.NewSignal(app, DownloadState{Phase: "idle"}),
		installed:       core.NewSignalFunc(app, listInstalledVersions(), slices.Equal),
		releases:        core.NewSignalFunc(app, []ReleaseInfo(nil), slices.Equal),
		loadingReleases: core.NewSignal(app, false),
		errorMsg:        core.NewSignal(app, ""),
		loginAtStartup:  core.NewSignal(app, false),
		launcherUpdate:  core.NewSignal(app, LauncherUpdateInfo{Message: "v" + launcherVersion}),
		checkingUpdate:  core.NewSignal(app, false),
		openTabs:        core.NewSignalFunc(app, initialTabs, slices.Equal),
		activeTab:       core.NewSignal(app, initialActiveTab),
		homeSection:     core.NewSignal(app, "overview"),
	}
	app.Cleanup(func() {
		la.cancelDownload()
		la.stopAll()
	})

	desktop.LaunchAtLogin(app, func(on bool) { la.loginAtStartup.Set(on) })

	mainGuarded := false
	openMain := func() {
		w := desktop.OpenWindow(app, desktop.WindowOptions{
			Title:          "Helper Launcher",
			Key:            "main",
			Width:          1200,
			Height:         800,
			TitleBar:       desktop.TitleBarHidden,
			TitleBarHeight: 42,
		}, la.mainView)
		// Closing the main window hides it to the tray instead of destroying
		// it: the tray icon is owned by this window on Windows, so destroying
		// it would remove the icon and strand a windowless process.
		if w != nil && !mainGuarded {
			mainGuarded = true
			win := w
			win.OnClosing(app, func(c *core.WindowClosing) {
				c.Cancel()
				win.Hide()
			})
		}
	}
	openHomeSection := func(section string) {
		la.activeTab.Set("home")
		la.homeSection.Set(section)
		openMain()
	}

	openUI := func() {
		active := la.activeInstance()
		rt := la.stateOf(active.ID)
		if la.config.Get().DisplayMode == "browser" && rt.URL != "" {
			app.OpenURL(rt.URL, nil)
			return
		}
		openMain()
	}

	// Open the main window before creating the tray: the tray mount item is
	// delivered to existing windows, so creating the tray first can lose it.
	openMain()

	tray := desktop.NewTray(app, desktop.TrayOptions{
		Tooltip: "Helper Launcher",
		Icon:    appIconPNG,
		OnClick: openUI,
		Menu: func() []desktop.MenuItem {
			c := la.config.Get()
			s := la.s()
			openLabel := s.ShowMainWindow
			if c.DisplayMode == "browser" {
				openLabel = s.OpenInBrowser
			}
			items := []desktop.MenuItem{
				{Label: openLabel, OnSelect: openUI},
				{Separator: true},
			}
			for _, inst := range c.Instances {
				id := inst.ID
				rt := la.stateOf(id)
				prefix := "○ "
				suffix := ""
				if rt.Phase == "running" {
					prefix = "● "
					suffix = fmt.Sprintf(" (:%d)", rt.Port)
				} else if rt.Phase == "starting" {
					prefix = "◐ "
				}
				instCopy := inst
				items = append(items, desktop.MenuItem{
					Label: prefix + inst.Name + suffix,
					OnSelect: func() {
						if rt.Phase == "running" {
							if la.config.Get().DisplayMode == "browser" {
								la.setActive(id)
								app.OpenURL(rt.URL, nil)
							} else {
								la.openInstanceTab(id)
								openMain()
							}
						} else if instCopy.Version != "" {
							la.openInstanceTab(id)
							la.startInstance(id)
							openMain()
						} else {
							openHomeSection("versions")
						}
					},
				})
			}
			items = append(items,
				desktop.MenuItem{Separator: true},
				desktop.MenuItem{Label: s.StopAll, OnSelect: func() { go la.stopAll() }},
				desktop.MenuItem{Separator: true},
				desktop.MenuItem{Label: s.ModeWebView, Checked: c.DisplayMode == "webview", OnSelect: func() {
					la.switchDisplayMode("webview", openMain)
				}},
				desktop.MenuItem{Label: s.ModeBrowser, Checked: c.DisplayMode == "browser", OnSelect: func() {
					la.switchDisplayMode("browser", openMain)
				}},
				desktop.MenuItem{Separator: true},
				desktop.MenuItem{Label: s.OpenSettings, OnSelect: func() { openHomeSection("general") }},
				desktop.MenuItem{Label: s.ViewLogs, OnSelect: func() { openHomeSection("logs") }},
				desktop.MenuItem{Label: s.OpenDataDir, OnSelect: func() { _ = openDirectory(la.activeInstance().DataDir) }},
				desktop.MenuItem{Separator: true},
				// No MenuQuit role: the framework fills its label from the system
				// locale (e.g. 退出 on zh systems) even over an explicit English
				// "Quit", so localize ourselves and request quit directly.
				desktop.MenuItem{Label: s.Quit, OnSelect: func() { desktop.RequestQuit(app) }},
			)
			return items
		},
	})
	// Re-send the tray config now that the main window exists, so the icon
	// is applied to it even if the initial mount raced window creation.
	tray.SetIcon(appIconPNG, false)

	// Silent launcher update + releases check in background.
	go func() {
		info := checkLauncherUpdate(cfg.Repo, cfg.Mirror, cfg.Proxy, cfg.GitHubToken)
		app.Post(func() { la.launcherUpdate.Set(info) })
		if list, err := fetchReleases(cfg.Repo, cfg.Mirror, cfg.Proxy, cfg.GitHubToken); err == nil {
			app.Post(func() { la.releases.Set(list) })
		}
	}()

	insts := la.installed.Get()
	if len(insts) > 0 {
		updated := false
		for i := range cfg.Instances {
			if cfg.Instances[i].Version == "" {
				cfg.Instances[i].Version = insts[0]
				updated = true
				break
			}
		}
		if updated {
			la.saveConfig(cfg)
		}
	}

	for _, inst := range cfg.Instances {
		if inst.AutoStart && inst.Version != "" {
			la.startInstance(inst.ID)
		}
	}
}

func (la *launcherApp) s() Strings {
	return stringsFor(resolveLang(la.config.Get().Language, la.scope.Env().Locale()))
}

// launcherUpdateText formats the update-check result in the current UI
// language (the check itself runs in the background and stores raw state).
func (la *launcherApp) launcherUpdateText() string {
	info := la.launcherUpdate.Get()
	s := la.s()
	switch info.Kind {
	case "found":
		return fmt.Sprintf(s.UpdateFoundFmt, info.LatestTag, launcherVersion)
	case "latest":
		return fmt.Sprintf(s.UpdateLatestFmt, launcherVersion)
	case "none":
		return fmt.Sprintf(s.UpdateNoneFmt, launcherVersion)
	case "failed":
		return s.UpdateFailedPre + info.Message
	case "http":
		return fmt.Sprintf(s.UpdateHttpFmt, info.HTTPStatus)
	default:
		return info.Message
	}
}

func statusDotColor(phase string) core.Color {
	switch phase {
	case "running":
		return core.RGB(0x16a34a)
	case "starting":
		return core.RGB(0xd97706)
	default:
		return core.RGB(0x9ca3af)
	}
}

func (la *launcherApp) managerFor(id string) *ProcessManager {
	la.pmMu.Lock()
	defer la.pmMu.Unlock()
	if pm, ok := la.managers[id]; ok {
		return pm
	}
	pm := NewProcessManager(
		func(lines []logEntry) {
			la.scope.Post(func() {
				cur := maps.Clone(la.logsByInst.Get())
				if cur == nil {
					cur = make(map[string][]logEntry)
				}
				cur[id] = lines
				la.logsByInst.Set(cur)
			})
		},
		func(st RuntimeState) {
			la.scope.Post(func() {
				cur := maps.Clone(la.runtimeStates.Get())
				if cur == nil {
					cur = make(map[string]RuntimeState)
				}
				cur[id] = st
				la.runtimeStates.Set(cur)
			})
		},
		func(error) {
			la.scope.Post(func() {
				inst, idx := findInstance(la.config.Get(), id)
				if idx < 0 || !inst.AutoRestart || inst.Version == "" {
					return
				}
				count := la.restartCounts[id]
				if count >= 3 {
					return
				}
				la.restartCounts[id] = count + 1
				delays := []time.Duration{5 * time.Second, 15 * time.Second, 30 * time.Second}
				delay := delays[count]
				go func() {
					time.Sleep(delay)
					la.scope.Post(func() {
						if la.stateOf(id).Phase == "error" {
							la.startInstanceInternal(id, false)
						}
					})
				}()
			})
		},
	)
	la.managers[id] = pm
	return pm
}

func (la *launcherApp) stateOf(id string) RuntimeState {
	if st, ok := la.runtimeStates.Get()[id]; ok {
		return st
	}
	return RuntimeState{Phase: "stopped"}
}

func (la *launcherApp) logsOf(id string) []logEntry {
	return la.logsByInst.Get()[id]
}

func (la *launcherApp) activeInstance() InstanceProfile {
	c := la.config.Get()
	inst, _ := findInstance(c, c.ActiveID)
	return inst
}

func (la *launcherApp) setActive(id string) {
	c := la.config.Get()
	if c.ActiveID == id || !hasInstance(c.Instances, id) {
		return
	}
	c.ActiveID = id
	la.saveConfig(c)
}

func (la *launcherApp) webRefFor(id string) *core.Ref {
	la.pmMu.Lock()
	defer la.pmMu.Unlock()
	if r, ok := la.webRefs[id]; ok {
		return r
	}
	r := &core.Ref{}
	la.webRefs[id] = r
	return r
}

func (la *launcherApp) persistTabs() {
	c := la.config.Get()
	c.OpenTabs = slices.Clone(la.openTabs.Get())
	c.ActiveTab = la.activeTab.Get()
	la.saveConfig(c)
}

func (la *launcherApp) openInstanceTab(id string) {
	if !hasInstance(la.config.Get().Instances, id) {
		return
	}
	tabs := la.openTabs.Get()
	if !slices.Contains(tabs, id) {
		la.openTabs.Set(append(slices.Clone(tabs), id))
	}
	la.activeTab.Set(id)
	la.setActive(id)
	la.persistTabs()
}

func (la *launcherApp) closeInstanceTab(id string) {
	tabs := la.openTabs.Get()
	var next []string
	for _, t := range tabs {
		if t != id {
			next = append(next, t)
		}
	}
	la.openTabs.Set(next)
	if la.activeTab.Get() == id {
		if len(next) > 0 {
			la.activeTab.Set(next[len(next)-1])
		} else {
			la.activeTab.Set("home")
		}
	}
	la.persistTabs()
}

func (la *launcherApp) saveConfig(cfg LauncherConfig) {
	la.config.Set(cfg)
	_ = saveConfig(cfg)
}

func (la *launcherApp) updateInstance(next InstanceProfile) {
	c := la.config.Get()
	insts := slices.Clone(c.Instances)
	for i := range insts {
		if insts[i].ID == next.ID {
			insts[i] = next
			c.Instances = insts
			la.saveConfig(c)
			return
		}
	}
}

func (la *launcherApp) addInstance() InstanceProfile {
	c := la.config.Get()
	id := fmt.Sprintf("inst-%d", time.Now().Unix()%100000)
	maxPort := defaultPort - 1
	for _, p := range c.Instances {
		if p.Port > maxPort {
			maxPort = p.Port
		}
	}
	defVer := ""
	if list := la.installed.Get(); len(list) > 0 {
		defVer = list[0]
	}
	inst := InstanceProfile{
		ID:        id,
		Name:      fmt.Sprintf("Instance %d", len(c.Instances)+1),
		Version:   defVer,
		Port:      maxPort + 1,
		AutoStart: false,
		DataDir:   filepath.Join(appBaseDir(), "instances", id),
	}
	c.Instances = append(slices.Clone(c.Instances), inst)
	c.ActiveID = inst.ID
	la.saveConfig(c)
	return inst
}

func (la *launcherApp) deleteInstance(id string) {
	c := la.config.Get()
	if len(c.Instances) <= 1 {
		la.errorMsg.Set(la.s().KeepOneInstTip)
		return
	}
	la.pmMu.Lock()
	pm := la.managers[id]
	delete(la.managers, id)
	la.pmMu.Unlock()
	if pm != nil {
		go pm.Stop()
	}
	la.closeInstanceTab(id)
	var next []InstanceProfile
	for _, p := range c.Instances {
		if p.ID != id {
			next = append(next, p)
		}
	}
	c.Instances = next
	if c.ActiveID == id {
		c.ActiveID = next[0].ID
	}
	la.saveConfig(c)
}

func (la *launcherApp) stopAll() {
	la.pmMu.Lock()
	list := make([]*ProcessManager, 0, len(la.managers))
	for _, pm := range la.managers {
		list = append(list, pm)
	}
	la.pmMu.Unlock()
	for _, pm := range list {
		pm.Stop()
	}
}

func (la *launcherApp) stopInstance(id string) {
	la.pmMu.Lock()
	pm := la.managers[id]
	la.pmMu.Unlock()
	if pm != nil {
		go pm.Stop()
	}
}

func (la *launcherApp) startAll() {
	for _, inst := range la.config.Get().Instances {
		if inst.Version == "" {
			continue
		}
		ph := la.stateOf(inst.ID).Phase
		if ph != "running" && ph != "starting" {
			la.startInstance(inst.ID)
		}
	}
}

func (la *launcherApp) startInstance(id string) {
	la.startInstanceInternal(id, true)
}

func (la *launcherApp) startInstanceInternal(id string, resetRetries bool) {
	la.errorMsg.Set("")
	if resetRetries {
		la.restartCounts[id] = 0
	}
	c := la.config.Get()
	inst, idx := findInstance(c, id)
	if idx < 0 || inst.Version == "" {
		return
	}
	pm := la.managerFor(inst.ID)
	go func() {
		rt, err := pm.Start(inst, c.Proxy)
		la.scope.Post(func() {
			if err != nil {
				la.errorMsg.Set(err.Error())
				return
			}
			if la.config.Get().DisplayMode == "browser" && la.config.Get().ActiveID == inst.ID && rt.URL != "" {
				la.scope.OpenURL(rt.URL, nil)
			}
		})
	}()
}

func (la *launcherApp) switchDisplayMode(mode string, openMain func()) {
	c := la.config.Get()
	c.DisplayMode = mode
	la.saveConfig(c)
	rt := la.stateOf(c.ActiveID)
	if mode == "browser" && rt.URL != "" {
		la.scope.OpenURL(rt.URL, nil)
	} else if mode == "webview" {
		openMain()
	}
}

func (la *launcherApp) refreshInstalled() []string {
	list := listInstalledVersions()
	la.installed.Set(list)
	return list
}

func (la *launcherApp) latestBackendUpdate(version string) string {
	if version == "" {
		return ""
	}
	_, kind := findExeInDir(filepath.Join(versionsDir(), version))
	if kind == "" {
		return ""
	}
	for _, r := range la.releases.Get() {
		if r.Kind == kind && r.Tag != version && compareSemver(r.Tag, version) > 0 {
			return r.Tag
		}
	}
	return ""
}

func (la *launcherApp) cleanUnusedVersions() int {
	used := make(map[string]bool)
	for _, inst := range la.config.Get().Instances {
		if inst.Version != "" {
			used[inst.Version] = true
		}
	}
	removed := 0
	for _, ver := range la.installed.Get() {
		if !used[ver] {
			if err := deleteVersion(ver); err == nil {
				removed++
			}
		}
	}
	la.refreshInstalled()
	return removed
}

func (la *launcherApp) checkLauncherUpdate() {
	if la.checkingUpdate.Get() {
		return
	}
	la.checkingUpdate.Set(true)
	c := la.config.Get()
	go func() {
		info := checkLauncherUpdate(c.Repo, c.Mirror, c.Proxy, c.GitHubToken)
		la.scope.Post(func() {
			la.checkingUpdate.Set(false)
			la.launcherUpdate.Set(info)
		})
	}()
}

func (la *launcherApp) refreshReleases() {
	if la.loadingReleases.Get() {
		return
	}
	la.loadingReleases.Set(true)
	la.errorMsg.Set("")
	c := la.config.Get()
	go func() {
		list, err := fetchReleases(c.Repo, c.Mirror, c.Proxy, c.GitHubToken)
		la.scope.Post(func() {
			la.loadingReleases.Set(false)
			if err != nil {
				la.errorMsg.Set(err.Error())
				return
			}
			la.releases.Set(list)
		})
	}()
}

func (la *launcherApp) cancelDownload() {
	la.dlMu.Lock()
	cancel := la.dlCancel
	la.dlCancel = nil
	la.dlMu.Unlock()
	if cancel != nil {
		cancel()
	}
}

func (la *launcherApp) installRelease(rel ReleaseInfo) {
	dl := la.downloadState.Get()
	if dl.Phase == "downloading" || dl.Phase == "extracting" {
		return
	}
	la.errorMsg.Set("")
	c := la.config.Get()
	ctx, cancel := context.WithCancel(context.Background())
	la.dlMu.Lock()
	la.dlCancel = cancel
	la.dlMu.Unlock()

	go func() {
		defer func() {
			cancel()
			la.dlMu.Lock()
			la.dlCancel = nil
			la.dlMu.Unlock()
		}()
		for _, inst := range c.Instances {
			if la.stateOf(inst.ID).Version == rel.Tag && la.stateOf(inst.ID).Phase != "stopped" {
				la.managerFor(inst.ID).Stop()
			}
		}
		ver, err := installRelease(ctx, rel, c.Mirror, c.Proxy, func(st DownloadState) {
			la.scope.Post(func() { la.downloadState.Set(st) })
		})
		la.scope.Post(func() {
			if err != nil {
				if errors.Is(err, context.Canceled) {
					la.downloadState.Set(DownloadState{Phase: "cancelled", Version: rel.Tag, Message: "Cancelled"})
					return
				}
				la.downloadState.Set(DownloadState{Phase: "error", Version: rel.Tag, Message: err.Error()})
				la.errorMsg.Set(err.Error())
				return
			}
			la.refreshInstalled()
			active := la.activeInstance()
			active.Version = ver
			la.updateInstance(active)
		})
	}()
}

func (la *launcherApp) deleteVersion(ver string) {
	for _, inst := range la.config.Get().Instances {
		if la.stateOf(inst.ID).Version == ver && la.stateOf(inst.ID).Phase != "stopped" {
			la.stopInstance(inst.ID)
		}
	}
	if err := deleteVersion(ver); err != nil {
		la.errorMsg.Set(err.Error())
		return
	}
	list := la.refreshInstalled()
	c := la.config.Get()
	insts := slices.Clone(c.Instances)
	changed := false
	for i := range insts {
		if insts[i].Version == ver {
			if len(list) > 0 {
				insts[i].Version = list[0]
			} else {
				insts[i].Version = ""
			}
			changed = true
		}
	}
	if changed {
		c.Instances = insts
		la.saveConfig(c)
	}
}

func formatMB(bytes int64) string {
	if bytes <= 0 {
		return ""
	}
	return fmt.Sprintf("%.1f MB", float64(bytes)/(1024*1024))
}

func (la *launcherApp) mainView(cx *core.Scope) core.Node {
	activeTabBg := func() core.Color {
		if cx.Dark() {
			return core.RGB(0x0a0a0a)
		}
		return core.RGB(0xffffff)
	}
	tabStyle := func(active bool) core.Style {
		if !active {
			return core.Style{}
		}
		return core.Style{
			Background:   activeTabBg(),
			CornerRadius: 8,
		}
	}

	titleBar := core.View{
		Class: "flex-row items-center bg-neutral-100 dark:bg-neutral-900 px-2 gap-1",
		StyleFunc: func() core.Style {
			tb := desktop.TitleBar(cx)
			return core.Style{
				Height:  core.Pt(max(tb.Top, 42)),
				Padding: core.Edges{Left: tb.Left + 8, Right: tb.Right + 8},
			}
		},
		Children: []core.Node{
			// Pinned Home tab
			core.View{
				Class: "flex-row items-center gap-1.5 px-3 py-1.5",
				OnPress: func(core.PressEvent) {
					la.activeTab.Set("home")
					la.persistTabs()
				},
				StyleFunc: func() core.Style {
					return tabStyle(la.activeTab.Get() == "home")
				},
				Children: []core.Node{
					core.Image{Source: core.ImageSource{Data: appIconPNG}, Class: "size-4 rounded"},
					core.Text{Class: "text-xs font-medium text-neutral-900 dark:text-white", ContentFunc: func() string { return la.s().HomeTab }},
				},
			},

			// Open instance tabs
			core.Each(la.openTabs.Get, func(id string) string { return id }, func(_ *core.Scope, item func() string, _ func() int) core.Node {
				return core.View{
					Class: "flex-row items-center gap-1.5 px-3 py-1.5",
					OnPress: func(core.PressEvent) {
						id := item()
						la.activeTab.Set(id)
						la.setActive(id)
						la.persistTabs()
					},
					StyleFunc: func() core.Style {
						return tabStyle(la.activeTab.Get() == item())
					},
					Children: []core.Node{
						core.Text{
							Class:   "text-xs",
							Content: "●",
							StyleFunc: func() core.Style {
								return core.Style{Color: statusDotColor(la.stateOf(item()).Phase)}
							},
						},
						core.Text{
							Class: "text-xs font-medium text-neutral-900 dark:text-white",
							ContentFunc: func() string {
								inst, _ := findInstance(la.config.Get(), item())
								return inst.Name
							},
						},
						core.View{
							Class:   "px-1 rounded",
							OnPress: func(core.PressEvent) { la.closeInstanceTab(item()) },
							Children: []core.Node{
								core.Text{Class: "text-xs text-neutral-400", Content: "×"},
							},
						},
					},
				}
			}),

			// Draggable spacer
			core.View{
				Class:   "flex-1 h-full",
				Desktop: core.DesktopViewProps{WindowDrag: core.WindowDragOn},
			},

			// Reload active WebView tab (mod+r)
			core.Show{
				When: func() bool {
					tab := la.activeTab.Get()
					return tab != "home" && la.stateOf(tab).Phase == "running"
				},
				Then: func(*core.Scope) core.Node {
					return ui.Button{
						Text:     "↻",
						Size:     ui.SizeSmall,
						Variant:  ui.ButtonGhost,
						Shortcut: "mod+r",
						Label:    la.s().ReloadTab,
						OnPress: func() {
							tab := la.activeTab.Get()
							if tab != "home" {
								la.webRefFor(tab).Reload()
							}
						},
					}
				},
			},
		},
	}

	return core.Box("flex-1 bg-white dark:bg-neutral-950",
		titleBar,
		// Pinned Home tab (includes overview, settings, instances, network, versions, logs)
		core.View{
			Class: "flex-1",
			StyleFunc: func() core.Style {
				if la.activeTab.Get() != "home" {
					return core.Style{Display: core.DisplayNone}
				}
				return core.Style{FlexGrow: 1}
			},
			Children: []core.Node{la.homeWorkspace(cx)},
		},
		// Instance tab contents (kept alive so switching tabs never reloads WebView)
		core.Each(la.openTabs.Get, func(id string) string { return id }, func(_ *core.Scope, item func() string, _ func() int) core.Node {
			return core.View{
				Class: "flex-1",
				StyleFunc: func() core.Style {
					if la.activeTab.Get() != item() {
						return core.Style{Display: core.DisplayNone}
					}
					return core.Style{FlexGrow: 1}
				},
				Children: []core.Node{
					core.Show{
						When: func() bool {
							rt := la.stateOf(item())
							return rt.Phase == "running" && rt.URL != ""
						},
						Then: func(*core.Scope) core.Node {
							return core.WebView{
								Ref:                 la.webRefFor(item()),
								Class:               "flex-1",
								BackForwardGestures: true,
								SourceFunc: func() core.WebSource {
									return core.WebSource{Src: la.stateOf(item()).URL}
								},
							}
						},
						Else: func(*core.Scope) core.Node {
							return core.Box("flex-1 items-center justify-center p-8 gap-3",
								core.Text{
									Class: "text-base font-semibold text-neutral-900 dark:text-white",
									ContentFunc: func() string {
										inst, _ := findInstance(la.config.Get(), item())
										rt := la.stateOf(item())
										if rt.Phase == "starting" {
											return inst.Name + " · " + la.s().ServiceStarting
										}
										return inst.Name + " · " + la.s().ServiceStopped
									},
								},
								core.Text{
									Class: "text-xs text-neutral-500",
									ContentFunc: func() string {
										rt := la.stateOf(item())
										if rt.Phase == "starting" {
											if rt.PortFallback {
												return fmt.Sprintf(la.s().PortFallbackFmt, rt.PreferredPort, rt.Port)
											}
											return la.s().FirstStartTip
										}
										return rt.Message
									},
								},
								core.Box("flex-row gap-2",
									core.Show{
										When: func() bool { return la.stateOf(item()).Phase != "starting" },
										Then: func(*core.Scope) core.Node {
											return ui.Button{TextFunc: func() string { return la.s().StartService }, Variant: ui.ButtonPrimary, OnPress: func() {
												la.startInstance(item())
											}}
										},
									},
									ui.Button{TextFunc: func() string { return la.s().ViewLogs }, Variant: ui.ButtonOutline, OnPress: func() {
										la.activeTab.Set("home")
										la.homeSection.Set("logs")
									}},
								),
							)
						},
					},
				},
			}
		}),
	)
}

func (la *launcherApp) homeWorkspace(cx *core.Scope) core.Node {
	c := la.config.Get()
	displayMode := core.NewSignal(cx, c.DisplayMode)
	repo := core.NewSignal(cx, c.Repo)
	channel := core.NewSignal(cx, c.Channel)
	mirror := core.NewSignal(cx, c.Mirror)
	proxy := core.NewSignal(cx, c.Proxy)
	ghToken := core.NewSignal(cx, c.GitHubToken)
	savedNotice := core.NewSignal(cx, "")
	cleanNotice := core.NewSignal(cx, "")
	testResult := core.NewSignal(cx, "")
	testing := core.NewSignal(cx, false)
	clearSaved := func() {
		if savedNotice.Get() != "" {
			savedNotice.Set("")
		}
	}

	saveGlobal := func() {
		r := strings.TrimSpace(repo.Get())
		if r == "" {
			r = defaultRepo
		}
		next := la.config.Get()
		next.DisplayMode = displayMode.Get()
		next.Repo = r
		next.Channel = channel.Get()
		next.Mirror = strings.TrimSpace(mirror.Get())
		next.Proxy = strings.TrimSpace(proxy.Get())
		next.GitHubToken = strings.TrimSpace(ghToken.Get())
		la.saveConfig(next)
		savedNotice.Set(la.s().Saved)
	}

	overviewTab := func(*core.Scope) core.Node {
		return core.Box("gap-4 max-w-2xl w-full",
			core.Show{
				When: func() bool { return la.launcherUpdate.Get().HasUpdate },
				Then: func(*core.Scope) core.Node {
					return core.Box("flex-row items-center justify-between rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950 px-3 py-2",
						core.Text{Class: "text-xs text-blue-700 dark:text-blue-300", ContentFunc: func() string { return la.launcherUpdateText() }},
						ui.Button{TextFunc: func() string { return la.s().OpenDownload }, Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: func() {
							if u := la.launcherUpdate.Get().ReleaseURL; u != "" {
								la.scope.OpenURL(u, nil)
							}
						}},
					)
				},
			},
			core.Show{
				When: func() bool {
					p := la.downloadState.Get().Phase
					return p == "downloading" || p == "extracting"
				},
				Then: func(*core.Scope) core.Node {
					return core.Box("rounded-lg bg-neutral-100 dark:bg-neutral-900 p-4 gap-2",
						core.Text{
							Class: "text-sm font-medium text-neutral-900 dark:text-white",
							ContentFunc: func() string {
								dl := la.downloadState.Get()
								if dl.Total > 0 {
									return fmt.Sprintf(la.s().Installing+" (%d%%)", dl.Version, dl.Downloaded*100/dl.Total)
								}
								return fmt.Sprintf(la.s().Installing, dl.Version)
							},
						},
						ui.Progress{
							LabelFunc: func() string { return la.s().DownloadProg },
							Value: func() float32 {
								dl := la.downloadState.Get()
								if dl.Total <= 0 {
									return 0
								}
								return float32(dl.Downloaded) / float32(dl.Total)
							},
							Indeterminate: func() bool {
								dl := la.downloadState.Get()
								return dl.Phase == "extracting" || dl.Total <= 0
							},
						},
					)
				},
			},
			core.Box("gap-2",
				core.Each(func() []InstanceProfile { return la.config.Get().Instances }, func(p InstanceProfile) string { return p.ID }, func(_ *core.Scope, item func() InstanceProfile, _ func() int) core.Node {
					return core.Box("flex-row items-center justify-between gap-2 rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-3",
						core.Box("gap-0.5 flex-1",
							core.Box("flex-row items-center gap-1.5",
								core.Text{
									Class:   "text-sm",
									Content: "●",
									StyleFunc: func() core.Style {
										return core.Style{Color: statusDotColor(la.stateOf(item().ID).Phase)}
									},
								},
								core.Text{
									Class: "text-sm font-medium text-neutral-900 dark:text-white",
									ContentFunc: func() string {
										p := item()
										if la.config.Get().ActiveID == p.ID {
											return p.Name + la.s().Current
										}
										return p.Name
									},
								},
							),
							core.Text{
								Class: "text-xs text-neutral-500",
								ContentFunc: func() string {
									p := item()
									rt := la.stateOf(p.ID)
									if rt.Phase == "running" {
										if rt.PortFallback {
											return fmt.Sprintf(la.s().PortFallbackRun, rt.URL, rt.PreferredPort)
										}
										return fmt.Sprintf("%s · %s", p.Version, rt.URL)
									}
									if rt.Phase == "starting" {
										if rt.PortFallback {
											return fmt.Sprintf(la.s().PortFallbackFmt, rt.PreferredPort, rt.Port)
										}
										return la.s().ServiceStarting
									}
									if p.Version == "" {
										return la.s().NoVersionPick
									}
									base := fmt.Sprintf("%s · :%d", p.Version, p.Port)
									if newer := la.latestBackendUpdate(p.Version); newer != "" {
										base += " · " + fmt.Sprintf(la.s().BackendUpdateFmt, newer)
									}
									return base
								},
							},
						),
						core.Box("flex-row gap-1.5",
							core.Show{
								When: func() bool { return la.stateOf(item().ID).Phase == "running" },
								Then: func(*core.Scope) core.Node {
									return core.Box("flex-row gap-1.5",
										ui.Button{TextFunc: func() string { return la.s().OpenTab }, Size: ui.SizeSmall, Variant: ui.ButtonPrimary, OnPress: func() {
											la.openInstanceTab(item().ID)
										}},
										ui.Button{TextFunc: func() string { return la.s().OpenInBrowser }, Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: func() {
											la.scope.OpenURL(la.stateOf(item().ID).URL, nil)
										}},
										ui.Button{TextFunc: func() string { return la.s().StopService }, Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: func() {
											la.stopInstance(item().ID)
										}},
									)
								},
							},
							core.Show{
								When: func() bool {
									p := item()
									rt := la.stateOf(p.ID).Phase
									return rt != "running" && rt != "starting" && p.Version != ""
								},
								Then: func(*core.Scope) core.Node {
									return ui.Button{TextFunc: func() string { return la.s().StartService }, Size: ui.SizeSmall, Variant: ui.ButtonPrimary, OnPress: func() {
										la.setActive(item().ID)
										la.startInstance(item().ID)
										la.openInstanceTab(item().ID)
									}}
								},
							},
						),
					)
				}),
			),
			core.Show{
				When: func() bool { return la.errorMsg.Get() != "" },
				Then: func(*core.Scope) core.Node {
					return core.Text{Class: "text-xs text-red-600", ContentFunc: la.errorMsg.Get}
				},
			},
			// Hidden shortcut triggers for quick switching from anywhere in Home
			core.Box("flex-row flex-wrap gap-2",
				ui.Button{TextFunc: func() string { return la.s().StartAll }, Variant: ui.ButtonPrimary, OnPress: la.startAll},
				ui.Button{TextFunc: func() string { return la.s().StopAll }, Variant: ui.ButtonOutline, OnPress: func() { go la.stopAll() }},
				ui.Button{TextFunc: func() string { return la.s().AddInstance }, Variant: ui.ButtonOutline, OnPress: func() {
					la.homeSection.Set("instances")
				}},
				ui.Button{TextFunc: func() string { return la.s().TabGeneral }, Variant: ui.ButtonOutline, Shortcut: "mod+,", OnPress: func() {
					la.homeSection.Set("general")
				}},
				ui.Button{TextFunc: func() string { return la.s().LogsTitle }, Variant: ui.ButtonOutline, Shortcut: "mod+shift+l", OnPress: func() {
					la.homeSection.Set("logs")
				}},
			),
		)
	}

	generalTab := func(*core.Scope) core.Node {
		return core.Box("gap-4 max-w-2xl w-full",
			core.Box("gap-3 rounded-lg border border-neutral-200 dark:border-neutral-800 p-4",
				core.Text{Class: "text-sm font-semibold text-neutral-900 dark:text-white", ContentFunc: func() string { return la.s().DisplayAndStart }},
				core.Box("flex-row items-center justify-between gap-4",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().Language }},
					ui.Tabs[string]{
						Variant: ui.TabsSegmented,
						OptionsFunc: func() []ui.Option[string] {
							return []ui.Option[string]{
								{Value: LangAuto, Label: la.s().LangAuto},
								{Value: LangEn, Label: "English"},
								{Value: LangZhHans, Label: "简体"},
								{Value: LangZhHant, Label: "繁體"},
								{Value: LangJa, Label: "日本語"},
								{Value: LangKo, Label: "한국어"},
							}
						},
						Value: func() string { return la.config.Get().Language },
						OnChange: func(lang string) {
							cur := la.config.Get()
							cur.Language = lang
							la.saveConfig(cur)
						},
					},
				),
				core.Box("flex-row items-center justify-between gap-4",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().OpenMode }},
					ui.Tabs[string]{
						Variant: ui.TabsSegmented,
						OptionsFunc: func() []ui.Option[string] {
							s := la.s()
							return []ui.Option[string]{
								{Value: "webview", Label: s.ModeWebView},
								{Value: "browser", Label: s.ModeBrowser},
							}
						},
						Value:    displayMode.Get,
						OnChange: func(v string) { displayMode.Set(v); clearSaved() },
					},
				),
				core.Box("flex-row items-center justify-between",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().LaunchAtLogin }},
					ui.Switch{
						Checked: la.loginAtStartup.Get,
						OnChange: func(on bool) {
							la.loginAtStartup.Set(on)
							desktop.SetLaunchAtLogin(cx, on)
						},
						LabelFunc: func() string { return la.s().LaunchAtLogin },
					},
				),
			),
			core.Box("gap-3 rounded-lg border border-neutral-200 dark:border-neutral-800 p-4",
				core.Text{Class: "text-sm font-semibold text-neutral-900 dark:text-white", ContentFunc: func() string { return la.s().AboutAndUpdate }},
				core.Box("flex-row items-center justify-between gap-2",
					core.Text{Class: "text-xs text-neutral-600 dark:text-neutral-400", ContentFunc: func() string {
						if la.checkingUpdate.Get() {
							return la.s().CheckingUpdate
						}
						return la.launcherUpdateText()
					}},
					core.Box("flex-row gap-2",
						core.Show{
							When: func() bool { return la.launcherUpdate.Get().HasUpdate && la.launcherUpdate.Get().ReleaseURL != "" },
							Then: func(*core.Scope) core.Node {
								return ui.Button{TextFunc: func() string { return la.s().OpenDownload }, Variant: ui.ButtonPrimary, OnPress: func() {
									la.scope.OpenURL(la.launcherUpdate.Get().ReleaseURL, nil)
								}}
							},
						},
						ui.Button{TextFunc: func() string { return la.s().CheckUpdate }, Variant: ui.ButtonOutline, Disabled: la.checkingUpdate.Get, OnPress: func() {
							saveGlobal()
							la.checkLauncherUpdate()
						}},
					),
				),
			),
		)
	}

	instancesTab := func(*core.Scope) core.Node {
		selectedID := core.NewSignal(cx, la.config.Get().ActiveID)
		curInst := func() InstanceProfile {
			inst, _ := findInstance(la.config.Get(), selectedID.Get())
			return inst
		}
		editName := core.NewSignal(cx, curInst().Name)
		editPort := core.NewSignal(cx, strconv.Itoa(curInst().Port))
		editDataDir := core.NewSignal(cx, curInst().DataDir)
		editAutoStart := core.NewSignal(cx, curInst().AutoStart)
		editAutoRestart := core.NewSignal(cx, curInst().AutoRestart)
		editProxyBackend := core.NewSignal(cx, curInst().ProxyBackend)
		editVersion := core.NewSignal(cx, curInst().Version)
		confirmDelete := core.NewSignal(cx, false)

		loadIntoForm := func(id string) {
			selectedID.Set(id)
			inst, _ := findInstance(la.config.Get(), id)
			editName.Set(inst.Name)
			editPort.Set(strconv.Itoa(inst.Port))
			editDataDir.Set(inst.DataDir)
			editAutoStart.Set(inst.AutoStart)
			editAutoRestart.Set(inst.AutoRestart)
			editProxyBackend.Set(inst.ProxyBackend)
			editVersion.Set(inst.Version)
			confirmDelete.Set(false)
		}

		applyForm := func() {
			p, err := strconv.Atoi(strings.TrimSpace(editPort.Get()))
			if err != nil || p <= 0 || p > 65535 {
				p = defaultPort
			}
			inst := curInst()
			if name := strings.TrimSpace(editName.Get()); name != "" {
				inst.Name = name
			}
			inst.Port = p
			if dd := strings.TrimSpace(editDataDir.Get()); dd != "" {
				inst.DataDir = dd
			}
			inst.AutoStart = editAutoStart.Get()
			inst.AutoRestart = editAutoRestart.Get()
			inst.ProxyBackend = editProxyBackend.Get()
			inst.Version = editVersion.Get()
			la.updateInstance(inst)
			savedNotice.Set(la.s().Saved)
		}

		return core.Box("gap-4 max-w-2xl w-full",
			core.Box("flex-row items-center justify-between gap-2",
				ui.Tabs[string]{
					Variant: ui.TabsSegmented,
					OptionsFunc: func() []ui.Option[string] {
						var opts []ui.Option[string]
						for _, p := range la.config.Get().Instances {
							opts = append(opts, ui.Option[string]{Value: p.ID, Label: p.Name})
						}
						return opts
					},
					Value:    selectedID.Get,
					OnChange: loadIntoForm,
				},
				ui.Button{TextFunc: func() string { return la.s().AddInstance }, Variant: ui.ButtonOutline, OnPress: func() {
					inst := la.addInstance()
					loadIntoForm(inst.ID)
				}},
			),
			core.Box("gap-3 rounded-lg border border-neutral-200 dark:border-neutral-800 p-4",
				core.Box("flex-row items-center justify-between gap-4",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().InstanceName }},
					ui.Input{Class: "flex-1", Value: editName.Get, OnChange: func(v string) { editName.Set(v); clearSaved() }},
				),
				core.Box("flex-row items-center justify-between gap-4",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().PreferredPort }},
					ui.Input{Class: "w-32", Value: editPort.Get, OnChange: func(v string) { editPort.Set(v); clearSaved() }, Placeholder: "5290"},
				),
				core.Box("gap-1.5",
					core.Text{Class: "text-xs text-neutral-500", ContentFunc: func() string { return la.s().DataDirSection }},
					core.Box("flex-row gap-2 items-center",
						ui.Input{Class: "flex-1", Value: editDataDir.Get, OnChange: func(v string) { editDataDir.Set(v); clearSaved() }},
						ui.Button{TextFunc: func() string { return la.s().Browse }, Variant: ui.ButtonOutline, OnPress: func() {
							cx.PickDirectories(core.PickDirectoriesOptions{}, func(dirs []core.Directory, err error) {
								if err == nil && len(dirs) > 0 && dirs[0].Path != "" {
									editDataDir.Set(dirs[0].Path)
									clearSaved()
								}
							})
						}},
						ui.Button{TextFunc: func() string { return la.s().OpenDir }, Variant: ui.ButtonOutline, OnPress: func() { _ = openDirectory(editDataDir.Get()) }},
					),
				),
				core.Box("flex-row items-center justify-between gap-2",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string {
						v := editVersion.Get()
						if v == "" {
							return la.s().NoVersionPick
						}
						return v
					}},
					core.Show{
						When: func() bool { return len(la.installed.Get()) > 0 },
						Then: func(*core.Scope) core.Node {
							return ui.Tabs[string]{
								Variant: ui.TabsSegmented,
								OptionsFunc: func() []ui.Option[string] {
									var opts []ui.Option[string]
									for _, v := range la.installed.Get() {
										opts = append(opts, ui.Option[string]{Value: v, Label: v})
									}
									return opts
								},
								Value:    editVersion.Get,
								OnChange: func(v string) { editVersion.Set(v); clearSaved() },
							}
						},
					},
				),
				core.Box("flex-row items-center justify-between",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().AutoStart }},
					ui.Switch{
						Checked:   editAutoStart.Get,
						OnChange:  func(on bool) { editAutoStart.Set(on); clearSaved() },
						LabelFunc: func() string { return la.s().AutoStart },
					},
				),
				core.Box("flex-row items-center justify-between",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().AutoRestart }},
					ui.Switch{
						Checked:   editAutoRestart.Get,
						OnChange:  func(on bool) { editAutoRestart.Set(on); clearSaved() },
						LabelFunc: func() string { return la.s().AutoRestart },
					},
				),
				core.Box("flex-row items-center justify-between",
					core.Text{Class: "text-sm text-neutral-800 dark:text-neutral-200", ContentFunc: func() string { return la.s().ProxyBackend }},
					ui.Switch{
						Checked:   editProxyBackend.Get,
						OnChange:  func(on bool) { editProxyBackend.Set(on); clearSaved() },
						LabelFunc: func() string { return la.s().ProxyBackend },
					},
				),
				core.Box("flex-row flex-wrap items-center gap-2 pt-2",
					ui.Button{TextFunc: func() string { return la.s().SaveSettings }, Variant: ui.ButtonPrimary, OnPress: applyForm},
					ui.Button{TextFunc: func() string { return la.s().SetActive }, Variant: ui.ButtonOutline, OnPress: func() {
						applyForm()
						la.setActive(selectedID.Get())
					}},
					ui.Button{TextFunc: func() string { return la.s().UseAndStart }, Variant: ui.ButtonOutline, OnPress: func() {
						applyForm()
						la.setActive(selectedID.Get())
						la.startInstance(selectedID.Get())
						la.openInstanceTab(selectedID.Get())
					}},
					core.Show{
						When: func() bool { return !confirmDelete.Get() },
						Then: func(*core.Scope) core.Node {
							return ui.Button{TextFunc: func() string { return la.s().Delete }, Variant: ui.ButtonOutline, Disabled: func() bool { return len(la.config.Get().Instances) <= 1 }, OnPress: func() {
								confirmDelete.Set(true)
							}}
						},
						Else: func(*core.Scope) core.Node {
							return core.Box("flex-row items-center gap-2",
								ui.Button{TextFunc: func() string { return la.s().ConfirmDelete }, Variant: ui.ButtonPrimary, OnPress: func() {
									id := selectedID.Get()
									la.deleteInstance(id)
									loadIntoForm(la.config.Get().ActiveID)
								}},
								ui.Button{TextFunc: func() string { return la.s().Cancel }, Variant: ui.ButtonOutline, OnPress: func() {
									confirmDelete.Set(false)
								}},
								core.Text{Class: "text-xs text-neutral-500", ContentFunc: func() string { return la.s().DeleteKeepData }},
							)
						},
					},
				),
			),
		)
	}

	networkTab := func(*core.Scope) core.Node {
		return core.Box("gap-3 rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 max-w-2xl w-full",
			core.Text{Class: "text-sm font-semibold text-neutral-900 dark:text-white", ContentFunc: func() string { return la.s().SourceAndProxy }},
			core.Box("gap-1",
				core.Text{Class: "text-xs text-neutral-500", ContentFunc: func() string { return la.s().RepoLabel }},
				ui.Input{Value: repo.Get, OnChange: func(v string) { repo.Set(v); clearSaved() }, Placeholder: defaultRepo},
			),
			core.Box("gap-1.5",
				core.Text{Class: "text-xs text-neutral-500", ContentFunc: func() string { return la.s().MirrorLabel }},
				ui.Input{Value: mirror.Get, OnChange: func(v string) { mirror.Set(v); clearSaved() }, Placeholder: "https://..."},
				core.Box("flex-row flex-wrap gap-2",
					ui.Button{TextFunc: func() string { return la.s().MirrorDirect }, Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: func() { mirror.Set(""); clearSaved() }},
					ui.Button{Text: "ghproxy.net", Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: func() { mirror.Set("https://ghproxy.net/"); clearSaved() }},
					ui.Button{Text: "gh-proxy.com", Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: func() { mirror.Set("https://gh-proxy.com/"); clearSaved() }},
				),
			),
			core.Box("gap-1",
				core.Text{Class: "text-xs text-neutral-500", ContentFunc: func() string { return la.s().ProxyLabel }},
				ui.Input{Value: proxy.Get, OnChange: func(v string) { proxy.Set(v); clearSaved() }, Placeholder: "http://127.0.0.1:7890"},
			),
			core.Box("gap-1",
				core.Text{Class: "text-xs text-neutral-500", ContentFunc: func() string { return la.s().GitHubTokenLabel }},
				ui.Input{Masked: true, Value: ghToken.Get, OnChange: func(v string) { ghToken.Set(v); clearSaved() }, Placeholder: "ghp_..."},
			),
			core.Box("flex-row items-center gap-3",
				ui.Button{TextFunc: func() string { return la.s().TestConn }, Variant: ui.ButtonOutline, Disabled: testing.Get, OnPress: func() {
					testing.Set(true)
					testResult.Set(la.s().Testing)
					r, m, p, tk := repo.Get(), mirror.Get(), proxy.Get(), ghToken.Get()
					go func() {
						res := testConnectivity(r, m, p, tk)
						la.scope.Post(func() {
							testing.Set(false)
							if res.OK {
								testResult.Set(la.s().Available + res.Message)
							} else {
								testResult.Set(la.s().Failed + res.Message)
							}
						})
					}()
				}},
				core.Text{Class: "text-xs text-neutral-600 dark:text-neutral-400", ContentFunc: testResult.Get},
			),
		)
	}

	versionsTab := func(*core.Scope) core.Node {
		return core.Box("gap-3 rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 max-w-2xl w-full",
			core.Box("flex-row items-center justify-between gap-3",
				ui.Tabs[string]{
					Variant: ui.TabsSegmented,
					OptionsFunc: func() []ui.Option[string] {
						return []ui.Option[string]{
							{Value: "all", Label: la.s().ChannelAll},
							{Value: "v2", Label: "v2 (Api)"},
							{Value: "v1", Label: "v1 (WebUI)"},
						}
					},
					Value:    channel.Get,
					OnChange: func(v string) { channel.Set(v) },
				},
				ui.Button{TextFunc: func() string { return la.s().RefreshList }, Variant: ui.ButtonOutline, Disabled: la.loadingReleases.Get, OnPress: func() {
					saveGlobal()
					la.refreshReleases()
				}},
			),
			core.Show{
				When: func() bool { return la.downloadState.Get().Phase != "idle" },
				Then: func(*core.Scope) core.Node {
					return core.Box("gap-2 rounded-md bg-neutral-100 dark:bg-neutral-900 p-3",
						core.Box("flex-row items-center justify-between gap-2",
							core.Text{
								Class: "text-xs text-neutral-700 dark:text-neutral-300",
								ContentFunc: func() string {
									dl := la.downloadState.Get()
									switch dl.Phase {
									case "downloading":
										if dl.Total > 0 {
											return fmt.Sprintf("%s (%d%%)", dl.Message, dl.Downloaded*100/dl.Total)
										}
										return fmt.Sprintf("%s (%s)", dl.Message, formatMB(dl.Downloaded))
									case "extracting", "done", "cancelled":
										return dl.Message
									case "error":
										return la.s().DownloadFailed + dl.Message
									default:
										return ""
									}
								},
							},
							core.Show{
								When: func() bool { return la.downloadState.Get().Phase == "downloading" },
								Then: func(*core.Scope) core.Node {
									return ui.Button{TextFunc: func() string { return la.s().CancelDownload }, Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: la.cancelDownload}
								},
							},
						),
						core.Show{
							When: func() bool {
								p := la.downloadState.Get().Phase
								return p == "downloading" || p == "extracting"
							},
							Then: func(*core.Scope) core.Node {
								return ui.Progress{
									LabelFunc: func() string { return la.s().DownloadProg },
									Value: func() float32 {
										dl := la.downloadState.Get()
										if dl.Total <= 0 {
											return 0
										}
										return float32(dl.Downloaded) / float32(dl.Total)
									},
									Indeterminate: func() bool {
										dl := la.downloadState.Get()
										return dl.Phase == "extracting" || dl.Total <= 0
									},
								}
							},
						},
					)
				},
			},
			core.Box("flex-row items-center justify-between gap-2",
				core.Text{Class: "text-xs font-medium text-neutral-500", ContentFunc: func() string { return la.s().InstalledVers }},
				core.Box("flex-row items-center gap-2",
					core.Text{Class: "text-xs text-green-600", ContentFunc: cleanNotice.Get},
					ui.Button{TextFunc: func() string { return la.s().CleanUnusedVers }, Size: ui.SizeSmall, Variant: ui.ButtonOutline, OnPress: func() {
						n := la.cleanUnusedVersions()
						cleanNotice.Set(fmt.Sprintf(la.s().CleanResultFmt, n))
					}},
				),
			),
			core.Each(la.installed.Get, func(v string) string { return v }, func(_ *core.Scope, item func() string, _ func() int) core.Node {
				return core.Box("flex-row items-center justify-between rounded-md border border-neutral-200 dark:border-neutral-800 px-3 py-2",
					core.Text{
						Class: "text-sm font-medium text-neutral-900 dark:text-white",
						ContentFunc: func() string {
							ver := item()
							_, kind := findExeInDir(filepath.Join(versionsDir(), ver))
							tag := ver
							if kind == "v1" {
								tag += " [v1 WebUI]"
							} else if kind == "v2" {
								tag += " [v2 Api]"
							}
							if la.activeInstance().Version == ver {
								return tag + la.s().Current
							}
							return tag
						},
					},
					core.Box("flex-row gap-2",
						ui.Button{TextFunc: func() string { return la.s().UseAndStart }, Variant: ui.ButtonOutline, OnPress: func() {
							active := la.activeInstance()
							active.Version = item()
							la.updateInstance(active)
							la.startInstance(active.ID)
							la.openInstanceTab(active.ID)
						}},
						ui.Button{TextFunc: func() string { return la.s().Delete }, Variant: ui.ButtonOutline, OnPress: func() { la.deleteVersion(item()) }},
					),
				)
			}),
			core.Text{Class: "text-xs font-medium text-neutral-500", ContentFunc: func() string { return la.s().AvailableVers }},
			core.Each(func() []ReleaseInfo {
				all := la.releases.Get()
				ch := channel.Get()
				if ch == "all" {
					return all
				}
				var filtered []ReleaseInfo
				for _, r := range all {
					if r.Kind == ch {
						filtered = append(filtered, r)
					}
				}
				return filtered
			}, func(r ReleaseInfo) string { return r.Tag }, func(_ *core.Scope, item func() ReleaseInfo, _ func() int) core.Node {
				return core.Box("flex-row items-center justify-between rounded-md border border-neutral-200 dark:border-neutral-800 px-3 py-2",
					core.Box("gap-0.5",
						core.Text{
							Class: "text-sm font-medium text-neutral-900 dark:text-white",
							ContentFunc: func() string {
								rel := item()
								label := rel.Tag
								if rel.Kind == "v1" {
									label += " [v1 WebUI]"
								} else if rel.Kind == "v2" {
									label += " [v2 Api]"
								}
								if rel.Prerelease {
									label += la.s().Prerelease
								}
								return label
							},
						},
						core.Text{
							Class: "text-xs text-neutral-500",
							ContentFunc: func() string {
								rel := item()
								return fmt.Sprintf("%s · %s", rel.AssetName, formatMB(rel.Size))
							},
						},
					),
					ui.Button{TextFunc: func() string { return la.s().Download }, Variant: ui.ButtonPrimary, OnPress: func() { la.installRelease(item()) }},
				)
			}),
		)
	}

	return core.Box("flex-1 bg-white dark:bg-neutral-950",
		core.Box("px-6 pt-4 pb-2 gap-3 border-b border-neutral-200 dark:border-neutral-800",
			core.Box("flex-row items-baseline justify-between gap-2",
				core.Text{Class: "text-lg font-semibold text-neutral-900 dark:text-white", Content: "Helper Launcher"},
				core.Text{Class: "text-xs text-neutral-500", ContentFunc: func() string {
					return fmt.Sprintf("v%s · %s · %s", launcherVersion, currentRID(), appBaseDir())
				}},
			),
			ui.Tabs[string]{
				Variant: ui.TabsUnderline,
				OptionsFunc: func() []ui.Option[string] {
					s := la.s()
					return []ui.Option[string]{
						{Value: "overview", Label: s.TabOverview},
						{Value: "instances", Label: s.TabInstances},
						{Value: "general", Label: s.TabGeneral},
						{Value: "network", Label: s.TabNetwork},
						{Value: "versions", Label: s.TabVersions},
						{Value: "logs", Label: s.LogsTitle},
					}
				},
				Value:    la.homeSection.Get,
				OnChange: func(v string) { la.homeSection.Set(v) },
			},
		),

		core.Show{
			When: func() bool { return la.homeSection.Get() == "logs" },
			Then: func(sc *core.Scope) core.Node { return la.logsView(sc) },
			Else: func(*core.Scope) core.Node {
				return core.Scroll{
					Class: "flex-1",
					Children: []core.Node{
						core.Box("p-6 items-center",
							core.Show{When: func() bool { return la.homeSection.Get() == "overview" }, Then: overviewTab},
							core.Show{When: func() bool { return la.homeSection.Get() == "instances" }, Then: instancesTab},
							core.Show{When: func() bool { return la.homeSection.Get() == "general" }, Then: generalTab},
							core.Show{When: func() bool { return la.homeSection.Get() == "network" }, Then: networkTab},
							core.Show{When: func() bool { return la.homeSection.Get() == "versions" }, Then: versionsTab},
						),
					},
				}
			},
		},

		core.Show{
			When: func() bool {
				sec := la.homeSection.Get()
				return sec == "general" || sec == "network"
			},
			Then: func(*core.Scope) core.Node {
				return core.Box("flex-row items-center gap-3 px-6 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950",
					ui.Button{TextFunc: func() string { return la.s().SaveSettings }, Variant: ui.ButtonPrimary, OnPress: saveGlobal},
					core.Text{Class: "text-xs text-green-600", ContentFunc: savedNotice.Get},
				)
			},
		},
	)
}

func (la *launcherApp) logsView(cx *core.Scope) core.Node {
	selectedID := core.NewSignal(cx, la.config.Get().ActiveID)
	filter := core.NewSignal(cx, "")
	copied := core.NewSignal(cx, "")

	curLogs := func() []logEntry {
		return la.logsOf(selectedID.Get())
	}

	filteredLogs := func() []logEntry {
		q := strings.ToLower(strings.TrimSpace(filter.Get()))
		all := curLogs()
		if q == "" {
			return all
		}
		var out []logEntry
		for _, e := range all {
			if strings.Contains(strings.ToLower(e.Text), q) {
				out = append(out, e)
			}
		}
		return out
	}

	return core.Box("flex-1 bg-white dark:bg-neutral-950",
		core.Box("flex-row items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 px-4 py-2.5",
			core.Box("flex-row items-center gap-3",
				ui.Tabs[string]{
					Variant: ui.TabsSegmented,
					OptionsFunc: func() []ui.Option[string] {
						var opts []ui.Option[string]
						for _, p := range la.config.Get().Instances {
							opts = append(opts, ui.Option[string]{Value: p.ID, Label: p.Name})
						}
						return opts
					},
					Value:    selectedID.Get,
					OnChange: func(id string) { selectedID.Set(id); copied.Set("") },
				},
				core.Text{
					Class: "text-xs text-neutral-500",
					ContentFunc: func() string {
						return fmt.Sprintf(la.s().LogsCountFmt, len(filteredLogs()), len(curLogs()))
					},
				},
			),
			core.Box("flex-row items-center gap-2",
				ui.Input{Class: "w-40", Value: filter.Get, OnChange: func(v string) { filter.Set(v) }, Placeholder: la.s().FilterPh},
				ui.Button{TextFunc: func() string { return la.s().CopyAll }, Variant: ui.ButtonOutline, OnPress: func() {
					var b strings.Builder
					for _, e := range filteredLogs() {
						b.WriteString(e.Text)
						b.WriteByte('\n')
					}
					cx.SetClipboard(b.String())
					copied.Set(la.s().Copied)
				}},
				ui.Button{TextFunc: func() string { return la.s().OpenLogsDir }, Variant: ui.ButtonOutline, OnPress: func() {
					inst, _ := findInstance(la.config.Get(), selectedID.Get())
					_ = openDirectory(filepath.Join(inst.DataDir, "logs"))
				}},
				ui.Button{TextFunc: func() string { return la.s().Clear }, Variant: ui.ButtonOutline, OnPress: func() {
					la.managerFor(selectedID.Get()).ClearLogs()
					copied.Set("")
				}},
			),
		),
		core.Show{
			When: func() bool { return copied.Get() != "" },
			Then: func(*core.Scope) core.Node {
				return core.Box("px-4 py-1 bg-neutral-100 dark:bg-neutral-900",
					core.Text{Class: "text-xs text-green-600", ContentFunc: copied.Get},
				)
			},
		},
		core.Scroll{
			Class: "flex-1 p-3",
			Children: []core.Node{
				// Selectable view: mouse drag / double-click selects across log lines, Ctrl+C copies.
				core.View{
					Class:      "gap-0.5",
					Selectable: true,
					Children: []core.Node{
						core.Each(filteredLogs, func(e logEntry) uint64 { return e.ID }, func(_ *core.Scope, item func() logEntry, _ func() int) core.Node {
							return core.Text{
								Class:      "text-xs font-mono text-neutral-800 dark:text-neutral-200",
								Selectable: core.SelectableOn,
								StyleFunc: func() core.Style {
									s := core.Style{SelectionColor: cx.Palette().Selection}
									t := item().Text
									if strings.HasPrefix(t, "[ERR]") || strings.Contains(t, "fail:") || strings.Contains(t, "crit:") {
										s.Color = core.RGB(0xdc2626)
									}
									return s
								},
								ContentFunc: func() string { return item().Text },
							}
						}),
					},
				},
			},
		},
	)
}
