# Helper Launcher (NSGo)

基于 [NSGo](https://nsgo.dev/zh/docs) 的纯 Go 全桌面端（Windows / macOS / Linux）轻量启动器。

**特点：**
- 纯 Go 实现，无 QuickJS/Rust 跨边界开销，编译秒级完成。
- 运行时从 GitHub Releases 按当前平台下载 `MementoMori.Api`（支持自定义镜像前缀与 HTTP/SOCKS5 代理）。
- 后端版本目录与用户数据目录完全分离（`cwd` → `data/`，`--contentRoot` → `versions/<tag>/`）。
- 支持系统托盘常驻、**内嵌 WebView 模式 / 系统浏览器模式**热切换、实时日志窗口。

## 开发与打包

```sh
cd launcher2
nsgo dev
nsgo check
nsgo build
```
