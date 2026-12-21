import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ASAR = join(ROOT, 'dist', 'win-unpacked', 'resources', 'app.asar')
const MAX_HEADER_BYTES = 64 * 1024 * 1024

const fail = (message) => {
  console.error(`[verify-asar] FAIL ${message}`)
  process.exit(1)
}

if (!fs.existsSync(ASAR)) fail(`missing archive: ${ASAR}`)

const fd = fs.openSync(ASAR, 'r')
try {
  const head = Buffer.alloc(16)
  fs.readSync(fd, head, 0, 16, 0)
  const headerSize = head.readUInt32LE(12)
  if (headerSize < 2 || headerSize > MAX_HEADER_BYTES) fail(`bad header size: ${headerSize}`)

  const rawHeader = Buffer.alloc(headerSize)
  fs.readSync(fd, rawHeader, 0, headerSize, 16)

  let root
  try {
    root = JSON.parse(rawHeader.toString('utf8'))
  } catch {
    fail('header is not valid JSON')
  }

  // asar 把头部补齐到 4 字节边界，文件偏移相对补齐后的数据段起点。
  const padding = (4 - (headerSize % 4)) % 4
  const dataStart = 16 + headerSize + padding
  const readFileHead = (entry, bytes = 512) => {
    const buffer = Buffer.alloc(Math.min(bytes, entry.size))
    fs.readSync(fd, buffer, 0, buffer.length, dataStart + Number(entry.offset))
    return buffer.toString('utf8')
  }
  const lookup = (path) =>
    path.split('/').reduce((node, part) => (node && node.files ? node.files[part] : undefined), root)

  let entryCount = 0
  const walk = (node) => {
    for (const value of Object.values(node.files ?? {})) {
      if (value.files) walk(value)
      else entryCount += 1
    }
  }
  walk(root)
  if (entryCount === 0) fail('archive has no files')

  const pkgEntry = lookup('package.json')
  if (!pkgEntry || pkgEntry.files) fail('package.json is missing from the archive root')

  let pkg
  try {
    pkg = JSON.parse(readFileHead(pkgEntry, pkgEntry.size))
  } catch {
    const preview = readFileHead(pkgEntry, 80).replace(/\s+/g, ' ')
    fail(`package.json is not parseable JSON; first bytes: ${JSON.stringify(preview)}`)
  }
  if (!pkg.main) fail('package.json has no "main" entry')

  const mainPath = pkg.main.replace(/^\.\//, '').replace(/\\/g, '/')
  const mainEntry = lookup(mainPath)
  if (!mainEntry || mainEntry.files) fail(`main entry is missing: ${mainPath}`)

  const mainHead = readFileHead(mainEntry, 200).trimStart()
  if (mainHead.length === 0) fail(`main entry is empty: ${mainPath}`)

  console.log(
    `[verify-asar] OK files=${entryCount} pkg=${pkg.name}@${pkg.version} main=${mainPath} size=${fs.statSync(ASAR).size}`
  )
} finally {
  fs.closeSync(fd)
}
