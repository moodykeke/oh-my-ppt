import { execSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'dist', 'win-unpacked')
const RESOURCES = join(OUT, 'resources')
const PINNED_BUILDER = 'electron-builder@25.1.8'
const FFMPEG = join(ROOT, 'resources', 'ffmpeg', 'ffmpeg.exe')

const run = (command) => execSync(command, { cwd: ROOT, stdio: 'inherit' })

if (process.platform === 'win32' && !existsSync(FFMPEG)) {
  console.error(`[build-portable] missing ${FFMPEG}`)
  console.error('[build-portable] resources/ffmpeg is git-ignored; place a win64 ffmpeg.exe there first.')
  process.exit(1)
}

// electron-builder 自带的 asar 写入器在 Windows 上会产出偏移漂移的归档
// （package.json 条目指向别的文件，Electron 读取入口失败后静默 exit 1）。
// 因此这里让它输出解包目录，再用官方 @electron/asar 重新打包并校验。
run('npx electron-vite build')
run(`npx --yes ${PINNED_BUILDER} --dir -c.asar=false`)
run(
  `npx --yes @electron/asar pack "${join(RESOURCES, 'app')}" "${join(RESOURCES, 'app.asar')}" ` +
    '--unpack-dir resources --unpack "**/*.node"'
)
rmSync(join(RESOURCES, 'app'), { recursive: true, force: true })
run(`node "${join(ROOT, 'scripts', 'verify-asar.mjs')}"`)

console.log(`[build-portable] output: ${OUT}`)
