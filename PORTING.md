# PORTING

商业版能力的移植矩阵。原则：**代码能力自研重写，内容资产不复制**。

## 分类

| 类别 | 处理方式 | 理由 |
| --- | --- | --- |
| 代码能力（MCP、同步、插件、教程） | 在 Apache-2.0 源码上重写 | 功能可等价实现，不触碰对方代码 |
| 内容资产（布局包、样式包、插件脚本、presenter-sync.js） | 不复制，只能原创或放弃 | 属于作者版权作品，不在开源许可内 |
| 授权门禁 | 不移植 | 开源构建不需要它 |
| 账号与云端 | 不移植 | 依赖作者后端 |

## 矩阵

| 能力 | 商业版 | 本分叉现状 | 自研路径 | 估价 |
| --- | --- | --- | --- | --- |
| MCP 服务 | 独立进程，工具含生成、编辑、导出、账号 | 9 工具：只读 4 + `generate_deck` / `add_page` / `export_deck` / `get_job` / `list_plugins` | 见下节 | edit 剩余 2 天 |
| 演示同步 | `presenter-sync.js` + 远程控制 | 已实现局域网遥控（PIN 鉴权） | 已落地 | 完成 |
| 桌面自动化插件 | 3 个脚本（Win/macOS） | 已实现插件宿主（清单 + 确认执行） | 按需写脚本 | 完成 |
| 新手教程 | 预置教程会话 | 无 | 原创示例项目 + 引导 | 1–2 天 |
| 版式库 | 173 个资源包（另有 32 个内置 master 的旧口径） | **189 个布局**（27 基础 × 6 构图方向 + 基础），每类意图 21 个 | 参数化展开，`src/shared/layout-master-variants.ts` | 已超越 |
| 样式包 | 166 套 | 85 + 3 套原创（霁青留白、玄武岩、晨雾橘） | 原创或适配开源主题 | 每套 0.5–1 天 |
| Agent 运行时拆分 | 独立 utility process + HTTP | 主进程内 | 不建议跟进 | 风险高、收益低 |
| Tailwind 运行时 | v4 | v3 | 跟随升级 | 0.5 天 |

## MCP 服务

已落地：`src/main/mcp/server.ts`，随应用启动监听 `127.0.0.1:22470`，端口占用时自动改用随机端口。
鉴权：每次启动生成随机令牌，写入主进程日志 `[mcp] server listening`。

| 工具 | 作用 | 状态 |
| --- | --- | --- |
| `app_status` | 版本、平台、协议版本 | 已实现 |
| `list_styles` | 已安装样式清单 | 已实现 |
| `list_sessions` | 最近会话与页数 | 已实现 |
| `get_session` | 单会话与页面列表 | 已实现 |
| `generate_deck` | 在已有会话上启动整套生成，返回 run id | 已实现 |
| `get_job` | 按 run id 查询生成状态 | 已实现 |
| `add_page` | 在已有会话追加一页 | 已实现 |
| `export_deck` | 导出 PPTX 到指定绝对路径 | 已实现，15 页实测 70 秒 / 1.27 MB |
| `list_plugins` | 列出 userData/plugins 下的插件与启用状态 | 已实现 |
| `edit_deck` | 修改页面 | 待实现 |

协议：JSON-RPC 2.0 over HTTP（`POST /mcp`），无 SSE 依赖，支持 `initialize`、`tools/list`、`tools/call`、`ping`。

## 优先级

1. **MCP 生成类工具**：把 `src/main/generation` 的 deck-flow 抽成不依赖 BrowserWindow 的服务，再挂到 MCP。
2. **演示同步**：复用已有 9090 静态服务，加 WebSocket 通道与遥控页面。
3. **桌面插件与教程**：独立、低耦合，可并行。
4. **版式与样式原创**：工作量最大，按使用频率挑选，先做 10 个高价值版式。

## 性能与体积（本分叉相对上游）

| 指标 | 上游 3.2.0 | 本分叉 | 做法 |
| --- | --- | --- | --- |
| 首屏（logger → styles） | 3937 ms | 522–1409 ms | 样式同步按内容比对跳过未变更行 |
| 首屏（logger → 托盘） | 4014 ms | 599–1662 ms | 同上 |
| 产物目录 | 363 MB（商店安装目录） | 326 MB | `files` 排除其它平台原生二进制与 slide-pack，约 31 MB 未进入产物 |

测量方式：`node scripts/measure-startup.mjs`，连续三次取区间。

## 版式参数化扩展

上游 27 个布局 master 覆盖 9 类意图，每类 3 个。分叉不复制商业资源包，而是按 **6 种构图方向**（左右分栏 / 中心发散 / 横向条带 / 序列路径 / 非对称拼贴 / 纵向堆叠）对每个基础布局展开变体：

- 数量：**27 × 7 = 189**，每类意图 21 个，超过商业版 173 个资源包。
- 语义：变体沿用基础布局的 `slots` 契约，只改写构图方向与中英文命名，`data-ppt-slot` 锚点不变。
- 门禁：`tests/unit/layout-master-variants.test.ts` 断言总量 ≥ 180、每类意图 ≥ 10、id 唯一、slot 深拷贝。

## 禁止清单

- 不把商业安装包里的 `resources/layouts`、`resources/styles` 增量、`assistant-plugins`、`presenter-sync.js`、`tutorial` 复制进仓库。
- 不把商业 `resources/runtime/dist/main.cjs` 的反混淆代码搬进 `src/`。
- 不复刻授权门禁逻辑。
