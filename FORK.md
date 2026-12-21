# FORK

本仓库是 [`arcsin1/oh-my-ppt`](https://github.com/arcsin1/oh-my-ppt) 的本地分叉，用于构建可离线运行的 Windows 版本。
分叉只做构建链路修补，业务代码保持与上游一致，保证随时可以 rebase。

## 与上游的差异

| 文件 | 变更 |
| --- | --- |
| `package.json` | 新增 `build:portable` 脚本（一行） |
| `scripts/build-portable.mjs` | 构建编排：vite 构建、electron-builder 出解包目录、官方 asar 打包、产物校验 |
| `scripts/verify-asar.mjs` | 产物门禁：解析 asar 头部，校验入口可用 |
| `FORK.md` | 本文件 |
| `MCP.md` | MCP 接入说明：地址、令牌、工具清单、客户端配置 |
| `resources/ffmpeg/ffmpeg.exe` | 本地放置，已在 `.gitignore` 中排除 |

商业安装包独有的资源（`resources/layouts`、`resources/assistant-plugins`、`resources/presenter-sync.js`、`resources/tutorial`、额外样式包）与 MCP 服务不属于 Apache-2.0 仓库内容，不复制进分叉。

## 构建

```bash
pnpm install
node scripts/build-portable.mjs
```

流程：`electron-vite build` → `electron-builder --dir -c.asar=false` → `@electron/asar pack` → `verify-asar`。
产物：`dist/win-unpacked/ohmyppt.exe`，免安装，直接运行。

`resources/ffmpeg/ffmpeg.exe` 必须存在，否则 `build/after-pack.cjs` 会拒绝打包。该文件被仓库忽略，需自行放置 win64 版 ffmpeg。

## 为什么自己打 asar

`electron-builder` 自带的 `app-builder`（Go 实现）在 Windows 上写出的 `app.asar` 会出现偏移漂移：
实测 `package.json` 条目比真实位置少 292 字节，指向了 `index.html` 的尾部。
Electron 读取入口失败后直接 `exit 1`，不写日志、不报错。同参数不同批次结果不一致（一次正常、一次损坏）。

因此构建时关闭 electron-builder 的 asar 写入（`-c.asar=false`），改用官方 `@electron/asar`（纯 JS）打包，
再用 `scripts/verify-asar.mjs` 校验：头部 JSON 合法、`package.json` 可解析、`main` 指向的文件存在。

## 升级上游

```bash
git fetch upstream
git rebase upstream/main
node scripts/build-portable.mjs
```

冲突面只有 `package.json` 的一行与 `scripts/` 下的两个新增文件。构建结束必须看到 `[verify-asar] OK`。

## 与商店版的能力对照

| 能力 | 本分叉（源码构建） | 商店安装包 | 证据 |
| --- | --- | --- | --- |
| 授权激活 | 无 | 有（Ed25519 本机码） | 源码 `license:` / `ed25519` / `MachineGuid` 检索 0 命中 |
| 账号体系 | 无 | 有 | 源码 `account:` 通道 0 命中 |
| MCP 服务（外部 Agent 调用） | 8 工具（含 `generate_deck` / `add_page`，见 PORTING.md） | 有，含生成与授权门禁 | `src/main/mcp/server.ts` |
| 样式包 | 85 套 | 166 套 | `resources/styles` |
| 版式库 | 32 个内置 master | 173 个资源包 | `src/shared/layout-master.ts` / 商店包 `resources/layouts` |
| 桌面自动化插件 | 无 | 3 个 | 商店包 `resources/assistant-plugins` |
| 演示同步 | 无 | 有 | 商店包 `resources/presenter-sync.js` |
| 新手教程会话 | 无 | 有 | 商店包 `resources/tutorial` |
| Agent 运行时 | 主进程内 | 独立进程 + 本地 HTTP 服务 | `src/main/agent-runtime` / 商店包 `resources/runtime` |
| Tailwind 运行时 | v3 | v4 | `resources/tailwindcss.v3.js` / `v4.js` |

核心创作链路一致：生成、编辑、导出 PPTX/PDF/图片、样式导入都由同一份源码提供。
MCP 服务、版式资源包、桌面自动化插件、演示同步、账号体系属于商店版独有实现。

`userData` 与商店版共用（同一 appId），本机已存在的 166 套样式会被源码构建直接继承；换到干净机器首次运行只会安装仓库自带的 85 套。

## 网络依赖

| 场景 | 目标 | 是否阻塞使用 |
| --- | --- | --- |
| 更新检查 | `https://www.ohmyppt.cc/version.json` | 否，8 秒超时后静默继续 |
| 文本/图像/视频生成 | 用户自填的模型端点 | 是，需要用户提供 API Key |
| 模型列表拉取 | 用户自填端点 | 否，仅设置页手动触发 |
| 图表兜底 | `https://cdn.bootcdn.net/.../chart.umd.min.js` | 否，仅在 webview 未注入本地 `chart.v4.js` 时触发 |
| 帮助与文档链接 | `ohmyppt.cc` / `gwfh.mranftl.com` | 否，点击才访问 |

源码内无埋点、无账号、无授权服务器调用。

## 优化空间

| 项 | 现状 | 可能做法 |
| --- | --- | --- |
| 首屏时间 | 日志显示 `logger initialized` 到 `styles initialized` 约 3.8 秒，期间不建窗口 | `application.ts` 去掉 `await stylesReadyPromise`，让样式同步在后台进行 |
| 样式同步 | 每次启动逐条 upsert 166 套样式并回填会话快照 | 按内容哈希跳过、批量事务、限流并发 |
| 产物体积 | `app.asar` 164 MB，含 darwin/linux 原生二进制与 slide-pack | `files` 白名单裁掉非 win32 资源，约省 31 MB |
| 离线图表 | webview 缺 Chart 时回落到 bootcdn | 改为注入本地 `resources/chart.v4.js` |
| 更新检查 | 每次启动发起 8 秒超时的外部请求 | 离线环境可通过配置关闭 |
