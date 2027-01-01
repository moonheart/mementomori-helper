# Changelog

All notable changes to this project are documented here.

## [2.6.0] - 2027-01-01

### 中文

#### 新功能

- **统一自动化策略系统（Automation Routines）**：将每日收菜、定时收菜、自动成长与 7 个限时玩法（竞技场、传说联赛、幻影神殿、商店购买、开启公会 Raid、切换/抽取圣遗物）统一为可自由编排的策略列表；内置 15 套常用模板，支持新建、复制、拖拽排序（含同一步骤重复编排）、立即执行/停止与多账号同步。每条策略拥有独立的步骤参数，并支持按需覆盖账号默认配置（幻影神殿、竞技场、传说联赛）；新增全量 52 个动作的说明弹窗（5 语言国际化）以及可视化 Cron 表达式生成器与下次执行时间预览。
- **账号级优先级执行锁与共享推图/爬塔引擎**：引入 `AccountCoordinator`（`Manual > Scheduled > Background` 优先级队列）与共享 `ClimbService`（逐战加锁、后台刷图与爬塔互斥），避免定时策略、后台挂机与手动操作并发冲突；新增角色保护服务，防止主队与自动编队角色被误用作升星狗粮。
- **编队预设与资源感知智能配队**：新增手动编队与 SQLite 阵容预设管理，支持资源感知智能配队预演（综合装备与符石升级、四属性塔元素限制及锁定装备快照并估算战力）。
- **全新 Web UI 改版与可扩展账号切换器**：采用「Clothbound Storybook」视觉设计与按任务分组的侧边栏导航，重构首页今日清单与运行中任务展示（合并旧独立自动化页）；账号切换菜单新增搜索、在线/离线筛选、当前账号置顶及单账号独立登录/重登/登出。

#### 改进

- **图鉴角色立绘加载占位**：角色图鉴详情左侧立绘加载时显示低清预览、脉冲占位与加载提示，加载完成后淡入显示，加载失败时显示明确的失败图标。
- **2.x 配置无损自动迁移**：升级后自动将旧版 `AutoJobModel` 与 `AutopilotConfig`（含定时规则、禁用项、7 个限时任务、成长步骤参数与推图后再执行步骤）无损迁入统一策略，同时保留旧配置键以便回滚，并新增自动化后端单元测试套件。
- **Helper Launcher（NSGo v0.1.1）**：新增完整英文界面与自动语言检测，日志窗口支持鼠标框选与 `Ctrl+C` 复制，修复关闭窗口时销毁托盘导致进程驻留的问题并改为最小化至托盘。

#### 修复

- 修正前端服务器时间偏移计算以对齐后端约定，解决倒计时与时空洞窟刷新判断偏差。
- 修复幻影神殿奖励加成富文本浅黄色文字在浅色主题下对比度不足的问题。
- 修复设置反序列化时 `List` 字段默认元素被追加重复、2.x 空步骤自动成长配置迁移后误启默认步骤，以及定时任务随机延迟期间提前占用账号锁等问题。

### English

#### New

- **Unified Automation Routines**: consolidated Daily, Hourly, Autopilot/Growth, and all 7 Timed Events (Arena, Legend League, Phantom Temple, Shop Auto-Buy, Guild Raid Open, Gacha Relic Change/Draw) into a single configurable routine studio with 15 built-in templates, drag-and-drop reordering (including duplicate ordered steps), immediate run/stop controls, and multi-account sync. Each routine has independent step options and optional per-routine overrides over account defaults (Phantom Temple, Arena, Legend League), plus an Action Help modal covering all 52 actions in 5 locales and a visual Cron builder with next-run preview.
- **Account-level Priority Coordinator & Shared Climb Engine**: added `AccountCoordinator` (`Manual > Scheduled > Background` priority queue) and shared `ClimbService` (per-fight locking and mutual exclusion between Auto Boss and Auto Tower) to prevent concurrent write conflicts, along with character protection to keep main/auto-deck characters from being consumed as rank-up fodder.
- **Manual Team Formation, SQLite Presets & Resource-Aware Team Planner**: added manual team editing with SQLite presets and a read-only resource-aware team planner that evaluates gear/sphere upgrades, four-element tower restrictions, locked equipment snapshots, and estimated battle power.
- **Web UI Redesign & Scalable Account Switcher**: applied the Clothbound Storybook redesign with task-grouped sidebar navigation and a rebuilt dashboard surfacing today's checklist and active tasks (retiring the standalone automation page); added a scalable account switcher with search, online/offline filtering, current-account pinning, and per-account login/relogin/logout.

