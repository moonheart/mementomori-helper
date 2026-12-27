package main

import "strings"

// Supported launcher UI languages.
const (
	LangAuto   = "auto"
	LangZhHans = "zh-Hans"
	LangZhHant = "zh-Hant"
	LangJa     = "ja"
	LangKo     = "ko"
)

type Strings struct {
	// Common
	LangAuto       string
	AppTitle       string
	SettingsTitle  string
	LogsTitle      string
	Platform       string
	Mode           string
	ModeWebView    string
	ModeBrowser    string
	SaveSettings   string
	Saved          string
	Browse         string
	OpenDir        string
	OpenLogsDir    string
	Clear          string
	CopyAll        string
	Copied         string
	Close          string
	Quit           string
	Delete         string
	RefreshList    string
	Download       string
	CancelDownload string
	UseAndStart    string
	CheckUpdate    string
	OpenDownload   string
	TestConn       string
	Testing        string
	Available      string
	Failed         string
	Current        string
	Prerelease     string

	// Main / Tray
	ShowMainWindow  string
	OpenInBrowser   string
	StartService    string
	StopService     string
	RestartService  string
	OpenSettings    string
	ViewLogs        string
	OpenDataDir     string
	NotInstalled    string
	NotInstalledTip string
	ServiceStopped  string
	ServiceStarting string
	ServiceRunning  string
	FirstStartTip   string
	Installing      string
	DownloadProg    string
	PortFallbackFmt string
	PortFallbackRun string
	CurrentVerFmt   string

	// Settings Tabs
	TabOverview  string
	TabGeneral   string
	TabInstances string
	TabNetwork   string
	TabVersions  string

	// Instances
	HomeTab          string
	OpenTab          string
	AddInstance      string
	InstanceName     string
	SetActive        string
	StartAll         string
	StopAll          string
	AutoRestart      string
	ConfirmDelete    string
	Cancel           string
	DeleteKeepData   string
	GitHubTokenLabel string
	CleanUnusedVers  string
	CleanResultFmt   string
	BackendUpdateFmt string
	ReloadTab        string
	NoVersionPick    string
	KeepOneInstTip   string

	// General Tab
	DisplayAndStart string
	Language        string
	OpenMode        string
	PreferredPort   string
	AutoStart       string
	LaunchAtLogin   string
	DataDirSection  string
	DataDirPh       string
	DataDirTip      string
	AboutAndUpdate  string
	CheckingUpdate  string
	VerPrefixFmt    string

	// Network Tab
	SourceAndProxy string
	RepoLabel      string
	MirrorLabel    string
	MirrorDirect   string
	ProxyLabel     string
	ProxyBackend   string

	// Versions Tab
	ChannelAll     string
	InstalledVers  string
	AvailableVers  string
	DownloadFailed string

	// Logs Window
	LogsCountFmt string
	FilterPh     string
}

func normalizeLang(lang string) string {
	switch lang {
	case LangAuto, LangZhHans, LangZhHant, LangJa, LangKo:
		return lang
	default:
		return LangAuto
	}
}

func resolveLang(setting, systemLocale string) string {
	switch setting {
	case LangZhHans, LangZhHant, LangJa, LangKo:
		return setting
	}
	loc := strings.ToLower(strings.TrimSpace(systemLocale))
	switch {
	case strings.HasPrefix(loc, "zh-hant"),
		strings.HasPrefix(loc, "zh-tw"),
		strings.HasPrefix(loc, "zh-hk"),
		strings.HasPrefix(loc, "zh-mo"),
		strings.HasPrefix(loc, "zh_tw"),
		strings.HasPrefix(loc, "zh_hk"),
		strings.HasPrefix(loc, "zh_mo"):
		return LangZhHant
	case strings.HasPrefix(loc, "zh"):
		return LangZhHans
	case strings.HasPrefix(loc, "ja"):
		return LangJa
	case strings.HasPrefix(loc, "ko"):
		return LangKo
	default:
		return LangZhHans
	}
}

