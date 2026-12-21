// [INPUT]: 依赖 electron 的 ipcMain、dialog 与 app 提供通道、确认框与 userData 路径；依赖 plugins/host 读取与执行清单。
// [OUTPUT]: 注册 plugins:list 与 plugins:run 两个 IPC 通道。
// [POS]: 插件的进程内入口。执行前强制弹确认框，避免被 Agent 或脚本静默调用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import { app, dialog, ipcMain } from 'electron'
import path from 'node:path'
import { listPlugins, runPlugin, type PluginRecord } from './host'

export function registerPluginHandlers(): void {
  ipcMain.handle('plugins:list', async () => {
    const plugins = await listPlugins(path.join(app.getPath('userData'), 'plugins'))
    return { plugins: plugins.map(({ dir, ...rest }) => rest) }
  })

  ipcMain.handle('plugins:run', async (_event, payload) => {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!name) return { ok: false, error: 'name is required' }
    const plugins = await listPlugins(path.join(app.getPath('userData'), 'plugins'))
    const plugin: PluginRecord | undefined = plugins.find((item) => item.name === name)
    if (!plugin) return { ok: false, error: `plugin not found: ${name}` }
    if (!plugin.enabled) return { ok: false, error: `plugin disabled: ${name}` }

    const { response } = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['取消', '运行'],
      defaultId: 0,
      cancelId: 0,
      title: '运行本地插件',
      message: `即将运行插件「${plugin.name}」`,
      detail: `${plugin.description || '无描述'}\n\n命令：${plugin.command} ${(plugin.args ?? []).join(' ')}`
    })
    if (response !== 0) return { ok: false, cancelled: true }

    return runPlugin(plugin)
  })
}