#### Improvements

- **Gallery Portrait Loading Placeholder**: the character gallery detail portrait now shows a blurred low-res preview, pulsing placeholder, and loading spinner while loading, fades in when ready, and falls back to an explicit error icon on failure.
- **Lossless 2.x Auto-Migration**: automatically migrates legacy `AutoJobModel` and `AutopilotConfig` settings (Crons, disabled actions, 7 timed jobs, growth step options, and post-climb repeat steps) into unified routines while keeping legacy DB keys intact for safe rollback, backed by a new backend xUnit test suite.
- **Helper Launcher (NSGo v0.1.1)**: added a full English UI with locale auto-detection, selectable/copyable logs (`Ctrl+C`), and improved tray stability (closing the main window hides to tray instead of stranding a windowless process).

#### Fixes

- Aligned frontend server time offset calculation with backend conventions, fixing countdowns and Cave refresh checks.
- Stripped low-contrast pale-yellow game rich-text colors on Phantom Temple bonus period notices for readable light-theme contrast.
- Fixed list-property duplication during settings deserialization, guarded empty 2.x autopilot steps during migration so default steps are not unexpectedly enabled, and moved scheduled job random jitter outside the account lock.

## [2.5.0] - 2026-12-29

Compared with v2.4.0.

### 中文

#### 新功能

- **网络诊断**：账号页新增一键网络诊断，从后端依次检测 DNS 解析、TLS 握手分段耗时与 TLS 版本强制、HTTP/1.1 与 HTTP/2 版本矩阵、逐 IP 与 IPv6 连通性、控制组站点及真实登录前置接口，给出规则化的结论提示，并可一键复制或下载英文文本报告，用于排查“已启用 HTTP/2 仍登录失败”等网络问题。
- **设置复制与批量编辑**：可在账号之间复制/粘贴设置，也可一次编辑多个账号；同一游戏账号可以在多个世界同时运行，账号页会把其他世界的角色展示在其游戏账号之下，而不是当作独立账号，并修复了新世界账号默认设置、世界登录/切换失败提示和重复会话等问题。
- **Helper Launcher（NSGo）**：新增跨平台（Windows / macOS / Linux）纯 Go 轻量启动器，从 GitHub Releases 按平台下载并启动助手后端（支持自定义镜像与 HTTP/SOCKS5 代理），版本目录与用户数据分离，支持系统托盘、内嵌 WebView／系统浏览器模式热切换和实时日志窗口。

### English

#### New

- **Network diagnostics**: added a one-click diagnostics panel on the Accounts page that probes, from the backend, DNS resolution, TLS handshake phases and forced TLS versions, the HTTP/1.1 vs HTTP/2 version matrix, per-IP and IPv6 connectivity, control targets, and the real login bootstrap API. It shows rule-based hints and can copy or download an English text report, to help diagnose cases like "login still fails even with HTTP/2 enabled".
- **Copy/paste settings & multi-world accounts**: settings can now be copied/pasted between accounts and edited for several accounts at once, and one game account can run on several worlds simultaneously. Other-world characters are shown under their game account on the Accounts page instead of as separate accounts, with fixes for new world-account defaults, world login/switch failure reporting, and duplicate-session guards.
- **Helper Launcher (NSGo)**: added a cross-platform (Windows / macOS / Linux) lightweight launcher in pure Go that downloads and runs the helper backend for the current platform from GitHub Releases (with custom mirror prefix and HTTP/SOCKS5 proxy support), keeps version and user-data directories separate, and supports a tray icon, hot-switching between embedded WebView and system-browser modes, and a live log window.

## [2.4.0] - 2026-12-27

Compared with v2.3.0.

### 中文

#### 新功能