func stringsFor(lang string) Strings {
	switch lang {
	case LangZhHant:
		return zhHantStrings
	case LangJa:
		return jaStrings
	case LangKo:
		return koStrings
	default:
		return zhHansStrings
	}
}

var zhHansStrings = Strings{
	LangAuto:        "自动",
	AppTitle:        "Helper Launcher",
	SettingsTitle:   "启动器设置",
	LogsTitle:       "运行日志",
	Platform:        "平台",
	Mode:            "模式",
	ModeWebView:     "内嵌 WebView",
	ModeBrowser:     "系统浏览器",
	SaveSettings:    "保存设置",
	Saved:           "设置已保存",
	Browse:          "选择…",
	OpenDir:         "打开目录",
	OpenLogsDir:     "打开日志目录",
	Clear:           "清空",
	CopyAll:         "复制全部",
	Copied:          "已复制",
	Close:           "关闭",
	Quit:            "退出",
	Delete:          "删除",
	RefreshList:     "刷新列表",
	Download:        "下载安装",
	CancelDownload:  "取消下载",
	UseAndStart:     "使用并启动",
	CheckUpdate:     "检查更新",
	OpenDownload:    "前往下载",
	TestConn:        "测试连通性",
	Testing:         "测试中...",
	Available:       "可用：",
	Failed:          "失败：",
	Current:         "（当前）",
	Prerelease:      "（预发布）",
	ShowMainWindow:  "显示主窗口",
	OpenInBrowser:   "在浏览器中打开",
	StartService:    "启动服务",
	StopService:     "停止服务",
	RestartService:  "重启服务",
	OpenSettings:    "设置与版本管理",
	ViewLogs:        "查看日志",
	OpenDataDir:     "打开数据目录",
	NotInstalled:    "尚未安装后端版本",
	NotInstalledTip: "请打开「设置与版本管理」，配置镜像/代理（可选）并下载版本。",
	ServiceStopped:  "服务已停止",
	ServiceStarting: "正在启动服务...",
	ServiceRunning:  "服务运行中：%s",
	FirstStartTip:   "首次启动会自动下载游戏 Master 数据，可能需要几分钟。",
	Installing:      "正在安装 %s...",
	DownloadProg:    "下载进度",
	PortFallbackFmt: "首选端口 %d 被占用，已切换至 %d；首次启动需下载 Master 数据。",
	PortFallbackRun: "%s（首选端口 %d 被占用，已切换）",
	CurrentVerFmt:   "当前版本：%s",
	TabOverview:    "概览",
	TabGeneral:     "常规",
	TabInstances:   "实例",
	TabNetwork:     "网络与代理",
	TabVersions:    "版本管理",
	HomeTab:          "首页",
	OpenTab:          "打开",
	AddInstance:      "+ 新建实例",
	InstanceName:     "实例名称",
	SetActive:        "设为当前",
	StartAll:         "全部启动",
	StopAll:          "停止全部",
	AutoRestart:      "异常退出自动重启（最多 3 次）",
	ConfirmDelete:    "确认删除",
	Cancel:           "取消",
	DeleteKeepData:   "仅移除配置，保留数据目录",
	GitHubTokenLabel: "GitHub Token（可选，避免 60 次/小时限流）",
	CleanUnusedVers:  "清理未用版本",
	CleanResultFmt:   "已清理 %d 个未使用版本",
	BackendUpdateFmt: "有新版本 %s",
	ReloadTab:        "刷新",
	NoVersionPick:    "未选择版本",
	KeepOneInstTip:   "至少需要保留一个实例",
	DisplayAndStart: "显示与启动",
	Language:        "界面语言",
	OpenMode:        "打开方式",
	PreferredPort:   "首选端口",
	AutoStart:       "启动时自动运行后端服务",
	LaunchAtLogin:   "开机自动启动",
	DataDirSection:  "数据目录（SQLite / Master / 日志）",
	DataDirPh:       "数据目录路径",
	DataDirTip:      "后端版本与数据目录完全分离，升级或回滚版本不会覆盖数据库、配置与 Master 数据。",
	AboutAndUpdate:  "关于与检查更新",
	CheckingUpdate:  "正在检查启动器更新...",
	VerPrefixFmt:    "当前版本 v%s",
	SourceAndProxy:  "下载源、镜像与代理",
	RepoLabel:       "GitHub 仓库（owner/repo）",
	MirrorLabel:     "自定义镜像前缀（留空直连 GitHub）",
	MirrorDirect:    "直连 GitHub",
	ProxyLabel:      "代理地址（留空不使用，支持 http:// 或 socks5://）",
	ProxyBackend:    "同时让后端服务使用此代理",
	ChannelAll:      "全部",
	InstalledVers:   "已安装版本",
	AvailableVers:   "可下载版本（GitHub Releases）",
	DownloadFailed:  "下载失败：",
	LogsCountFmt:    "运行日志（%d / %d 行）",
	FilterPh:        "过滤关键词...",
}

