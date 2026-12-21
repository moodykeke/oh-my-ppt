// [INPUT]: 依赖 node:fs/promises 与 node:child_process 读取并执行 userData/plugins 下的清单；依赖 electron dialog 做执行前确认。
// [OUTPUT]: 导出 listPlugins、runPlugin 与 PluginManifest 类型。
// [POS]: 本地插件宿主。只加载用户自己放入 userData/plugins 的清单，执行前必须经确认对话框。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

export interface PluginManifest {
  name: string
  version: string
  description: string
  command: string
  args?: string[]
  timeoutMs?: number
  enabled?: boolean
}

export interface PluginRecord extends PluginManifest {
  dir: string
}

const DEFAULT_TIMEOUT_MS = 30_000
const MAX_TIMEOUT_MS = 300_000

const asString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const normalizeManifest = (raw: unknown, dir: string): PluginRecord | null => {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const name = asString(record.name)
  const command = asString(record.command)
  if (!name || !command) return null
  const timeout =
    typeof record.timeoutMs === 'number' && Number.isFinite(record.timeoutMs)
      ? Math.min(MAX_TIMEOUT_MS, Math.max(1000, Math.floor(record.timeoutMs)))
      : DEFAULT_TIMEOUT_MS
  return {
    name,
    version: asString(record.version) || '0.0.0',
    description: asString(record.description),
    command,
    args: Array.isArray(record.args) ? record.args.map((item) => String(item)) : [],
    timeoutMs: timeout,
    enabled: record.enabled === true,
    dir
  }
}

export async function listPlugins(pluginsRoot: string): Promise<PluginRecord[]> {
  let entries: Array<{ name: string; isDirectory(): boolean }>
  try {
    entries = await fs.readdir(pluginsRoot, { withFileTypes: true })
  } catch {
    return []
  }
  const records: PluginRecord[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = path.join(pluginsRoot, entry.name)
    try {
      const raw = await fs.readFile(path.join(dir, 'manifest.json'), 'utf-8')
      const manifest = normalizeManifest(JSON.parse(raw), dir)
      if (manifest) records.push(manifest)
    } catch {
      // 清单缺失或损坏时跳过该目录。
    }
  }
  return records.sort((a, b) => a.name.localeCompare(b.name))
}

export function runPlugin(
  plugin: PluginRecord
): Promise<{ ok: boolean; exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      plugin.command,
      plugin.args ?? [],
      { cwd: plugin.dir, timeout: plugin.timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const exitCode = typeof error?.code === 'number' ? error.code : error ? 1 : 0
        resolve({ ok: exitCode === 0, exitCode, stdout: String(stdout), stderr: String(stderr) })
      }
    )
  })
}