- **Live2D 角色预览器**：在图鉴和角色详情弹窗中新增全屏 Live2D 预览，支持游戏默认背景、HiDPI 渲染、平行特效层（`EF_Idle` / `Loop*`）、视线/头部跟随、自动眨眼、表情叠加、语音播放与口型同步（含预加载提示），并完整支持双子角色（`TypeB`）的独立口型、眨眼与表情驱动。
- **角色图鉴**：新增图鉴页面（档案 / 回忆 / 交谈 / 秘仪 / 独白 / 角色曲），支持音视频资源与 JP/EN 音源切换。
- **公会战（GvG）**：新增本地与全局 GvG 接口（`GvgSessionManager` / `GvgController`），以及地图、侦察、分组和排行弹窗。
- **资产下载器**：新增纯 C# `Live2dMotionConverter` 与 `Live2dTimelineConverter`，支持导出 Live2D `.motion3.json` 动作与完整 `timeline.json`（含闭眼/笑眼、视线偏移、口型目标等轨道）。

#### 改进

- 对齐 Unity 原生元数据与预制体参数：重做 9-slice 图标边框、武具 / 道具 / 符石图标（含等级与数量角标），以及宽框角色头像（`CharacterWideFrame`）。
- 重做每周特报排版（边框、队伍行、Boss 图标），并完善最近活动、每周特报、公会、GvG 与洞窟界面的国际化。
- API 新增 Live2D 资产代理与 `CubismMoc` 回退转换接口，放行音视频资源并支持 `raw` 上游。
- 前端以生成类型替换手写 DTO，并重新生成 TypeScript 类型与 RPC 客户端。

#### 修复

- 战斗力与战斗参数计算严格对齐游戏反编译逻辑（修正元素加成、保留负初始属性、修正生命值与伤害强化显示，并展示基础属性贡献）。
- 修正武具与道具使用真实 `iconId`、稀有度边框以及 LR+ 星级显示。
- 修正 `CharacterIcon` 角标行高，以及 AssetDownloader 的 Docker 运行时 DI 问题。

### English

#### New

- **Live2D Viewer**: added a fullscreen Live2D preview dialog in Picture Book and Character Detail with the default game background, HiDPI rendering, parallel effect layers (`EF_Idle` / `Loop*`), eye/head tracking, auto-blink, emotion overlays, voice playback with lip sync (including preload spinner), and independent twin-character (`TypeB`) mouth, blink, and emotion drivers.
- **Picture Book**: added the Picture Book gallery page (Profile / Memories / Conversations / Arcana / Monologues / Song) with audio/video support and JP/EN switching.
- **Guild Battle (GvG)**: added Local/Global GvG API endpoints (`GvgSessionManager` / `GvgController`) along with map, scout, groups, and ranking dialogs.
- **Asset Downloader**: added pure-C# `Live2dMotionConverter` and `Live2dTimelineConverter` to export `.motion3.json` motions and full `timeline.json` data (including eye close/grin, look offsets, and mouth open targets).

#### Improvements

- Aligned UI icons with Unity metadata and prefabs: 9-slice rarity frames, equipment/item/rune icons (with level and count badges), and `CharacterWideFrame`.
- Redesigned Weekly Topics layout with frames, team rows, and boss icons, and internationalized Recent Event, Weekly Topics, Guild, GvG, and Cave UIs.
- Added Live2D asset proxy and `CubismMoc` fallback endpoint in API, allowed audio/video assets, and added the `raw` upstream.
- Replaced hand-written frontend DTO interfaces with generated types and regenerated the RPC client.

#### Fixes

- Aligned battle power and battle parameter calculations with decompiled game logic (element bonus, negative initial base values, HP and damage enhance display, and base stat contributions).
- Fixed equipment/item `iconId`, rarity frames, and LR+ star display.
- Fixed `CharacterIcon` overlay line-height and AssetDownloader Docker runtime DI.

## [2.3.0] - 2026-12-27

Compared with v2.2.2.

### 中文

#### 新功能

