// [INPUT]: 依赖 node:child_process 启动产物，依赖 node:fs 轮询 electron-log 文件，依赖 app.getPath('userData') 的目录约定。
// [OUTPUT]: 打印首屏关键阶段耗时（logger → styles → tray），供优化前后对比。
// [POS]: 启动性能基线工具。只读日志与进程状态，不修改应用数据。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import { spawn, execSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const EXE = path.join(ROOT, 'dist', 'win-unpacked', 'ohmyppt.exe')
const LOG_ROOT = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'oh-my-ppt', 'ohmyppt_logs')
const TIMEOUT_MS = 60_000

if (!fs.existsSync(EXE)) {
  console.error(`[measure] missing ${EXE}`)
  process.exit(1)
}

const newestLog = () => {
  let best = ''
  let bestTime = 0
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.log')) {
        const time = fs.statSync(full).mtimeMs
        if (time > bestTime) {
          bestTime = time
          best = full
        }
      }
    }
  }
  if (fs.existsSync(LOG_ROOT)) walk(LOG_ROOT)
  return best
}

const parseLineTime = (line) => {
  const match = line.match(/^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3})\]/)
  return match ? new Date(match[1].replace(' ', 'T')).getTime() : 0
}

const main = async () => {
  // 先结束已有实例：单实例锁会让新进程直接退出，抓不到启动标记。
  try {
    execSync('taskkill /F /IM ohmyppt.exe', { stdio: 'ignore' })
    await new Promise((resolve) => setTimeout(resolve, 600))
  } catch {
    // 没有运行中的实例。
  }
  const startedAt = Date.now()
  const child = spawn(EXE, [], { detached: false, stdio: 'ignore' })
  const marks = {}
  const deadline = Date.now() + TIMEOUT_MS

  while (Date.now() < deadline) {
    const log = newestLog()
    if (log) {
      const content = fs.readFileSync(log, 'utf8')
      for (const line of content.split('\n')) {
        const time = parseLineTime(line)
        if (time < startedAt) continue
        if (line.includes('[app] logger initialized') && !marks.logger) marks.logger = time
        if (line.includes('[styles] initialized') && !marks.styles) marks.styles = time
        if (line.includes('[tray] created') && !marks.tray) marks.tray = time
      }
    }
    if (marks.tray) break
    await new Promise((resolve) => setTimeout(resolve, 120))
  }

  try {
    execSync(`taskkill /F /IM ohmyppt.exe`, { stdio: 'ignore' })
  } catch {
    // 进程可能已经退出。
  }

  if (!marks.logger || !marks.styles) {
    console.error('[measure] failed to capture startup marks')
    process.exit(1)
  }

  const report = {
    loggerToStylesMs: marks.styles - marks.logger,
    loggerToTrayMs: marks.tray ? marks.tray - marks.logger : null,
    stylesAt: new Date(marks.styles).toISOString()
  }
  console.log(JSON.stringify(report, null, 2))
}

void main()