var zhHantStrings = Strings{
	LangAuto:        "自動",
	AppTitle:        "Helper Launcher",
	SettingsTitle:   "啟動器設定",
	LogsTitle:       "執行日誌",
	Platform:        "平台",
	Mode:            "模式",
	ModeWebView:     "內嵌 WebView",
	ModeBrowser:     "系統瀏覽器",
	SaveSettings:    "儲存設定",
	Saved:           "設定已儲存",
	Browse:          "選擇…",
	OpenDir:         "開啟目錄",
	OpenLogsDir:     "開啟日誌目錄",
	Clear:           "清空",
	CopyAll:         "複製全部",
	Copied:          "已複製",
	Close:           "關閉",
	Quit:            "結束",
	Delete:          "刪除",
	RefreshList:     "重新整理",
	Download:        "下載安裝",
	CancelDownload:  "取消下載",
	UseAndStart:     "使用並啟動",
	CheckUpdate:     "檢查更新",
	OpenDownload:    "前往下載",
	TestConn:        "測試連線",
	Testing:         "測試中...",
	Available:       "可用：",
	Failed:          "失敗：",
	Current:         "（目前）",
	Prerelease:      "（預發布）",
	ShowMainWindow:  "顯示主視窗",
	OpenInBrowser:   "在瀏覽器中開啟",
	StartService:    "啟動服務",
	StopService:     "停止服務",
	RestartService:  "重新啟動服務",
	OpenSettings:    "設定與版本管理",
	ViewLogs:        "檢視日誌",
	OpenDataDir:     "開啟資料目錄",
	NotInstalled:    "尚未安裝後端版本",
	NotInstalledTip: "請開啟「設定與版本管理」，設定鏡像/代理（可選）並下載版本。",
	ServiceStopped:  "服務已停止",
	ServiceStarting: "正在啟動服務...",
	ServiceRunning:  "服務執行中：%s",
	FirstStartTip:   "首次啟動會自動下載遊戲 Master 資料，可能需要幾分鐘。",
	Installing:      "正在安裝 %s...",
	DownloadProg:    "下載進度",
	PortFallbackFmt: "首選連接埠 %d 已被佔用，已切換至 %d；首次啟動需下載 Master 資料。",
	PortFallbackRun: "%s（首選連接埠 %d 已被佔用，已切換）",
	CurrentVerFmt:   "目前版本：%s",
	TabOverview:    "總覽",
	TabGeneral:     "一般",
	TabInstances:   "執行個體",
	TabNetwork:     "網路與代理",
	TabVersions:    "版本管理",
	HomeTab:          "首頁",
	OpenTab:          "開啟",
	AddInstance:      "+ 新增執行個體",
	InstanceName:     "名稱",
	SetActive:        "設為目前",
	StartAll:         "全部啟動",
	StopAll:          "停止全部",
	AutoRestart:      "異常結束自動重啟（最多 3 次）",
	ConfirmDelete:    "確認刪除",
	Cancel:           "取消",
	DeleteKeepData:   "僅移除設定，保留資料目錄",
	GitHubTokenLabel: "GitHub Token（可選，避免 60 次/小時限流）",
	CleanUnusedVers:  "清理未用版本",
	CleanResultFmt:   "已清理 %d 個未使用版本",
	BackendUpdateFmt: "有新版本 %s",
	ReloadTab:        "重新整理",
	NoVersionPick:    "未選擇版本",
	KeepOneInstTip:   "至少需要保留一個執行個體",
	DisplayAndStart: "顯示與啟動",
	Language:        "介面語言",
	OpenMode:        "開啟方式",
	PreferredPort:   "首選連接埠",
	AutoStart:       "啟動時自動執行後端服務",
	LaunchAtLogin:   "開機自動啟動",
	DataDirSection:  "資料目錄（SQLite / Master / 日誌）",
	DataDirPh:       "資料目錄路徑",
	DataDirTip:      "後端版本與資料目錄完全分離，升級或回滾版本不會覆蓋資料庫、設定與 Master 資料。",
	AboutAndUpdate:  "關於與檢查更新",
	CheckingUpdate:  "正在檢查啟動器更新...",
	VerPrefixFmt:    "目前版本 v%s",
	SourceAndProxy:  "下載來源、鏡像與代理",
	RepoLabel:       "GitHub 儲存庫（owner/repo）",
	MirrorLabel:     "自訂鏡像前綴（留空直連 GitHub）",
	MirrorDirect:    "直連 GitHub",
	ProxyLabel:      "代理位址（留空不使用，支援 http:// 或 socks5://）",
	ProxyBackend:    "同時讓後端服務使用此代理",
	ChannelAll:      "全部",
	InstalledVers:   "已安裝版本",
	AvailableVers:   "可下載版本（GitHub Releases）",
	DownloadFailed:  "下載失敗：",
	LogsCountFmt:    "執行日誌（%d / %d 行）",
	FilterPh:        "過濾關鍵字...",
}