- **活动门户**：首页「活动」图标现在可点击打开，直接查看当前开放的活动列表、红点提示、剩余时间与未开放倒计时，并可跳转到对应功能。
- **版画拼图任务**：从活动门户点击即可打开，支持查看 3×3 拼图进度、行列连线宝箱、版画分页、任务进度并直接领取奖励。
- **限时签到奖励**：首页「活动签到奖励」图标和活动门户入口均可点击打开，支持领取每日奖励与累计登录特别奖励。
- **每周特报**：首页「每周特报」图标现在可点击打开，查看各属性培育第一名（点击可看该属性 Top 20 战力排行与个人排名）、古竞技场 / 巅峰竞技场（连胜、使用率、精彩战斗）、主线冒险统计，以及在每周市集直接领取免费奖励或购买商品。
- **查找并加入公会**：尚未加入公会时，「公会」页面支持浏览推荐公会、公会排行、按公会 ID 搜索，并可直接加入或发送申请。
- **公会讨伐战统一开关**：新增统一开关，可同时控制每日和每小时任务是否跳过公会讨伐战。
- **Web UI 改版**：新增主题切换、分页设置、定时任务编辑器与日志停靠栏。
- **新版本提醒**：首页自动检查 GitHub 最新发布，有新版本时显示更新提示横幅。
- **使用好友码**：新增「使用好友码」操作。

#### 改进

- 跟进游戏版本至 **5.5.0**。
- 自动任务在活动期间也会识别仅放在活动门户里的「版画拼图任务」和「限时签到奖励」，避免漏领。
- 幻影神殿（时空洞窟）选关奖励权重改为按当前关卡实时计算，并修正无密码开房行为与官方客户端一致。
- 补齐多项与旧版一致的功能与界面选项（迷宫、公会、手动操作、竞技场筛选、遗物排序、装备/战报/商店等）。
- 更新 README 与新版界面截图。

#### 修复

- 提升多账号同时运行时的网络连接稳定性（减少连接异常与会话掉线）。
- 统一前端错误提示，报错信息更清晰易排查。
- 修复多项界面交互、战报清理与时间显示问题。

### English

#### New

- **Event Portal**: the Event icon on the dashboard is now clickable, showing active events, red badges, remaining/upcoming countdowns, and quick jumps.
- **Panel Mission**: open directly from the Event Portal to view the 3×3 puzzle grid, 6 row/column bingo chests, sheet tabs, mission progress, and claim rewards.
- **Limited Login Bonus**: open from either the dashboard icon or the Event Portal banner to claim daily rewards and the cumulative login bonus.
- **Weekly Topics**: the Weekly Topics icon on the dashboard is now clickable, showing the top character per element (click to view the Top 20 ranking and your rank), Battle/Legend League stats and highlights, Main Quest stats, and the Weekly Market for claiming/buying items.
- **Find & Join Guild**: when not in a guild, the Guild page now lets you browse recommended guilds, view guild rankings, search by guild ID, and join or apply directly.
- **Guild Raid switch**: a single switch to stop Guild Raid in both daily and hourly jobs.
- **Web UI refresh**: added theme toggle, tabbed settings, schedule editor, and log dock.
- **Update banner**: checks GitHub releases on the dashboard and notifies you when a new version is available.
- **Use friend code**: added an action to redeem a friend code.

#### Improvements

- Updated compatibility to game version **5.5.0**.
- Automated tasks now also pick up Panel Missions and Limited Login Bonuses that only appear inside the Event Portal.
- Temple of Illusions (Local Raid) now normalizes reward weights dynamically from the current quests and matches the official client when hosting an open room.
- Improved feature and UI parity with the legacy version across Cave, Guild, manual actions, PvP filters, relic sorting, and equipment/battle-log/shop controls.
- Refreshed README and screenshots for the React UI.

#### Fixes

- Improved network stability when running multiple accounts (fewer connection failures and unexpected logouts).
- Unified error reporting in the Web UI with clearer messages.
- Fixed multiple UI interaction, battle log cleanup, and timestamp issues.

## [2.2.2] - 2026-11-01

Compared with v2.2.1.

### 中文

#### 新功能

**幻影神殿（设置 → 社交）**

