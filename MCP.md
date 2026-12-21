# MCP 接入

本分叉在 main 进程内启动一个本地 MCP 端点（JSON-RPC 2.0 over HTTP），外部 Agent 可读取样式、会话、生成、导出与模板。

## 连接信息

- 地址：`http://127.0.0.1:22470/mcp`（端口被占用时自动换随机端口，见启动日志）
- 鉴权：请求头 `Authorization: Bearer <token>`
- 令牌：每次启动随机生成，写入主进程日志 `[mcp] server listening` 的 `token` 字段

## 工具清单

| 工具 | 说明 |
| --- | --- |
| `app_status` | 版本、平台、协议版本 |
| `list_styles` | 已安装样式（id、名称、分类、版本） |
| `list_sessions` | 最近会话与页数 |
| `get_session` | 单会话 + 页面列表 |
| `generate_deck` | 在已有会话上生成整套演示 |
| `add_page` | 追加一页 |
| `edit_deck` | 编辑指定页（`pageIds` 或 `pageNumbers`） |
| `export_deck` | 导出 PPTX 到绝对路径；支持 `pageId` 或 `pageNumbers`（单页）；`wait:false` 返回 jobId |
| `get_export_status` | 查询异步导出任务状态、进度与结果（持久化，重启后可查） |
| `cancel_export` | 请求取消正在运行的异步导出任务 |
| `get_job` | 按 run id 查生成/编辑状态 |
| `list_templates` | 本地模板列表 |
| `create_template` | 把会话存为模板 |
| `create_session_from_template` | 从模板新建会话 |
| `delete_session` | 删除会话 |
| `delete_template` | 删除模板 |
| `list_plugins` | 用户插件列表 |

## 调用示例（curl）

```bash
TOKEN=$(grep -o "token: '[a-f0-9]*'" "$APPDATA/oh-my-ppt/ohmyppt_logs/2026-12/"*.log | tail -1 | cut -d"'" -f2)

curl -s -X POST http://127.0.0.1:22470/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

curl -s -X POST http://127.0.0.1:22470/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_styles","arguments":{"limit":20}}}'
```

## 在 MCP 客户端中配置

支持 Streamable HTTP 的客户端可直接填写：

```json
{
  "mcpServers": {
    "oh-my-ppt": {
      "type": "http",
      "url": "http://127.0.0.1:22470/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

## 异步导出

`export_deck` 传 `wait:false` 立即返回 `jobId`，任务在后台执行；用 `get_export_status` 轮询：

```bash
# 1. 发起异步导出
curl -s -X POST http://127.0.0.1:22470/mcp \n  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \n  -d '{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"export_deck","arguments":{"sessionId":"<id>","outputPath":"C:/out/deck.pptx","wait":false}}}'
# => {"jobId":"8029853b-...","accepted":true,"outputPath":"C:/out/deck.pptx"}

# 2. 轮询状态
curl -s -X POST http://127.0.0.1:22470/mcp \n  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \n  -d '{"jsonrpc":"2.0","id":11,"method":"tools/call","params":{"name":"get_export_status","arguments":{"jobId":"8029853b-..."}}}'
# => {"status":"running"} -> {"status":"completed","result":{"path":"...","pageCount":15,"warnings":[...]}}
```

任务状态写入 `settings` 表（键 `mcp_export_jobs`），最多保留 50 条；应用重启后仍可用 `get_export_status` 查询历史任务。重启时遗留的 `running` 任务会被标记为 `failed`（原因 `interrupted by app restart`）。

- `get_export_status` 返回 `progress` 与 `stage`（`preparing` / `rendering` / `packaging` / `writing`）。
- `cancel_export` 设置取消标记，导出在下一页边界停止，状态变为 `cancelled`，任务记录带 `cancelledByUser: true`。
- 同步模式可传 `includeProgress: true`，返回结果附带最终 `progress`。

## 约定

- `generate_deck` / `add_page` / `edit_deck` 返回 `runId`，用 `get_job` 轮询状态。
- `export_deck` 默认同步返回（15 页约 70 秒）；传 `wait:false` 返回 `jobId`，再用 `get_export_status` 轮询。`outputPath` 必须是绝对路径。
- 所有写操作都走主进程已有服务，与 UI 共用同一条流水线。
