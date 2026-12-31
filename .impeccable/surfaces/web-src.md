---
version: 1
slug: "web-src"
primary_target: "web/src"
related_targets: []
---

# Surface brief — MementoMori 助手（整个应用）

- **Scope:** `web/` 全部 22 个路由页面与全局外壳（Sidebar / Header / MainLayout / 共享 UI）。
- **Mode:** Operate
- **Audience:** 以多账号巡检为主的 MementoMori 玩家；桌面为主，手机可用。
- **Job:** 打开后先回答「今天还剩什么」，再处理账号异常或手动补操作。
- **Constraints:** 保留全部功能页与路由、5 种语言、浅/深色主题、游戏原生图标与名称、手机与低性能设备可用；轻量借鉴游戏本体美术，用户补充「会用一些游戏内的素材」。
- **Chosen:** IMPECCABLE'S PICK — Clothbound Storybook（用户选择，steer：「我会用一些游戏内的素材」）。

## Direction contract

**THESIS:** The helper is the storybook of your accounts: a clothbound volume where today's remaining work reads as a bookmark ribbon, refusing both the neutral SaaS dashboard and a literal game-skin.

**OWN-WORLD:** Teal bookcloth spine (#16333a) with gilt lettering and a ruby ribbon marker; cream rag-paper panes (#f6efdf / #fbf6e8) with hairline tan rules (#d8c9a6); Noto Serif SC display against sans body; ruby (#8f2d3a) primary actions and 3px corners; one cloth texture, one ribbon, nothing else ornamental. Dark mode becomes an ink-blue cloth night edition keeping the same paper/foil grammar.

**STORY:** The player opens the helper, reads "今天还剩什么" in one line, sees each remaining daily item as a ribbon entry with its 前往 action, confirms each account's condition in account bookplates, and acts without ever reading an automation report first.

**FIRST VIEWPORT:** Left 242px cloth spine with gilt wordmark, six chapter groups, ribbon-marked active page and account footer; top bar with account, server time and controls; ruby bookmark ribbon under it listing what remains; serif h1 "今天还剩什么" with 9/14 summary; two-column grid — the daily ledger rows on the left (1.45fr), account plates + resources + automation note on the right; everything above the fold at 1440×900.

**FORM:** Position 1 of 7 grounded directions (IMPECCABLE'S PICK); seed:6fad702fac35c587.

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

## Open decisions

- 账号页为独立路由，沿用同一 bookcloth 页头。
- 游戏内素材沿用现有 AssetManager / OrtegaAtlasManager 精灵，不新增二进制资源。