- 「找不到房间就自己开房单刷」改为开关，**默认关闭**：关闭时等不到房间就放弃（恢复 2.2 之前的行为，小号继续等主号的房间）；打开才会自己开房单刷。
- 「等待房间时间」改为可配置，默认 10 分钟。
- 「进房后多久没开战就退出换个房间」改为可配置，默认 3 分钟，账号不会再有卡在死房间里的情况。
- 「自己开房连输几次就停」改为可配置，默认 3 次，`0` = 不停。
- 「整个任务最长跑多久」可配置，默认 20 分钟，防止账号卡在任务里。
- 「等不到房间 / 连败太多时降低一级关卡继续」开关，以及「在同一关卡等多少分钟后降」时间，默认 3 分钟；降低时活动关和普通关都会考虑。
- 「关卡等级」可手动指定，默认 `0` = 按奖励自动选择；低等级小号可以固定打某个等级，该等级不存在时用最接近的低级。

**Tamamo**

- 支持 tamamo.dev 的账号专用 key（账号菜单 → Issue Dedicated Key → Issue / Reissue → Copy），随请求发送 `X-Api-Auth-Token`，和原有的 `ApiKey` / `X-Auth-Token` 并存。
- 队伍页的提示从「在 F12 里从 localStorage 复制 token」改为账号菜单的操作步骤，并配上三张示意图（key 已打码），五种语言均已翻译。
- 专用 key 只显示一次、不过期；重新发行会让旧的失效。

#### 改进

- **默认语言改为简体中文**：之前首次打开是英文，现在界面直接是简体中文；词条缺失时仍回退到英语。
- **多语言补全**：`jaJP` 591 条、`koKR` 591 条、`zhTW` 593 条此前缺失，只能显示英文；现在五种语言都是完整的 1323 条。
- 修掉 7 个在游戏文本里根本不存在的 key（`[Loading]`、`[NoData]`、`[GuildDetailDialogTitle]`、`[GuildFameLabel]`、`[GuildTowerMaxFloorLabel]`、`[GuildDescriptionLabel]`、`[CommonReloadButtonLabel]`），之前会把这些原始 key 直接显示在界面上。
- 语言菜单改为按支持列表生成，顺序为 简体中文 / 繁體中文 / English / 日本語 / 한국어。

#### 修复

- **切换语言后界面立即更新**，不再需要刷新页面：`t` 在语言或词典变化时换新引用，所有订阅它的组件和依赖 `t` 的 memo/effect 自动重算；同时修掉快速连续切换时，先发出的旧语言请求晚到后覆盖新语言的问题。
- **部分语言显示空白**：游戏文本里有些语言（`zhCN` 430 条、`zhTW` 674 条、`koKR` 696 条、`jaJP` 82 条，其余语言上千条）是空字符串，界面会出现空白；接口现在用英语补齐缺失或为空的条目，前端 `t()` 也不再命中空串。
- **本地化接口性能**：不再每次请求都重新读取并反序列化 3 万条文本；缓存以 Master 文件的修改时间为准，Master 数据更新后自动重读，不需要重启。

#### 其他

- 新增 `scripts/locale-tools.mjs`（`pnpm locale:check` / `pnpm locale:missing`）：检查各语言覆盖率、列出缺失 key、导入导出待翻译 JSON，并可与游戏 Master 数据交叉核对。

### English

#### New

**Temple of Illusions (Settings → Social)**

- "Host a room and run it solo when no room is found" is now a switch, **off by default**: alts keep waiting to join your main's room like before 2.2, and only host when you turn it on.
- "Keep looking for a room for (minutes)" is now configurable, default 10.
- "Leave a room that doesn't start after (minutes)" is now configurable, default 3, so an account no longer sits in a dead room.
- "Stop after this many losses in a row" is now configurable, default 3, `0` = never.
- "Stop the whole task after (minutes)" is configurable, default 20, so no account gets stuck.
- "Try a lower quest instead of stopping" switch, plus "minutes on one quest before trying a lower one" (default 3); both event and normal quests are considered when dropping.
- "Quest level" can be pinned, default `0` = pick automatically by rewards; useful for low-level alts. If that level does not exist, the closest lower one is used.

**Tamamo**

- Support the per-account dedicated key (account menu → Issue Dedicated Key → Issue / Reissue → Copy), sent as `X-Api-Auth-Token` alongside the existing `ApiKey` / `X-Auth-Token` headers.
- The team page no longer tells you to dig the token out of localStorage in F12; it now shows the account-menu steps with three screenshots (key blacked out), translated into all five languages.
- The dedicated key is shown only once and never expires; reissuing cancels the old one.

