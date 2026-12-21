// [INPUT]: 依赖 node:http 与 node:crypto 提供本地端点和每次启动生成的访问令牌；依赖 PPTDatabase 读取样式、会话与任务；依赖 GenerationBridge 启动生成流水线。
// [OUTPUT]: 导出 startMcpServer，返回端口、令牌与关闭函数。
// [POS]: main 进程内的 MCP 端点，供外部 Agent 只读访问样式与会话，并在已有会话上启动整套生成。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import { randomBytes, randomUUID } from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import { app } from 'electron'
import type { PPTDatabase } from '../db/database'
import type { GenerationBridge } from '../generation/handlers'
import type { ExportBridge } from '../io/export-handlers'
import type { TemplateBridge } from '../templates/template-handlers'
import { executeDeckGeneration, resolveDeckContext } from '../generation/deck-flow'
import {
  executeAddPageGeneration,
  resolveAddPageContext,
  type AddPageContext
} from '../generation/add-page-flow'
import { finalizeGenerationFailure } from '../generation/finalization'
import { listPlugins } from '../plugins/host'
import { listTemplates } from '../templates/template-service'

const PROTOCOL_VERSION = '2025-03-26'
const SERVER_NAME = 'oh-my-ppt'
const DEFAULT_PORT = 22470

type JsonRpcId = string | number | null

interface JsonRpcRequest {
  jsonrpc: '2.0'
  id?: JsonRpcId
  method: string
  params?: unknown
}

interface ToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

interface Logger {
  info: (message: string, meta?: unknown) => void
  warn: (message: string, meta?: unknown) => void
}

export interface McpServerOptions {
  db: PPTDatabase
  version: string
  logger?: Logger
  generation?: GenerationBridge
  exports?: ExportBridge
  templates?: TemplateBridge
  deckEdit?: {
    start: (event: never, payload: unknown) => Promise<{ success: boolean; runId?: string; alreadyRunning?: boolean }>
  }
}

export interface McpServerHandle {
  port: number
  token: string
  close: () => Promise<void>
}