var jaStrings = Strings{
	LangAuto:        "自動",
	AppTitle:        "Helper Launcher",
	SettingsTitle:   "ランチャー設定",
	LogsTitle:       "実行ログ",
	Platform:        "プラットフォーム",
	Mode:            "モード",
	ModeWebView:     "内蔵 WebView",
	ModeBrowser:     "システムブラウザ",
	SaveSettings:    "設定を保存",
	Saved:           "保存しました",
	Browse:          "選択…",
	OpenDir:         "フォルダを開く",
	OpenLogsDir:     "ログフォルダを開く",
	Clear:           "クリア",
	CopyAll:         "すべてコピー",
	Copied:          "コピーしました",
	Close:           "閉じる",
	Quit:            "終了",
	Delete:          "削除",
	RefreshList:     "更新",
	Download:        "ダウンロード",
	CancelDownload:  "キャンセル",
	UseAndStart:     "使用して起動",
	CheckUpdate:     "更新を確認",
	OpenDownload:    "ダウンロードページへ",
	TestConn:        "接続テスト",
	Testing:         "テスト中...",
	Available:       "接続可能：",
	Failed:          "失敗：",
	Current:         "（現在）",
	Prerelease:      "（プレリリース）",
	ShowMainWindow:  "メインウィンドウを表示",
	OpenInBrowser:   "ブラウザで開く",
	StartService:    "サービス開始",
	StopService:     "サービス停止",
	RestartService:  "サービス再起動",
	OpenSettings:    "設定とバージョン管理",
	ViewLogs:        "ログを表示",
	OpenDataDir:     "データフォルダを開く",
	NotInstalled:    "バックエンドが未インストールです",
	NotInstalledTip: "「設定とバージョン管理」を開き、ミラー/プロキシ（任意）を設定してダウンロードしてください。",
	ServiceStopped:  "サービス停止中",
	ServiceStarting: "サービス起動中...",
	ServiceRunning:  "実行中：%s",
	FirstStartTip:   "初回起動時はゲームの Master データをダウンロードするため数分かかる場合があります。",
	Installing:      "%s をインストール中...",
	DownloadProg:    "ダウンロード進捗",
	PortFallbackFmt: "指定ポート %d は使用中のため %d に切り替えました。初回起動は Master データの取得が必要です。",
	PortFallbackRun: "%s（ポート %d は使用中のため切替済）",
	CurrentVerFmt:   "現在のバージョン：%s",
	TabOverview:    "概要",
	TabGeneral:     "一般",
	TabInstances:   "インスタンス",
	TabNetwork:     "ネットワーク",
	TabVersions:    "バージョン管理",
	HomeTab:          "ホーム",
	OpenTab:          "開く",
	AddInstance:      "+ 新規インスタンス",
	InstanceName:     "名前",
	SetActive:        "現在の対象にする",
	StartAll:         "すべて開始",
	StopAll:          "すべて停止",
	AutoRestart:      "異常終了時に自動再起動（最大 3 回）",
	ConfirmDelete:    "削除を確認",
	Cancel:           "キャンセル",
	DeleteKeepData:   "設定のみ削除しデータフォルダは保持",
	GitHubTokenLabel: "GitHub Token（任意、60回/時の制限回避）",
	CleanUnusedVers:  "未使用バージョンを整理",
	CleanResultFmt:   "%d 個の未使用バージョンを削除しました",
	BackendUpdateFmt: "新版 %s あり",
	ReloadTab:        "更新",
	NoVersionPick:    "バージョン未選択",
	KeepOneInstTip:   "最低 1 つのインスタンスが必要です",
	DisplayAndStart: "表示と起動",
	Language:        "表示言語",
	OpenMode:        "表示方式",
	PreferredPort:   "優先ポート",
	AutoStart:       "起動時にバックエンドを自動開始",
	LaunchAtLogin:   "ログイン時に自動起動",
	DataDirSection:  "データディレクトリ（SQLite / Master / ログ）",
	DataDirPh:       "データディレクトリパス",
	DataDirTip:      "バージョンとデータは完全に分離されており、更新やロールバックでデータや設定は上書きされません。",
	AboutAndUpdate:  "バージョン情報・更新確認",
	CheckingUpdate:  "更新を確認中...",
	VerPrefixFmt:    "現在のバージョン v%s",
	SourceAndProxy:  "ダウンロード元・ミラー・プロキシ",
	RepoLabel:       "GitHub リポジトリ（owner/repo）",
	MirrorLabel:     "カスタムミラー接頭辞（空欄で GitHub 直結）",
	MirrorDirect:    "GitHub 直結",
	ProxyLabel:      "プロキシ URL（空欄で未使用、http:// または socks5://）",
	ProxyBackend:    "バックエンドにもこのプロキシを適用",
	ChannelAll:      "すべて",
	InstalledVers:   "インストール済み",
	AvailableVers:   "利用可能なバージョン（GitHub Releases）",
	DownloadFailed:  "ダウンロード失敗：",
	LogsCountFmt:    "実行ログ（%d / %d 行）",
	FilterPh:        "キーワードで絞り込み...",
}