#### Improvements

- **Simplified Chinese is now the default**: the UI used to start in English; it now starts in Simplified Chinese, with English still used when an entry is missing.
- **Completed the translations**: 591 `jaJP`, 591 `koKR` and 593 `zhTW` strings were missing and fell back to English; all five languages now define the full 1323 keys.
- Fixed 7 keys that do not exist in the game data and were rendered as raw text (`[Loading]`, `[NoData]`, `[GuildDetailDialogTitle]`, `[GuildFameLabel]`, `[GuildTowerMaxFloorLabel]`, `[GuildDescriptionLabel]`, `[CommonReloadButtonLabel]`).
- The language menu is generated from the supported list: Simplified Chinese / Traditional Chinese / English / Japanese / Korean.

#### Fixes

- **Switching the language updates the UI immediately**, with no reload: `t` gets a new identity whenever the language or the dictionary changes, so subscribers and `t`-based memo/effect dependencies recompute. Also fixed a fast switch being overwritten by a late response for the previous language.
- **Blank labels in some languages**: a number of master entries are empty strings (`zhCN` 430, `zhTW` 674, `koKR` 696, `jaJP` 82, thousands in the other languages), which rendered as blank text. The API now fills missing or empty entries with English, and `t()` no longer returns an empty string.
- **Localization endpoint performance**: no longer re-reads and deserializes 30k rows on every request. The cache is keyed on the master file's timestamp, so updated master data is picked up without a restart.

#### Other

- Added `scripts/locale-tools.mjs` (`pnpm locale:check` / `pnpm locale:missing`): coverage report, missing-key listing, pending-translation import/export, and cross-checks against the game master data.


## [2.2.1] - 2026-10-31

### 中文

- Web: 支持动态反向代理前缀。前端使用 `<base href>` + `document.baseURI` 推导 base path，资源、路由、API、SignalR 都会跟随 nginx 的 `/数字/` 前缀，不再需要重新构建。
- API: 运行时加载 `appsettings.user.json`。优先级为 `appsettings.json` < `appsettings.user.json` < 环境变量 < 命令行，升级覆盖 `appsettings.json` 不会丢失用户启动配置。
- CI: GitHub Release 自动附带 `CHANGELOG.md` 中对应版本的更新日志。

### English

- Web: support dynamic reverse-proxy prefixes. The frontend derives its base path from `<base href>` and `document.baseURI`, so assets, routes, API calls, and SignalR follow nginx `/port/` prefixes without rebuilding.
- API: load `appsettings.user.json` at runtime. Precedence is `appsettings.json` < `appsettings.user.json` < environment variables < command line, so upgrading no longer loses user-managed startup settings.
- CI: GitHub Releases now include the matching changelog section from `CHANGELOG.md`.

## [2.2.0] - 2026-10-31

Compared with v1.14.2.

### 中文

#### 重要变更

- **架构重构**：从 Blazor Server 重构为「独立 ASP.NET Core API + React Web UI」；Android 客户端从旧 MAUI 版本迁移到新的 API + Web UI 架构。
- **旧配置一次性导入**：新版本不再在运行时读取旧 `appsettings.user.json` 里的账号和任务配置。首次启动且数据库没有账号时，会自动检测并导入旧配置；也可以手动执行 `--import-legacy`。
- **设置改为按账号存储**：旧的全局 `GameConfig` 会复制到每个账号，`PlayersOption` 会通过登录解析的 PlayerId 映射到账号。
- **部分旧字段不再支持**：`DungeonBattleRelicSort`、`RecordBattleLog` / `BattleLogDir`、`ServerUrl`、`ShopDiscountPercent`、`CharacterFilter.BattleParameterType`、`FilterStrategy.PropertyMoreThanSelf` 等；导入时会列在“未导入”清单里。
- **Android 客户端重构**：从旧 MAUI 版本迁移为直接内置 API + Web UI 的新 Android 版本；功能与网页版一致，保留前台服务保活和通知栏停止。发布沿用同一包名/签名，通常可直接覆盖安装旧版 APK。
- **默认端口变化**：`dotnet run` 使用 `http://localhost:5127`；发布包启动脚本使用 `http://localhost:5290`；Docker 容器内监听 8080，仓库自带的 compose 映射到宿主机 5290。旧 `appsettings.user.json` 里的 Kestrel 配置不再生效，改端口请使用 `ASPNETCORE_URLS` 或 `appsettings.json` 的 `Kestrel`。
- **AutoLogin 保留旧语义**：旧配置里 `AutoLogin=false` 的账号，导入后仍需手动登录一次。

