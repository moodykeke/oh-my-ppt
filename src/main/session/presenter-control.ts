// [INPUT]: 依赖 node:http 与 node:crypto 提供局域网控制端点与一次性 PIN；依赖页面清单与跳转回调驱动演示窗口。
// [OUTPUT]: 导出 createPresenterControlServer，返回端口、PIN、访问地址与关闭函数。
// [POS]: 演示遥控通道。手机在同一局域网打开 /remote，输入 PIN 后翻页；不承载幻灯片内容，只暴露页码与标题。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import { randomInt } from 'node:crypto'
import http from 'node:http'
import os from 'node:os'

export interface PresenterControlPage {
  pageId: string
  pageNumber: number
  title?: string
}

export interface PresenterControlOptions {
  pages: PresenterControlPage[]
  getCurrentIndex: () => number
  onNavigate: (index: number) => void
  host?: string
  preferredPort?: number
}

export interface PresenterControlHandle {
  port: number
  pin: string
  url: string
  close: () => Promise<void>
}

const PREFERRED_PORT = 9091

const REMOTE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<title>演示遥控</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 16px; background: #0f1115; color: #e6e8ec; font: 16px/1.5 system-ui, sans-serif; }
  h1 { font-size: 18px; margin: 0 0 12px; }
  .row { display: flex; gap: 8px; margin-bottom: 12px; }
  button, input { font: inherit; border-radius: 10px; }
  button { flex: 1; padding: 14px 0; border: 1px solid #2a2f3a; background: #171b22; color: #e6e8ec; }
  button:active { background: #232a35; }
  input { flex: 1; padding: 12px; border: 1px solid #2a2f3a; background: #12151b; color: #e6e8ec; }
  #state { font-variant-numeric: tabular-nums; opacity: .8; margin-bottom: 12px; }
  ol { padding-left: 1.2em; }
  li { padding: 6px 0; border-bottom: 1px solid #1c212b; }
</style>
</head>
<body>
<h1>演示遥控</h1>
<div class="row"><input id="pin" inputmode="numeric" placeholder="PIN" /></div>
<div class="row"><button data-act="prev">上一页</button><button data-act="next">下一页</button></div>
<div id="state">未连接</div>
<ol id="pages"></ol>
<script>
const pin = document.getElementById('pin')
const state = document.getElementById('state')
const pages = document.getElementById('pages')
const headers = () => ({ 'content-type': 'application/json', 'x-present-pin': pin.value.trim() })
async function refresh() {
  if (!pin.value.trim()) return
  const res = await fetch('/api/state', { headers: headers() })
  if (!res.ok) { state.textContent = 'PIN 错误或连接失败'; return }
  const data = await res.json()
  state.textContent = (data.currentIndex + 1) + ' / ' + data.total
  pages.innerHTML = ''
  data.pages.forEach((page) => {
    const li = document.createElement('li')
    li.textContent = page.pageNumber + '. ' + (page.title || '')
    li.onclick = () => send({ action: 'goto', pageNumber: page.pageNumber })
    pages.appendChild(li)
  })
}
async function send(payload) {
  if (!pin.value.trim()) { state.textContent = '请先输入 PIN'; return }
  const res = await fetch('/api/control', { method: 'POST', headers: headers(), body: JSON.stringify(payload) })
  if (!res.ok) { state.textContent = '控制失败'; return }
  await refresh()
}
document.querySelectorAll('button').forEach((button) => {
  button.onclick = () => send({ action: button.dataset.act })
})
pin.oninput = () => { if (pin.value.trim().length === 6) refresh() }
</script>
</body>
</html>`

const sendJson = (response: http.ServerResponse, status: number, payload: unknown): void => {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  })
  response.end(body)
}

const readBody = (request: http.IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })

const firstLanAddress = (): string => {
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address
    }
  }
  return '127.0.0.1'
}

export async function createPresenterControlServer(
  options: PresenterControlOptions
): Promise<PresenterControlHandle> {
  const pin = String(randomInt(100000, 1000000))
  const pages = [...options.pages].sort((a, b) => a.pageNumber - b.pageNumber)
  const host = options.host ?? '0.0.0.0'
  const preferredPort = options.preferredPort ?? PREFERRED_PORT

  const isAuthorized = (request: http.IncomingMessage, url: URL): boolean =>
    request.headers['x-present-pin'] === pin || url.searchParams.get('pin') === pin

  const server = http.createServer((request, response) => {
    const url = new URL(request.url || '/', 'http://127.0.0.1')
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/remote')) {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      })
      response.end(REMOTE_HTML)
      return
    }
    if (!isAuthorized(request, url)) {
      sendJson(response, 401, { error: 'invalid pin' })
      return
    }
    if (request.method === 'GET' && url.pathname === '/api/state') {
      const currentIndex = Math.max(0, Math.min(pages.length - 1, options.getCurrentIndex()))
      sendJson(response, 200, {
        total: pages.length,
        currentIndex,
        pages: pages.map((page) => ({ pageNumber: page.pageNumber, title: page.title ?? '' }))
      })
      return
    }
    if (request.method === 'POST' && url.pathname === '/api/control') {
      void readBody(request)
        .then((raw) => {
          const payload = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
          const current = Math.max(0, Math.min(pages.length - 1, options.getCurrentIndex()))
          let next = current
          if (payload.action === 'next') next = Math.min(pages.length - 1, current + 1)
          else if (payload.action === 'prev') next = Math.max(0, current - 1)
          else if (typeof payload.pageNumber === 'number') {
            const index = pages.findIndex((page) => page.pageNumber === payload.pageNumber)
            if (index >= 0) next = index
          } else if (typeof payload.pageId === 'string') {
            const index = pages.findIndex((page) => page.pageId === payload.pageId)
            if (index >= 0) next = index
          }
          options.onNavigate(next)
          sendJson(response, 200, { ok: true, currentIndex: next })
        })
        .catch(() => sendJson(response, 400, { error: 'bad request' }))
      return
    }
    sendJson(response, 404, { error: 'not found' })
  })

  const listen = (port: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const onError = (error: NodeJS.ErrnoException) => {
        server.removeListener('error', onError)
        reject(error)
      }
      server.once('error', onError)
      server.listen(port, host, () => {
        server.removeListener('error', onError)
        const address = server.address()
        resolve(typeof address === 'object' && address ? address.port : port)
      })
    })

  let port = 0
  try {
    port = await listen(preferredPort)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EADDRINUSE' && code !== 'EACCES') throw error
    port = await listen(0)
  }

  return {
    port,
    pin,
    url: `http://${firstLanAddress()}:${port}/remote?pin=${pin}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
  }
}