const TOOLS: ToolDefinition[] = [
  {
    name: 'app_status',
    description: 'Return the local app version, platform and whether the workspace database is ready.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'list_styles',
    description: 'List installed presentation styles with id, display names, category and version.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', minimum: 1, maximum: 500, description: 'Maximum number of styles to return.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'list_sessions',
    description: 'List recent deck sessions ordered by last update, including page counts.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', minimum: 1, maximum: 100, description: 'Maximum number of sessions to return.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_session',
    description: 'Return one deck session plus its page list (page number, id, file slug, status).',
    inputSchema: {
      type: 'object',
      properties: { sessionId: { type: 'string', description: 'Session id from list_sessions.' } },
      required: ['sessionId'],
      additionalProperties: false
    }
  },
  {
    name: 'generate_deck',
    description:
      'Start a full deck generation on an existing session. Returns a run id; poll get_job for progress.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string', description: 'Existing session id from list_sessions.' },
        userMessage: { type: 'string', description: 'Topic or outline request for the deck.' },
        modelConfigId: {
          type: 'string',
          description: 'Optional model config id; defaults to the active model.'
        }
      },
      required: ['sessionId', 'userMessage'],
      additionalProperties: false
    }
  },
  {
    name: 'get_job',
    description: 'Return the status of one generation job by run id.',
    inputSchema: {
      type: 'object',
      properties: { jobId: { type: 'string', description: 'Run id returned by generate_deck.' } },
      required: ['jobId'],
      additionalProperties: false
    }
  },
  {
    name: 'add_page',
    description:
      'Append one page to an existing session. Returns a run id; poll get_job for progress.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string', description: 'Existing session id from list_sessions.' },
        userMessage: { type: 'string', description: 'What the new page should contain.' },
        insertAfterPageNumber: {
          type: 'number',
          description: 'Insert after this page number; 0 appends at the end.'
        },
        modelConfigId: { type: 'string', description: 'Optional model config id.' }
      },
      required: ['sessionId', 'userMessage'],
      additionalProperties: false
    }
  },
  {
    name: 'export_deck',
    description:
      'Export a session to a PPTX file at an absolute path. Returns page count and warnings.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string', description: 'Existing session id from list_sessions.' },
        outputPath: {
          type: 'string',
          description: 'Absolute path of the .pptx file to write.'
        },
        pageId: { type: 'string', description: 'Optional single page id to export.' },
        imageOnly: {
          type: 'boolean',
          description: 'Render each page as an image slide instead of editable shapes.'
        },
        wait: {
          type: 'boolean',
          description: 'Wait for completion (default true). Set false to get a jobId and poll get_export_status.'
        },
        pageNumbers: {
          type: 'array',
          items: { type: 'number' },
          description: 'Convenience: export one page by page number instead of pageId.'
        },
        includeProgress: {
          type: 'boolean',
          description: 'Sync mode only: include the final progress value in the response.'
        }
      },
      required: ['sessionId', 'outputPath'],
      additionalProperties: false
    }
  },
  {
    name: 'list_templates',
    description:
      'List local deck templates (created from sessions or imported PPTX) with id, title and page count.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'create_template',
    description:
      'Save an existing session as a reusable local template. Requires at least one completed page.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string', description: 'Session id to capture as a template.' }
      },
      required: ['sessionId'],
      additionalProperties: false
    }
  },
  {
    name: 'create_session_from_template',
    description: 'Create a new deck session from a local template id.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: 'Template id from list_templates.' },
        title: { type: 'string', description: 'Optional deck title.' },
        pageCount: { type: 'number', description: 'Optional page count override.' }
      },
      required: ['templateId'],
      additionalProperties: false
    }
  },
  {
    name: 'delete_session',
    description: 'Delete a deck session and its database records by session id.',
    inputSchema: {
      type: 'object',
      properties: { sessionId: { type: 'string' } },
      required: ['sessionId'],
      additionalProperties: false
    }
  },
  {
    name: 'delete_template',
    description: 'Delete a local template by template id.',
    inputSchema: {
      type: 'object',
      properties: { templateId: { type: 'string' } },
      required: ['templateId'],
      additionalProperties: false
    }
  },
  {
    name: 'edit_deck',
    description:
      'Edit selected pages of a session with a natural-language instruction. Returns a run id; poll get_job.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string' },
        userMessage: { type: 'string' },
        pageIds: { type: 'array', items: { type: 'string' }, description: 'Page ids to edit.' },
        pageNumbers: {
          type: 'array',
          items: { type: 'number' },
          description: 'Convenience: page numbers to edit instead of page ids.'
        },
        modelConfigId: { type: 'string' }
      },
      required: ['sessionId', 'userMessage'],
      additionalProperties: false
    }
  },
  {
    name: 'get_export_status',
    description: 'Return the status and result of an async export_deck job.',
    inputSchema: {
      type: 'object',
      properties: { jobId: { type: 'string' } },
      required: ['jobId'],
      additionalProperties: false
    }
  },
  {
    name: 'cancel_export',
    description: 'Request cancellation of a running async export job.',
    inputSchema: {
      type: 'object',
      properties: { jobId: { type: 'string' } },
      required: ['jobId'],
      additionalProperties: false
    }
  },
  {
    name: 'list_plugins',
    description: 'List local plugins declared under userData/plugins with their enabled state.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  }
]

const readBody = (request: http.IncomingMessage, limitBytes = 1024 * 1024): Promise<string> =>
  new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limitBytes) {
        reject(new Error('payload too large'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })

const sendJson = (response: http.ServerResponse, status: number, payload: unknown): void => {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  })
  response.end(body)
}

const jsonRpcResult = (id: JsonRpcId, result: unknown) => ({ jsonrpc: '2.0', id, result })
const jsonRpcError = (id: JsonRpcId, code: number, message: string) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message }
})

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

const clampLimit = (value: unknown, fallback: number, max: number): number => {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(1, Math.min(max, Math.floor(parsed)))
}

const textContent = (payload: unknown) => ({
  content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  structuredContent: payload
})