#### 新功能

- **全新 Web UI**：账号、仪表盘、角色、装备、道具、商店、召唤、战斗、PVP、无穷之塔、任务、战斗记录、公会、好友、幻影神殿、时空洞窟、祈愿之泉、队伍强度、Autopilot、自动化设置。
- **多账号**：支持 ClientKey / 引继密码添加账号、切换世界、按账号独立配置和任务。
- **自动化任务**：每日/每小时任务、Cron 配置、按动作开关；竞技场/传奇竞技场目标策略；时空洞窟、本地团队战、悬赏、商店、抽卡、公会、好友等自动化。
- **Autopilot**：抽卡 → 升星 → 组队 → 等级链接 → 升级/装备/强化 → 推图/爬塔；带成长记录、进度曲线、Tamamo 队伍强度和卡池建议。
- **后端能力**：REST API、SignalR 任务日志/本地团队战 Hub、Swagger（开发环境）、Master 二进制数据同步、图片资源缓存、战斗日志入库、文件日志。
- **Web 体验**：简中/繁中/日/韩/英多语言，深色模式。

#### 改进与修复

以下为 v1.14.2 之后的变化：

- 悬赏任务：Claim All 未解锁时改为逐个领取；祈愿之泉列表未加载时重抽不再无效。
- 本地团队战：没有可加入的房间时自动开房；单刷连输 3 次后停止。
- 每日/每小时任务读取角色回忆。
- Master 表默认返回空集合而不是 null，减少 KeyNotFound。
- Web：等待后端自动登录完成后再渲染；移动端头部更紧凑。
- Android：内容避开系统栏，状态栏跟随页面主题。
- 设置：前后端配置 key 统一，修复未类型化设置被写成 `{"ValueKind":...}` 的问题；新增旧 key 只读回退。

#### 升级说明

1. 备份旧 `appsettings.user.json`。
2. 用新版本启动；如果数据库没有账号，会自动检测同目录或旁边 `MementoMori.WebUI` 下的旧配置并导入。
3. 自动导入没触发时，手动执行：

   ```bash
   MementoMori.Api --import-legacy <path-to-appsettings.user.json> --dry-run
   ```

   确认无误后去掉 `--dry-run` 再执行一次。

4. 导入不会修改旧 JSON，结果写入 `mementomori.db`；`AutoLogin=false` 的账号需要手动登录一次。
5. 旧 `BattleLogs/` 里的 JSON 不会导入；`Master/` 缓存可以继续复用。
6. 数据库已有账号时默认不会重复导入，需要覆盖请加 `--force`。
7. Docker 用户把旧配置放到 `/data/appsettings.user.json` 即可被自动检测。

#### 已知限制

- 一个账号有多个角色时，只导入其中一个角色的玩家配置，其余会列在 warning 里。
- `PlayersOption` 的 PlayerId 与账号 UserId 没有直接映射，需要联网解析；离线时只导入账号和全局配置。
- `AutoLogin` 目前只能通过导入值或数据库修改，前端还没有开关。
- 旧 `BattleLogs`、`DungeonBattleRelicSort`、`ServerUrl` 等不在本次导入范围内。

### English

#### Breaking Changes

