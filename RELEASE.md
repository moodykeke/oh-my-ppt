# RELEASE 3.2.0-portable

基于 `arcsin1/oh-my-ppt@3.2.0`（Apache-2.0）的 Windows 免安装构建与能力增强分叉。

## 交付物

- `dist/win-unpacked/ohmyppt.exe`：可直接运行
- `dist/OhMyPPT-3.2.0-portable.zip`：整目录压缩包

## 构建

```bash
pnpm install
node scripts/build-portable.mjs
```

`resources/ffmpeg/ffmpeg.exe` 需自行放置（win64）。构建脚本包含 `verify-asar` 门禁，归档入口损坏即失败。

## 相对上游的增强

### 构建与稳定性

| 项 | 说明 |
| --- | --- |
| 便携构建脚本 | `scripts/build-portable.mjs`：vite 构建 → electron-builder 出解包目录 → 官方 asar 打包 → 产物校验 |
| asar 门禁 | `scripts/verify-asar.mjs`：拦截入口偏移错位的归档 |
| 启动测量 | `scripts/measure-startup.mjs` / `npm run measure:startup` |
| 首屏优化 | 样式同步跳过未变更行；首屏最多等待样式 800ms |
| 体积裁剪 | 排除非 win32 原生二进制与 slide-pack |

实测：首屏 `logger → styles` 从 **3937 ms** 降到 **711–859 ms**；产物目录 **326 MB**（商店安装目录 363 MB）。

### 版式库

- **42 个基础布局 × 7 = 294 个布局**（上游 27 个基础）
- 15 个经典结构原型：四象限矩阵、漏斗、金字塔、鱼骨、路线图、生态网络、飞轮、前后对照、指标仪表盘、画布九宫格、5W1H、双钻、哑铃区间、桥接对照、密集模块
- 回归测试 `tests/unit/layout-master-variants.test.ts`：数量、唯一性、槽位契约、提示词格式

### 样式包

- 原创 **22 套**，覆盖 17 个行业；仓库内置样式 **85 + 22 = 107 套**（本机含继承共 188 套）
- 清单版本 2.5.0，启动自动安装

### MCP 服务（主进程内，本地 HTTP）

17 个工具：

- 只读：`app_status`、`list_styles`、`list_sessions`、`get_session`、`list_templates`、`list_plugins`
- 生成/编辑：`generate_deck`、`add_page`、`edit_deck`（支持 `pageIds` / `pageNumbers`）
- 导出：`export_deck`（支持 `pageId` / `pageNumbers` / `wait:false` / `includeProgress`）、`get_export_status`、`cancel_export`
- 任务：`get_job`
- 模板：`create_template`、`create_session_from_template`、`delete_template`
- 删除：`delete_session`

详见 `MCP.md`。导出任务状态写入 `settings` 表（键 `mcp_export_jobs`，保留 50 条），重启可查；遗留 `running` 任务重启后标记 `failed`（`interrupted by app restart`）。

### 其他

- 局域网演示遥控（6 位 PIN，端口 9091）：`src/main/session/presenter-control.ts`
- 本地插件宿主（`userData/plugins` 清单 + 确认框）：`src/main/plugins/host.ts`

## 已知限制

- 不复制商业安装包独有资源（173 个布局包、166 套样式增量、`presenter-sync.js`、`assistant-plugins`、`tutorial`、私有 runtime）。
- 样式数量干净机器 **107 vs 166**，仍少于商店版。
- 生成/编辑/导出依赖用户自填的模型配置；干净机器无模型配置时 `create_session_from_template` 会失败。
- 上游 `npm test` 存在既有失败（38 项，与本次分叉改动无关）；分叉新增测试 6 项全绿。

## 上游同步

```bash
git fetch upstream
git rebase upstream/main
node scripts/build-portable.mjs
```

分叉补丁面：新增 `scripts/`、`src/main/mcp/`、`src/main/plugins/`、`src/main/session/presenter-control.ts`、`src/shared/layout-master-variants.ts`、`MCP.md`、`FORK.md`、`PORTING.md`、`RELEASE.md`，以及对 `application.ts`、`ipc/index.ts`、`export-handlers.ts`、`layout-master.ts`、`database.ts` 的少量改动。