export async function startMcpServer(options: McpServerOptions): Promise<McpServerHandle> {
  const token = randomBytes(24).toString('hex')
  const { db, version, logger } = options

  const EXPORT_JOBS_KEY = 'mcp_export_jobs'
  type ExportJobRecord = {
    status: 'running' | 'completed' | 'failed' | 'cancelled'
    sessionId?: string
    outputPath?: string
    progress?: number
    stage?: string
    result?: unknown
    error?: string
    cancelledByUser?: boolean
    updatedAt?: number
  }
  const exportCancels = new Map<string, { cancelled: boolean }>()
  let exportJobs: Record<string, ExportJobRecord> = {}
  void 0
  try {
    const stored = await db.getSetting<Record<string, ExportJobRecord>>(EXPORT_JOBS_KEY)
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) exportJobs = stored
  } catch {
    exportJobs = {}
  }
  let recoveredStaleJobs = false
  for (const [id, record] of Object.entries(exportJobs)) {
    if (record.status === 'running') {
      exportJobs[id] = {
        ...record,
        status: 'failed',
        error: 'interrupted by app restart',
        updatedAt: Date.now()
      }
      recoveredStaleJobs = true
    }
  }
  const persistExportJobs = async (): Promise<void> => {
    const ids = Object.keys(exportJobs)
      .sort((a, b) => (exportJobs[b].updatedAt ?? 0) - (exportJobs[a].updatedAt ?? 0))
      .slice(0, 50)
    const trimmed: Record<string, ExportJobRecord> = {}
    for (const id of ids) trimmed[id] = exportJobs[id]
    exportJobs = trimmed
    try {
      await db.setSetting(EXPORT_JOBS_KEY, exportJobs)
    } catch {
      // 持久化失败不阻断导出
    }
  }

  if (recoveredStaleJobs) await persistExportJobs()

  const callTool = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    if (name === 'app_status') {
      return {
        name: SERVER_NAME,
        version,
        platform: process.platform,
        databaseReady: true,
        protocolVersion: PROTOCOL_VERSION
      }
    }
    if (name === 'list_styles') {
      const limit = clampLimit(args.limit, 100, 500)
      const rows = await db.listStyleRows()
      return {
        total: rows.length,
        styles: rows.slice(0, limit).map((row) => ({
          id: row.id,
          style: row.style,
          name: row.styleName,
          nameZh: row.styleNameZh,
          nameEn: row.styleNameEn,
          category: row.category,
          version: row.version,
          active: row.active
        }))
      }
    }
    if (name === 'list_sessions') {
      const limit = clampLimit(args.limit, 20, 100)
      const rows = await db.listSessionsWithPageCounts(limit, 0)
      return {
        sessions: rows.map((row) => ({
          id: row.session.id,
          title: row.session.title,
          topic: row.session.topic,
          styleId: row.session.styleId,
          status: row.session.status,
          pageCount: row.pageCount,
          updatedAt: row.session.updated_at
        }))
      }
    }
    if (name === 'get_session') {
      const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : ''
      if (!sessionId) throw new Error('sessionId is required')
      const session = await db.getSession(sessionId)
      if (!session) throw new Error(`session not found: ${sessionId}`)
      const pages = await db.listSessionPages(sessionId)
      return {
        session: {
          id: session.id,
          title: session.title,
          topic: session.topic,
          styleId: session.styleId,
          status: session.status,
          slideWidth: session.slideWidth,
          slideHeight: session.slideHeight
        },
        pages: pages.map((page) => ({
          id: page.id,
          pageNumber: page.page_number,
          fileSlug: page.file_slug,
          status: page.status,
          title: page.title
        }))
      }
    }
    if (name === 'generate_deck') {
      const generation = options.generation
      if (!generation) throw new Error('generation bridge is unavailable')
      const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : ''
      const userMessage = typeof args.userMessage === 'string' ? args.userMessage.trim() : ''
      const modelConfigId =
        typeof args.modelConfigId === 'string' && args.modelConfigId.trim()
          ? args.modelConfigId.trim()
          : undefined
      if (!sessionId) throw new Error('sessionId is required')
      if (!userMessage) throw new Error('userMessage is required')

      const reservation = await generation.jobManager.reserve(
        'mcp:generate_deck',
        sessionId,
        randomUUID()
      )
      if (reservation.alreadyRunning) {
        throw new Error(`generation already running on this session: ${reservation.runId ?? ''}`)
      }
      const lease = reservation.reservation
      let handedToBackground = false
      try {
        const context = await resolveDeckContext(
          generation.ctx,
          {} as never,
          { sessionId, userMessage, modelConfigId, type: 'deck' },
          { runId: lease.jobId, abortSignal: lease.signal }
        )
        generation.jobManager.assertNotCancelled(lease)
        const result = await generation.jobManager.enqueue({
          reservation: lease,
          kind: 'standard',
          context,
          totalPages: context.totalPages,
          execute: (deckContext) =>
            executeDeckGeneration(generation.ctx, generation.emitAssistant, deckContext)
        })
        handedToBackground = true
        return { runId: result.runId, queued: result.queued, totalPages: context.totalPages }
      } finally {
        if (!handedToBackground) generation.jobManager.release(lease)
      }
    }
    if (name === 'get_job') {
      const jobId = typeof args.jobId === 'string' ? args.jobId.trim() : ''
      if (!jobId) throw new Error('jobId is required')
      const job = await db.getSessionJob(jobId)
      if (!job) throw new Error(`job not found: ${jobId}`)
      return {
        id: job.id,
        sessionId: job.session_id,
        kind: job.kind,
        status: job.status,
        totalPages: job.total_pages,
        abortReason: job.abort_reason,
        createdAt: job.created_at,
        activatedAt: job.activated_at
      }
    }
    if (name === 'add_page') {
      const generation = options.generation
      if (!generation) throw new Error('generation bridge is unavailable')
      const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : ''
      const userMessage = typeof args.userMessage === 'string' ? args.userMessage.trim() : ''
      const insertAfter = Number(args.insertAfterPageNumber) || 0
      const modelConfigId =
        typeof args.modelConfigId === 'string' && args.modelConfigId.trim()
          ? args.modelConfigId.trim()
          : undefined
      if (!sessionId) throw new Error('sessionId is required')
      if (!userMessage) throw new Error('userMessage is required')

      const reservation = await generation.jobManager.reserve('mcp:add_page', sessionId, randomUUID())
      if (reservation.alreadyRunning) {
        throw new Error(`generation already running on this session: ${reservation.runId ?? ''}`)
      }
      const lease = reservation.reservation
      let pageContext: AddPageContext | null = null
      let handedToBackground = false
      try {
        pageContext = await resolveAddPageContext(
          generation.ctx,
          sessionId,
          userMessage,
          insertAfter,
          modelConfigId,
          undefined,
          { runId: lease.jobId, abortSignal: lease.signal }
        )
        generation.jobManager.assertNotCancelled(lease)
        if (!pageContext) throw new Error('add page context missing')

        await generation.ctx.db.addMessage(pageContext.sessionId, {
          role: 'user',
          content: userMessage,
          type: 'text',
          chat_scope: 'main',
          run_model: pageContext.runModel
        })

        const targetPage = pageContext.targetPageId
          ? (
              await generation.ctx.db.listSessionPages(pageContext.sessionId)
            ).find(
              (page) =>
                page.id === pageContext?.targetPageId ||
                page.file_slug === pageContext?.targetPageId
            )
          : undefined
        if (targetPage) {
          await generation.ctx.db.upsertSessionPage({
            id: targetPage.id,
            sessionId: targetPage.session_id,
            legacyPageId: targetPage.legacy_page_id,
            fileSlug: targetPage.file_slug,
            pageNumber: targetPage.page_number,
            title: targetPage.title,
            htmlPath: targetPage.html_path,
            status: 'pending',
            error: null
          })
        }

        const result = await generation.jobManager.enqueue({
          reservation: lease,
          kind: 'add-page',
          context: pageContext,
          totalPages: 1,
          activityKind: 'addPage',
          targetPageId: targetPage?.id || pageContext.targetPageId,
          targetPageNumber: targetPage?.page_number,
          execute: (context) => executeAddPageGeneration(generation.ctx, context)
        })
        handedToBackground = true
        return {
          runId: result.runId,
          queued: result.queued,
          insertAfterPageNumber: insertAfter
        }
      } catch (error) {
        if (pageContext && !handedToBackground) {
          await finalizeGenerationFailure(generation.ctx, pageContext, error)
        }
        throw error
      } finally {
        if (!handedToBackground) generation.jobManager.release(lease)
        if (pageContext && !handedToBackground) {
          generation.ctx.agentManager.removeSession(pageContext.sessionId)
        }
      }
    }
    if (name === 'export_deck') {
      const exporter = options.exports
      if (!exporter) throw new Error('export bridge is unavailable')
      const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : ''
      const outputPath = typeof args.outputPath === 'string' ? args.outputPath.trim() : ''
      const pageId = typeof args.pageId === 'string' && args.pageId.trim() ? args.pageId.trim() : undefined
      if (!sessionId) throw new Error('sessionId is required')
      if (!outputPath) throw new Error('outputPath is required')
      if (!path.isAbsolute(outputPath)) throw new Error('outputPath must be absolute')
      const pageNumbers = Array.isArray(args.pageNumbers)
        ? args.pageNumbers.map(Number).filter((value) => Number.isFinite(value))
        : []
      let resolvedPageId = pageId
      if (!resolvedPageId && pageNumbers.length > 0) {
        if (pageNumbers.length > 1) {
          throw new Error('export_deck exports one page at a time; pass a single pageNumber')
        }
        const pages = await db.listSessionPages(sessionId)
        const match = pages.find((page) => page.page_number === pageNumbers[0])
        if (!match) throw new Error('no pages matched the given pageNumbers')
        resolvedPageId = match.id
      }
      const asyncMode = args.wait === false
      const jobId = asyncMode ? randomUUID() : null
      const cancelFlag = { cancelled: false }
      const includeProgress = args.includeProgress === true
      let lastProgress = 0
      if (jobId) exportCancels.set(jobId, cancelFlag)
      const run = exporter.exportPptx({
        sessionId,
        outputPath,
        pageId: resolvedPageId,
        imageOnly: args.imageOnly === true,
        isCancelled: () => cancelFlag.cancelled,
        onProgress: jobId
          ? (payload) => {
              const job = exportJobs[jobId]
              if (!job) return
              job.progress = payload.progress
              job.stage = payload.stage
              job.updatedAt = Date.now()
            }
          : includeProgress
            ? (payload) => {
                lastProgress = payload.progress
              }
            : undefined
      })
      if (asyncMode && jobId) {
        exportJobs[jobId] = {
          status: 'running',
          sessionId,
          outputPath,
          progress: 0,
          stage: 'preparing',
          updatedAt: Date.now()
        }
        void persistExportJobs()
        void run
          .then((result) => {
            exportJobs[jobId] = {
              status: 'completed',
              sessionId,
              outputPath,
              progress: 100,
              result,
              updatedAt: Date.now()
            }
            return persistExportJobs()
          })
          .catch((error) => {
            const message = error instanceof Error ? error.message : String(error)
            exportJobs[jobId] = {
              status: message === 'export cancelled' ? 'cancelled' : 'failed',
              sessionId,
              outputPath,
              error: message,
              updatedAt: Date.now()
            }
            return persistExportJobs()
          })
          .finally(() => exportCancels.delete(jobId))
        return { jobId, accepted: true, outputPath }
      }
      const finalResult = await run
      return includeProgress ? { ...finalResult, progress: lastProgress } : finalResult
    }
    if (name === 'list_templates') {
      const result = await listTemplates()
      return {
        total: result.items.length,
        templates: result.items.map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          pageCount: item.pageCount,
          source: item.source,
          tags: item.tags
        }))
      }
    }
    if (name === 'create_template') {
      const bridge = options.templates
      if (!bridge) throw new Error('template bridge is unavailable')
      const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : ''
      if (!sessionId) throw new Error('sessionId is required')
      return bridge.createFromSession(sessionId)
    }
    if (name === 'create_session_from_template') {
      const bridge = options.templates
      if (!bridge) throw new Error('template bridge is unavailable')
      const templateId = typeof args.templateId === 'string' ? args.templateId.trim() : ''
      if (!templateId) throw new Error('templateId is required')
      const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : undefined
      const pageCount =
        typeof args.pageCount === 'number' && Number.isFinite(args.pageCount)
          ? Math.floor(args.pageCount)
          : undefined
      return bridge.createSession({ templateId, title, pageCount })
    }
    if (name === 'delete_session') {
      const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : ''
      if (!sessionId) throw new Error('sessionId is required')
      await db.deleteSession(sessionId)
      return { success: true, sessionId }
    }
    if (name === 'delete_template') {
      const bridge = options.templates
      if (!bridge) throw new Error('template bridge is unavailable')
      const templateId = typeof args.templateId === 'string' ? args.templateId.trim() : ''
      if (!templateId) throw new Error('templateId is required')
      return bridge.deleteTemplate(templateId)
    }
    if (name === 'edit_deck') {
      const service = options.deckEdit
      if (!service) throw new Error('deck edit service is unavailable')
      const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : ''
      const userMessage = typeof args.userMessage === 'string' ? args.userMessage.trim() : ''
      const pageIds = Array.isArray(args.pageIds) ? args.pageIds.map(String).filter(Boolean) : []
      const pageNumbers = Array.isArray(args.pageNumbers)
        ? args.pageNumbers.map(Number).filter((value) => Number.isFinite(value))
        : []
      const modelConfigId =
        typeof args.modelConfigId === 'string' && args.modelConfigId.trim()
          ? args.modelConfigId.trim()
          : undefined
      if (!sessionId) throw new Error('sessionId is required')
      if (!userMessage) throw new Error('userMessage is required')
      if (pageIds.length === 0 && pageNumbers.length === 0) {
        throw new Error('pageIds or pageNumbers is required')
      }
      let resolvedPageIds = pageIds
      if (resolvedPageIds.length === 0) {
        const pages = await db.listSessionPages(sessionId)
        resolvedPageIds = pages
          .filter((page) => pageNumbers.includes(page.page_number))
          .map((page) => page.id)
        if (resolvedPageIds.length === 0) throw new Error('no pages matched the given pageNumbers')
      }
      return service.start({} as never, {
        sessionId,
        userMessage,
        modelConfigId,
        type: 'page',
        chatType: 'main',
        selectPageIds: resolvedPageIds
      })
    }
    if (name === 'get_export_status') {
      const jobId = typeof args.jobId === 'string' ? args.jobId.trim() : ''
      if (!jobId) throw new Error('jobId is required')
      const job = exportJobs[jobId]
      if (!job) throw new Error(`export job not found: ${jobId}`)
      return { jobId, ...job }
    }
    if (name === 'cancel_export') {
      const jobId = typeof args.jobId === 'string' ? args.jobId.trim() : ''
      if (!jobId) throw new Error('jobId is required')
      const flag = exportCancels.get(jobId)
      if (!flag) throw new Error(`export job not running: ${jobId}`)
      flag.cancelled = true
      const job = exportJobs[jobId]
      if (job) {
        job.cancelledByUser = true
        job.updatedAt = Date.now()
        void persistExportJobs()
      }
      return { jobId, cancelling: true }
    }
    if (name === 'list_plugins') {
      const plugins = await listPlugins(path.join(app.getPath('userData'), 'plugins'))
      return { plugins: plugins.map(({ dir, ...rest }) => rest) }
    }
    throw new Error(`unknown tool: ${name}`)
  }

  const handleRequest = async (request: JsonRpcRequest): Promise<unknown> => {
    const { id = null, method, params } = request
    if (method === 'initialize') {
      const requested = asRecord(params).protocolVersion
      return jsonRpcResult(id, {
        protocolVersion: typeof requested === 'string' ? requested : PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, version }
      })
    }
    if (method === 'ping') return jsonRpcResult(id, {})
    if (method === 'tools/list') return jsonRpcResult(id, { tools: TOOLS })
    if (method === 'tools/call') {
      const payload = asRecord(params)
      const name = typeof payload.name === 'string' ? payload.name : ''
      try {
        const result = await callTool(name, asRecord(payload.arguments))
        return jsonRpcResult(id, textContent(result))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return jsonRpcResult(id, {
          content: [{ type: 'text', text: message }],
          isError: true
        })
      }
    }
    return jsonRpcError(id, -32601, `method not found: ${method}`)
  }

  const server = http.createServer((request, response) => {
    const url = new URL(request.url || '/', 'http://127.0.0.1')
    if (request.method === 'GET' && url.pathname === '/health') {
      sendJson(response, 200, { ok: true, name: SERVER_NAME, version })
      return
    }
    if (request.method !== 'POST' || url.pathname !== '/mcp') {
      sendJson(response, 404, { error: 'not found' })
      return
    }

    const header = request.headers.authorization || ''
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : ''
    const provided = bearer || (typeof request.headers['x-mcp-token'] === 'string' ? request.headers['x-mcp-token'] : '')
    if (provided !== token) {
      sendJson(response, 401, { error: 'unauthorized' })
      return
    }

    void readBody(request)
      .then((raw) => {
        const parsed = JSON.parse(raw) as JsonRpcRequest | JsonRpcRequest[]
        if (Array.isArray(parsed)) {
          return Promise.all(parsed.map((item) => handleRequest(item))).then((results) => {
            const notifications = results.filter((item) => item !== null)
            if (notifications.length === 0) {
              response.writeHead(202).end()
              return
            }
            sendJson(response, 200, notifications)
          })
        }
        if (parsed.method === 'notifications/initialized' || parsed.id === undefined) {
          response.writeHead(202).end()
          return
        }
        return handleRequest(parsed).then((result) => sendJson(response, 200, result))
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : String(error)
        sendJson(response, 400, jsonRpcError(null, -32700, message))
      })
  })

  const listen = (port: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const onError = (error: NodeJS.ErrnoException) => {
        server.removeListener('error', onError)
        reject(error)
      }
      server.once('error', onError)
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', onError)
        const address = server.address()
        resolve(typeof address === 'object' && address ? address.port : port)
      })
    })

  let port = 0
  try {
    port = await listen(DEFAULT_PORT)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EADDRINUSE') throw error
    port = await listen(0)
  }

  logger?.info('[mcp] server listening', {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    tools: TOOLS.map((tool) => tool.name)
  })

  return {
    port,
    token,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
  }
}