var koStrings = Strings{
	LangAuto:        "자동",
	AppTitle:        "Helper Launcher",
	SettingsTitle:   "런처 설정",
	LogsTitle:       "실행 로그",
	Platform:        "플랫폼",
	Mode:            "모드",
	ModeWebView:     "내장 WebView",
	ModeBrowser:     "시스템 브라우저",
	SaveSettings:    "설정 저장",
	Saved:           "저장됨",
	Browse:          "선택…",
	OpenDir:         "폴더 열기",
	OpenLogsDir:     "로그 폴더 열기",
	Clear:           "지우기",
	CopyAll:         "전체 복사",
	Copied:          "복사됨",
	Close:           "닫기",
	Quit:            "종료",
	Delete:          "삭제",
	RefreshList:     "새로고침",
	Download:        "다운로드 설치",
	CancelDownload:  "다운로드 취소",
	UseAndStart:     "사용 및 시작",
	CheckUpdate:     "업데이트 확인",
	OpenDownload:    "다운로드 페이지",
	TestConn:        "연결 테스트",
	Testing:         "테스트 중...",
	Available:       "사용 가능: ",
	Failed:          "실패: ",
	Current:         " (현재)",
	Prerelease:      " (사전 릴리스)",
	ShowMainWindow:  "메인 창 표시",
	OpenInBrowser:   "브라우저에서 열기",
	StartService:    "서비스 시작",
	StopService:     "서비스 중지",
	RestartService:  "서비스 재시작",
	OpenSettings:    "설정 및 버전 관리",
	ViewLogs:        "로그 보기",
	OpenDataDir:     "데이터 폴더 열기",
	NotInstalled:    "백엔드가 설치되지 않았습니다",
	NotInstalledTip: "「설정 및 버전 관리」를 열어 미러/프록시(선택)를 설정하고 버전을 다운로드하세요.",
	ServiceStopped:  "서비스 중지됨",
	ServiceStarting: "서비스 시작 중...",
	ServiceRunning:  "실행 중: %s",
	FirstStartTip:   "최초 실행 시 게임 Master 데이터를 다운로드하므로 몇 분이 걸릴 수 있습니다.",
	Installing:      "%s 설치 중...",
	DownloadProg:    "다운로드 진행률",
	PortFallbackFmt: "기본 포트 %d가 사용 중이어서 %d(으)로 전환했습니다. 최초 실행 시 Master 데이터를 받습니다.",
	PortFallbackRun: "%s (기본 포트 %d 사용 중, 전환됨)",
	CurrentVerFmt:   "현재 버전: %s",
	TabOverview:    "개요",
	TabGeneral:     "일반",
	TabInstances:   "인스턴스",
	TabNetwork:     "네트워크 및 프록시",
	TabVersions:    "버전 관리",
	HomeTab:          "홈",
	OpenTab:          "열기",
	AddInstance:      "+ 새 인스턴스",
	InstanceName:     "이름",
	SetActive:        "현재로 설정",
	StartAll:         "모두 시작",
	StopAll:          "모두 중지",
	AutoRestart:      "비정상 종료 시 자동 재시작 (최대 3회)",
	ConfirmDelete:    "삭제 확인",
	Cancel:           "취소",
	DeleteKeepData:   "설정만 제거하며 데이터 폴더는 유지",
	GitHubTokenLabel: "GitHub Token (선택, 시간당 60회 제한 우회)",
	CleanUnusedVers:  "미사용 버전 정리",
	CleanResultFmt:   "미사용 버전 %d개를 정리했습니다",
	BackendUpdateFmt: "새 버전 %s 있음",
	ReloadTab:        "새로고침",
	NoVersionPick:    "버전 미선택",
	KeepOneInstTip:   "최소 1개의 인스턴스가 필요합니다",
	DisplayAndStart: "표시 및 시작",
	Language:        "언어",
	OpenMode:        "열기 방식",
	PreferredPort:   "기본 포트",
	AutoStart:       "시작 시 백엔드 자동 실행",
	LaunchAtLogin:   "로그인 시 자동 시작",
	DataDirSection:  "데이터 디렉터리 (SQLite / Master / 로그)",
	DataDirPh:       "데이터 디렉터리 경로",
	DataDirTip:      "버전과 데이터 디렉터리가 완전히 분리되어 업그레이드/롤백 시 데이터가 덮어쓰이지 않습니다.",
	AboutAndUpdate:  "정보 및 업데이트 확인",
	CheckingUpdate:  "업데이트 확인 중...",
	VerPrefixFmt:    "현재 버전 v%s",
	SourceAndProxy:  "다운로드 소스, 미러 및 프록시",
	RepoLabel:       "GitHub 저장소 (owner/repo)",
	MirrorLabel:     "사용자 지정 미러 접두사 (비워두면 GitHub 직접 연결)",
	MirrorDirect:    "GitHub 직접 연결",
	ProxyLabel:      "프록시 주소 (비워두면 미사용, http:// 또는 socks5://)",
	ProxyBackend:    "백엔드 서비스에도 이 프록시 적용",
	ChannelAll:      "전체",
	InstalledVers:   "설치된 버전",
	AvailableVers:   "다운로드 가능 버전 (GitHub Releases)",
	DownloadFailed:  "다운로드 실패: ",
	LogsCountFmt:    "실행 로그 (%d / %d줄)",
	FilterPh:        "키워드 필터...",
}