- **Architecture rewrite**: rebuilt from Blazor Server into a standalone ASP.NET Core API + React web UI. The Android client is migrated from the legacy MAUI app to the new API + web UI architecture.
- **One-time legacy config import**: the new version no longer reads accounts and job settings from the old `appsettings.user.json` at runtime. On first start, when the database has no accounts, it auto-detects and imports the legacy config. You can also run `--import-legacy` manually.
- **Per-account settings**: the legacy global `GameConfig` is copied to every account, and `PlayersOption` entries are mapped to accounts via PlayerIds resolved at login.
- **Some legacy fields are no longer supported**: `DungeonBattleRelicSort`, `RecordBattleLog` / `BattleLogDir`, `ServerUrl`, `ShopDiscountPercent`, `CharacterFilter.BattleParameterType`, `FilterStrategy.PropertyMoreThanSelf`, etc. These are listed in the "not imported" report.
- **Android client rebuilt**: migrated from the legacy MAUI app to a new Android app that embeds the API + web UI. It keeps the on-device server, foreground service keep-alive, and notification stop action. The release uses the same package name and signing key, so it can usually be installed over the old APK.
- **Default port changes**: `dotnet run` uses `http://localhost:5127`; the published start scripts use `http://localhost:5290`; the Docker container listens on 8080 and the bundled compose file maps it to 5290 on the host. Kestrel settings in the old `appsettings.user.json` no longer apply; use `ASPNETCORE_URLS` or `Kestrel` in `appsettings.json` to change the port.
- **AutoLogin keeps its legacy per-account meaning**: accounts with `AutoLogin=false` still require a manual login after import.

#### New Features

- **New web UI**: Accounts, Dashboard, Characters, Equipment, Items, Shop, Gacha, Battle, PvP, Infinite Tower, Missions, Battle Logs, Guild, Friends, Phantom Temple, Time Space Cave, Wishing Fountain, Team Tiers, Autopilot, and Automation settings.
- **Multi-account**: add accounts by ClientKey or transfer password, switch worlds, and keep settings and jobs per account.
- **Automation**: daily/hourly jobs, cron configuration, per-action toggles; Arena/Legend League target strategies; automation for Time Space Cave, Local Raid, Bounty Quest, Shop, Gacha, Guild, Friends, and more.
- **Autopilot**: gacha → rank up → team build → level link → level up/equipment/reinforcement → quest/tower climbing; includes a growth feed, progress chart, Tamamo team tiers, and banner advice.
- **Backend capabilities**: REST API, SignalR hubs for job logs and Local Raid, Swagger (development), Master data binary sync, asset cache, battle logs stored in SQLite, and file logging.
- **Web experience**: five languages (Simplified Chinese, Traditional Chinese, Japanese, Korean, English) and dark mode.

#### Improvements and Fixes

Changes since v1.14.2:

- Bounty Quest: claim rewards one by one when Claim All is locked; reroll no longer does nothing before the Wishing Fountain list is loaded.
- Local Raid: host a room when no room is available; stop solo runs after 3 losses.
- Daily/hourly jobs read character memories.
- Master tables return empty collections instead of null, reducing KeyNotFound errors.
- Web: wait for backend auto-login to finish before rendering; more compact mobile header.
- Android: content clears the system bars; status bar follows the page theme.
- Settings: unified frontend/backend keys; fixed untyped settings being stored as `{"ValueKind":...}`; added read-only fallbacks for legacy keys.

#### Upgrade Notes

1. Back up the old `appsettings.user.json`.
2. Start the new version. If the database has no accounts, it auto-detects the legacy config in the working directory or a sibling `MementoMori.WebUI` folder and imports it.
3. If auto-import does not trigger, run:

   ```bash
   MementoMori.Api --import-legacy <path-to-appsettings.user.json> --dry-run
   ```

   Review the report, then run it again without `--dry-run`.

4. Import does not modify the old JSON. Data is written to `mementomori.db`. Accounts with `AutoLogin=false` still need a manual login.
5. Old JSON files in `BattleLogs/` are not imported. The `Master/` cache can be reused.
6. If the database already has accounts, import is skipped unless `--force` is used.
7. Docker users can place the old config at `/data/appsettings.user.json` for auto-detection.

#### Known Limitations

- If an account has multiple characters, only one character's player config is imported; the others are listed in warnings.
- `PlayersOption` PlayerIds have no direct mapping to account UserIds and require online resolution. Offline imports only accounts and global settings.
- `AutoLogin` can currently only be set by import or directly in the database; there is no UI toggle yet.
- Old `BattleLogs`, `DungeonBattleRelicSort`, `ServerUrl`, etc. are not imported.
