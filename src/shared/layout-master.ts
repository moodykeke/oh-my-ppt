import { LAYOUT_INTENTS, normalizeLayoutIntent, type LayoutIntent } from './layout-intent'
import {
  expandLayoutVariants,
  type LayoutVariantSlot,
  type LayoutVariantSource
} from './layout-master-variants'

export const MASTER_LAYOUTS_FILENAME = 'layouts.json'
export const MASTER_LAYOUTS_RELATIVE_PATH = `master/${MASTER_LAYOUTS_FILENAME}`
export const MASTER_LAYOUTS_VERSION = 1 as const
export const LAYOUT_CONTRACT_VERSION = 1 as const

export const LAYOUT_MASTER_CATEGORIES = [
  'cover',
  'content',
  'comparison',
  'data',
  'narrative',
  'closing'
] as const

export type LayoutMasterCategory = (typeof LAYOUT_MASTER_CATEGORIES)[number]

export type LayoutSlotRole =
  | 'title'
  | 'subtitle'
  | 'body'
  | 'metric'
  | 'chart'
  | 'comparison'
  | 'timeline'
  | 'quote'
  | 'takeaway'
  | 'visual'
  | 'source'

export type LayoutImagePolicy = 'forbidden' | 'optional' | 'preferred'

export type LayoutSlot = {
  id: string
  role: LayoutSlotRole
  required: boolean
  maxItems?: number
  maxChars?: number
  priority: 'hero' | 'support' | 'auxiliary'
  image?: {
    policy: LayoutImagePolicy
    role: 'hero-image' | 'product-visual' | 'spot-illustration' | 'data-visual'
    layer: 'background' | 'visual'
    aspectHint?: string
  }
}

export type PageLayoutSource = {
  version: typeof LAYOUT_CONTRACT_VERSION
  layoutId: string
  layoutContractVersion: typeof LAYOUT_CONTRACT_VERSION
  layoutIntent: LayoutIntent
}

export type LayoutMasterTemplate = {
  id: string
  intent: LayoutIntent
  layoutContractVersion: typeof LAYOUT_CONTRACT_VERSION
  slots: LayoutSlot[]
  category: LayoutMasterCategory
  name: string
  nameZh: string
  description: string
  descriptionZh: string
  preview:
    | 'title-center'
    | 'title-split'
    | 'editorial'
    | 'two-column'
    | 'metric-grid'
    | 'chart-side'
    | 'versus'
    | 'timeline'
    | 'process'
    | 'quote'
    | 'image-focus'
    | 'closing'
  prompt: string
}

type LayoutMasterTemplateDefinition = Omit<
  LayoutMasterTemplate,
  'layoutContractVersion' | 'slots'
>

export type SessionLayoutLibrary = {
  version: typeof MASTER_LAYOUTS_VERSION
  mappings: Record<LayoutIntent, string>
}

export type SessionLayoutLibraryStatus = {
  library: SessionLayoutLibrary
  exists: boolean
  revision: string
}

const createSlot = (
  id: string,
  role: LayoutSlotRole,
  required: boolean,
  priority: LayoutSlot['priority'],
  options?: Pick<LayoutSlot, 'maxItems' | 'maxChars' | 'image'>
): LayoutSlot => ({ id, role, required, priority, ...options })

const visualSlot = (
  id: string,
  required: boolean,
  priority: LayoutSlot['priority'],
  role: NonNullable<LayoutSlot['image']>['role'],
  policy: LayoutImagePolicy,
  aspectHint: string
): LayoutSlot =>
  createSlot(id, 'visual', required, priority, {
    image: { role, policy, layer: 'visual', aspectHint }
  })

const LAYOUT_MASTER_SLOTS: Record<string, LayoutSlot[]> = {
  'cover-statement': [
    createSlot('cover-title', 'title', true, 'hero', { maxChars: 80 }),
    createSlot('cover-subtitle', 'subtitle', false, 'support', { maxChars: 180 }),
    visualSlot('cover-visual', false, 'support', 'hero-image', 'preferred', '16:9')
  ],
  'cover-split': [
    createSlot('cover-title', 'title', true, 'hero', { maxChars: 80 }),
    createSlot('cover-context', 'subtitle', false, 'support', { maxChars: 180 }),
    visualSlot('cover-visual', false, 'hero', 'hero-image', 'preferred', '4:3')
  ],
  'cover-immersive': [
    createSlot('cover-title', 'title', true, 'hero', { maxChars: 80 }),
    createSlot('cover-context', 'subtitle', false, 'support', { maxChars: 180 }),
    visualSlot('cover-visual', false, 'hero', 'hero-image', 'preferred', '16:9')
  ],
  'content-editorial': [
    createSlot('editorial-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('editorial-body', 'body', true, 'support', { maxChars: 600 }),
    visualSlot('editorial-visual', false, 'support', 'spot-illustration', 'optional', '4:3')
  ],
  'content-two-column': [
    createSlot('two-column-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('primary-column', 'body', true, 'hero', { maxChars: 500 }),
    createSlot('supporting-column', 'body', true, 'support', { maxChars: 500 })
  ],
  'data-metrics': [
    createSlot('metric-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('key-metric', 'metric', true, 'hero', { maxChars: 96 }),
    createSlot('metric-evidence', 'body', false, 'support', { maxItems: 3 }),
    visualSlot('metric-visual', false, 'support', 'spot-illustration', 'preferred', '1:1')
  ],
  'data-chart-side': [
    createSlot('chart-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('primary-chart', 'chart', true, 'hero'),
    createSlot('chart-takeaway', 'takeaway', true, 'support', { maxChars: 240 })
  ],
  'data-annotated': [
    createSlot('chart-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('primary-chart', 'chart', true, 'hero'),
    createSlot('chart-takeaway', 'takeaway', true, 'support', { maxChars: 240 })
  ],
  'comparison-versus': [
    createSlot('comparison-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('alternatives', 'comparison', true, 'hero'),
    createSlot('comparison-conclusion', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'comparison-matrix': [
    createSlot('comparison-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('comparison-matrix', 'comparison', true, 'hero'),
    createSlot('comparison-recommendation', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'comparison-decision': [
    createSlot('comparison-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('alternatives', 'comparison', true, 'hero'),
    createSlot('comparison-conclusion', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'timeline-progress': [
    createSlot('timeline-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('timeline-stages', 'timeline', true, 'hero', { maxItems: 6 }),
    createSlot('timeline-highlight', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'timeline-milestones': [
    createSlot('timeline-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('milestones', 'timeline', true, 'hero', { maxItems: 6 }),
    createSlot('current-state', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'timeline-journey': [
    createSlot('timeline-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('milestones', 'timeline', true, 'hero', { maxItems: 6 }),
    createSlot('current-state', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'concept-hierarchy': [
    createSlot('concept-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('central-concept', 'body', true, 'hero', { maxChars: 220 }),
    createSlot('supporting-concepts', 'body', true, 'support', { maxItems: 4 })
  ],
  'process-flow': [
    createSlot('process-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('process-steps', 'timeline', true, 'hero', { maxItems: 6 }),
    createSlot('process-outcome', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'process-cycle': [
    createSlot('process-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('cycle-steps', 'timeline', true, 'hero', { maxItems: 6 }),
    createSlot('cycle-insight', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'process-layers': [
    createSlot('process-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('process-steps', 'timeline', true, 'hero', { maxItems: 6 }),
    createSlot('process-outcome', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'summary-takeaway': [
    createSlot('summary-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('primary-takeaway', 'takeaway', true, 'hero', { maxChars: 260 }),
    createSlot('proof-points', 'body', false, 'support', { maxItems: 3 }),
    visualSlot('summary-visual', false, 'support', 'spot-illustration', 'preferred', '4:3')
  ],
  'summary-evidence': [
    createSlot('summary-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('summary-conclusion', 'takeaway', true, 'hero', { maxChars: 260 }),
    createSlot('evidence-recap', 'body', true, 'support', { maxItems: 4 })
  ],
  'summary-argument': [
    createSlot('summary-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('primary-takeaway', 'takeaway', true, 'hero', { maxChars: 260 }),
    createSlot('proof-points', 'body', false, 'support', { maxItems: 3 }),
    visualSlot('summary-visual', false, 'support', 'spot-illustration', 'preferred', '4:3')
  ],
  'quote-focus': [
    createSlot('quote-statement', 'quote', true, 'hero', { maxChars: 320 }),
    createSlot('quote-attribution', 'source', false, 'support', { maxChars: 120 })
  ],
  'quote-side-note': [
    createSlot('quote-statement', 'quote', true, 'hero', { maxChars: 320 }),
    createSlot('quote-context', 'body', true, 'support', { maxChars: 260 }),
    createSlot('quote-source', 'source', false, 'auxiliary', { maxChars: 120 })
  ],
  'quote-editorial': [
    createSlot('quote-statement', 'quote', true, 'hero', { maxChars: 320 }),
    createSlot('quote-context', 'body', true, 'support', { maxChars: 260 }),
    createSlot('quote-source', 'source', false, 'auxiliary', { maxChars: 120 })
  ],
  'image-spotlight': [
    createSlot('image-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('image-supporting-copy', 'body', false, 'support', { maxChars: 280 }),
    visualSlot('primary-visual', false, 'hero', 'hero-image', 'preferred', '16:9')
  ],
  'image-caption': [
    createSlot('image-title', 'title', true, 'hero', { maxChars: 100 }),
    visualSlot('primary-visual', false, 'hero', 'product-visual', 'preferred', '4:3'),
    createSlot('visual-caption', 'body', true, 'support', { maxChars: 300 })
  ],
  'image-essay': [
    createSlot('image-title', 'title', true, 'hero', { maxChars: 100 }),
    visualSlot('primary-visual', false, 'hero', 'product-visual', 'preferred', '16:9'),
    createSlot('visual-caption', 'body', true, 'support', { maxChars: 300 })
  ],
  'matrix-quadrant': [
    createSlot('matrix-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('matrix-items', 'comparison', true, 'hero', { maxItems: 4 }),
    createSlot('matrix-takeaway', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'funnel-stages': [
    createSlot('funnel-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('funnel-steps', 'timeline', true, 'hero', { maxItems: 5 }),
    createSlot('funnel-takeaway', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'pyramid-levels': [
    createSlot('pyramid-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('pyramid-levels', 'body', true, 'hero', { maxItems: 5 }),
    createSlot('pyramid-takeaway', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'fishbone-causes': [
    createSlot('fishbone-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('fishbone-effect', 'takeaway', true, 'hero', { maxChars: 160 }),
    createSlot('fishbone-causes', 'body', true, 'support', { maxItems: 6 })
  ],
  'roadmap-gantt': [
    createSlot('roadmap-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('roadmap-phases', 'timeline', true, 'hero', { maxItems: 6 }),
    createSlot('roadmap-takeaway', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'network-ecosystem': [
    createSlot('network-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('network-nodes', 'body', true, 'hero', { maxItems: 8 }),
    createSlot('network-takeaway', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'flywheel-loop': [
    createSlot('flywheel-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('flywheel-stages', 'timeline', true, 'hero', { maxItems: 5 }),
    createSlot('flywheel-takeaway', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'before-after-split': [
    createSlot('before-after-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('before-state', 'body', true, 'hero', { maxChars: 300 }),
    createSlot('after-state', 'body', true, 'hero', { maxChars: 300 }),
    createSlot('before-after-takeaway', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'gauge-kpi-cluster': [
    createSlot('gauge-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('gauge-metrics', 'metric', true, 'hero', { maxItems: 4 }),
    createSlot('gauge-takeaway', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'canvas-blocks': [
    createSlot('canvas-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('canvas-blocks', 'body', true, 'hero', { maxItems: 9 }),
    createSlot('canvas-takeaway', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'five-w-one-h': [
    createSlot('fivew-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('fivew-lenses', 'body', true, 'hero', { maxItems: 6 }),
    createSlot('fivew-takeaway', 'takeaway', false, 'support', { maxChars: 220 })
  ],
  'double-diamond': [
    createSlot('diamond-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('diamond-phases', 'timeline', true, 'hero', { maxItems: 4 }),
    createSlot('diamond-takeaway', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'dumbbell-range': [
    createSlot('dumbbell-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('dumbbell-range', 'chart', true, 'hero'),
    createSlot('dumbbell-takeaway', 'takeaway', true, 'support', { maxChars: 220 })
  ],
  'bridge-contrast': [
    createSlot('bridge-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('bridge-left', 'body', true, 'hero', { maxChars: 260 }),
    createSlot('bridge-right', 'body', true, 'hero', { maxChars: 260 }),
    createSlot('bridge-link', 'takeaway', true, 'support', { maxChars: 180 })
  ],
  'dense-modules': [
    createSlot('dense-title', 'title', true, 'hero', { maxChars: 100 }),
    createSlot('dense-modules', 'body', true, 'hero', { maxItems: 8 }),
    createSlot('dense-takeaway', 'takeaway', false, 'support', { maxChars: 220 })
  ]
}

const LAYOUT_MASTER_TEMPLATE_DEFINITIONS: LayoutMasterTemplateDefinition[] = [
  {
    id: 'cover-statement',
    intent: 'cover',
    category: 'cover',
    name: 'Statement cover',
    nameZh: '主张式封面',
    description: 'A single message with restrained supporting detail.',
    descriptionZh: '单一核心主张，配合克制的辅助信息。',
    preview: 'title-center',
    prompt:
      'Use a single dominant title or claim with generous negative space. Keep supporting information small and grouped; give one visual or decorative anchor a clear secondary role.'
  },
  {
    id: 'cover-split',
    intent: 'cover',
    category: 'cover',
    name: 'Split cover',
    nameZh: '左右分屏封面',
    description: 'A clear title block balanced by one hero visual.',
    descriptionZh: '清晰标题区与单个主视觉平衡构成。',
    preview: 'title-split',
    prompt:
      'Use an asymmetric split composition: title and context occupy one side, while one hero visual or visual field occupies the other. Keep the title block compact and make the split deliberate.'
  },
  {
    id: 'cover-immersive',
    intent: 'cover',
    category: 'cover',
    name: 'Immersive cover',
    nameZh: '沉浸式封面',
    description: 'A title enters a full visual field with controlled context.',
    descriptionZh: '标题进入完整视觉场，搭配克制的背景信息。',
    preview: 'image-focus',
    prompt:
      'Let a title or claim enter a dominant visual field rather than sit in a separate panel. Use contrast, scale, crop, depth, and a small contextual detail to make the opening feel like a scene, object, or point of view.'
  },
  {
    id: 'content-editorial',
    intent: 'concept',
    category: 'content',
    name: 'Editorial content',
    nameZh: '编辑式内容页',
    description: 'A title-led narrative with one clear reading path.',
    descriptionZh: '标题主导的叙事内容，阅读路径明确。',
    preview: 'editorial',
    prompt:
      'Use an editorial composition: establish a strong title zone, one primary idea or visual anchor, and a small number of supporting modules. Preserve a clear top-to-bottom or left-to-right reading path.'
  },
  {
    id: 'content-two-column',
    intent: 'concept',
    category: 'content',
    name: 'Two-column narrative',
    nameZh: '双栏叙事页',
    description: 'Two related content groups with intentional imbalance.',
    descriptionZh: '两个相关内容组，以有意的不对称形成层级。',
    preview: 'two-column',
    prompt:
      'Use two related columns with intentional hierarchy rather than equal card stacks. Give one column a primary role and use the other for explanation, evidence, or a supporting visual.'
  },
  {
    id: 'data-metrics',
    intent: 'data-focus',
    category: 'data',
    name: 'Metric focus',
    nameZh: '核心指标页',
    description: 'A key number or chart supported by concise evidence.',
    descriptionZh: '核心数字或图表主导，配合简洁证据。',
    preview: 'metric-grid',
    prompt:
      'Make one metric, trend, or chart the dominant visual anchor. Support it with a small number of concise evidence modules and make numeric hierarchy immediately scannable. Choose the expression that best fits this page: a typographic hero beside a visual, a metric integrated into an annotated chart, a full-height evidence field, or a compact data band. Independent content modules must retain an actual nonzero gap. When evidence is brief, consider enlarging or repositioning the existing metric, chart, or evidence panels so they jointly carry the page height instead of pinning a shallow evidence rail directly beneath a chart.'
  },
  {
    id: 'data-chart-side',
    intent: 'data-focus',
    category: 'data',
    name: 'Chart with takeaway',
    nameZh: '图表结论页',
    description: 'A chart-led area paired with a decisive takeaway.',
    descriptionZh: '图表主区域配合明确结论。',
    preview: 'chart-side',
    prompt:
      'Allocate a substantial chart or data visualization area and pair it with one concise takeaway panel. Let the chart carry the evidence and keep surrounding labels restrained. The chart may lead as a large field, share the page with a tall conclusion, or become an annotated evidence surface; choose the relationship that best tells this page rather than repeating a fixed sidebar. Independent content modules must retain an actual nonzero gap. When the supporting content is short, let the chart or takeaway panel extend into the available height, or rebalance the existing modules vertically; avoid leaving an accidental empty lower band beneath a row of small cards.'
  },
  {
    id: 'data-annotated',
    intent: 'data-focus',
    category: 'data',
    name: 'Annotated evidence',
    nameZh: '注释式数据证据',
    description: 'One evidence surface with interpretation integrated into it.',
    descriptionZh: '一个主证据面，将解释融入图表或数据视觉中。',
    preview: 'chart-side',
    prompt:
      'Treat the chart, scale, or data object as the page itself: integrate the main statement, one or two annotations, and the conclusion into a single evidence surface. Use proximity and contrast to guide attention; supporting facts may orbit, attach to, or emerge from the visual rather than forming a conventional dashboard.'
  },
  {
    id: 'comparison-versus',
    intent: 'comparison',
    category: 'comparison',
    name: 'Versus comparison',
    nameZh: '正反对比',
    description: 'Two alternatives aligned against shared criteria.',
    descriptionZh: '两个方案围绕共用维度对齐比较。',
    preview: 'versus',
    prompt:
      'Use two clearly separated alternatives aligned against the same comparison criteria. Keep their visual weight balanced, make differences explicit, and reserve a short conclusion area.'
  },
  {
    id: 'comparison-matrix',
    intent: 'comparison',
    category: 'comparison',
    name: 'Comparison matrix',
    nameZh: '矩阵对比',
    description: 'A compact shared-criteria comparison with one recommendation.',
    descriptionZh: '围绕共用维度紧凑比较，并给出一个建议。',
    preview: 'two-column',
    prompt:
      'Use a compact comparison matrix or aligned criterion rows. Surface the most meaningful distinction visually, then close with one recommendation or implication rather than repeating every point.'
  },
  {
    id: 'comparison-decision',
    intent: 'comparison',
    category: 'comparison',
    name: 'Decision spine',
    nameZh: '决策脊线对比',
    description: 'Alternatives converge on one decisive distinction or choice.',
    descriptionZh: '多个选项收束到一个决定性差异或选择。',
    preview: 'versus',
    prompt:
      'Organize alternatives around the decisive choice rather than forcing equal side-by-side panels. A central verdict, threshold, criterion spine, or branching path can make the difference visible; give shared criteria and the final implication stronger structure than decorative symmetry.'
  },
  {
    id: 'timeline-progress',
    intent: 'timeline',
    category: 'narrative',
    name: 'Progress timeline',
    nameZh: '进程时间线',
    description: 'A sequence of stages with one highlighted moment.',
    descriptionZh: '阶段推进的时间线，突出一个关键节点。',
    preview: 'timeline',
    prompt:
      'Use a clear chronological progression with a limited number of stages. Emphasize the most important moment or transition and keep supporting detail attached to its stage.'
  },
  {
    id: 'timeline-milestones',
    intent: 'timeline',
    category: 'narrative',
    name: 'Milestone story',
    nameZh: '里程碑叙事',
    description: 'A milestone sequence with a strong present or future state.',
    descriptionZh: '里程碑序列，突出当前或未来状态。',
    preview: 'timeline',
    prompt:
      'Use a milestone sequence that leads clearly to a highlighted current, decision, or future state. Give the highlighted destination more space than the historical steps.'
  },
  {
    id: 'timeline-journey',
    intent: 'timeline',
    category: 'narrative',
    name: 'Journey timeline',
    nameZh: '旅程式时间线',
    description: 'A temporal path that turns stages into a visual journey.',
    descriptionZh: '将阶段转化为一条具有空间感的时间旅程。',
    preview: 'timeline',
    prompt:
      'Turn the sequence into a journey through the canvas: a route, rising path, staged landscape, or editorial progression can carry time. Keep the order unmistakable, but let scale, pause, and destination create drama instead of presenting identical stops on a single rail.'
  },
  {
    id: 'concept-hierarchy',
    intent: 'concept',
    category: 'content',
    name: 'Concept hierarchy',
    nameZh: '概念层级',
    description: 'One central idea and grouped supporting concepts.',
    descriptionZh: '一个中心概念，搭配分组的支撑信息。',
    preview: 'process',
    prompt:
      'Use one central concept or proposition with a small number of grouped supporting concepts. Make the hierarchy visible through scale and proximity, not a dense network of arrows.'
  },
  {
    id: 'process-flow',
    intent: 'process',
    category: 'narrative',
    name: 'Flow process',
    nameZh: '流程机制',
    description: 'A directional flow with visible cause and effect.',
    descriptionZh: '方向明确的流程，清楚表达因果关系。',
    preview: 'process',
    prompt:
      'Use a directional process or mechanism with visible handoffs between steps. Keep each stage concise and make the causal or operational flow legible at a glance.'
  },
  {
    id: 'process-cycle',
    intent: 'process',
    category: 'narrative',
    name: 'Cycle process',
    nameZh: '循环机制',
    description: 'A recurring system with a deliberate feedback loop.',
    descriptionZh: '循环系统，明确表现反馈关系。',
    preview: 'process',
    prompt:
      'Use a compact recurring cycle when the mechanism includes feedback or iteration. Make the loop legible, but keep labels and step count restrained so the process reads in one glance.'
  },
  {
    id: 'process-layers',
    intent: 'process',
    category: 'narrative',
    name: 'Layered mechanism',
    nameZh: '分层机制图',
    description: 'A process shown as stacked layers, handoffs, or operating planes.',
    descriptionZh: '用分层、交接或运行平面表达流程机制。',
    preview: 'process',
    prompt:
      'Show the mechanism as layers, swimlanes, handoffs, or an operating stack when that reveals how parts work together. Preserve causal order, while allowing steps to inhabit different visual planes instead of always becoming one left-to-right arrow chain.'
  },
  {
    id: 'summary-takeaway',
    intent: 'summary',
    category: 'closing',
    name: 'Key takeaway',
    nameZh: '结论总结',
    description: 'One conclusion supported by compact proof points.',
    descriptionZh: '一个结论，配合紧凑的支撑证据。',
    preview: 'closing',
    prompt:
      'Lead with one decisive conclusion. Use a compact set of supporting proof points or next actions beneath it, with the conclusion visually stronger than every support module.'
  },
  {
    id: 'summary-evidence',
    intent: 'summary',
    category: 'closing',
    name: 'Evidence recap',
    nameZh: '证据回顾',
    description: 'A concise conclusion supported by a few memorable facts.',
    descriptionZh: '简洁结论配合少量关键事实回顾。',
    preview: 'closing',
    prompt:
      'Use a concise conclusion with two to four memorable proof points. Let evidence appear as a compact recap, leaving enough negative space for the conclusion to remain dominant.'
  },
  {
    id: 'summary-argument',
    intent: 'summary',
    category: 'closing',
    name: 'Argument close',
    nameZh: '论点式收束',
    description: 'A final claim, proof, and visual memory point.',
    descriptionZh: '以最终主张、证据和视觉记忆点完成收束。',
    preview: 'closing',
    prompt:
      'Close as a short visual argument: state the final claim, give only the proof that earns it, and create one memorable visual or typographic memory point. It may feel like an editorial end card, a decisive poster, or a compact manifesto rather than a recap grid.'
  },
  {
    id: 'quote-focus',
    intent: 'quote',
    category: 'content',
    name: 'Quote focus',
    nameZh: '引言聚焦',
    description: 'A statement-led composition with minimal context.',
    descriptionZh: '语句主导的构图，只保留最少必要背景。',
    preview: 'quote',
    prompt:
      'Make the statement the visual anchor. Use an expressive type hierarchy and only minimal attribution or supporting context; do not dilute it with ordinary card grids.'
  },
  {
    id: 'quote-side-note',
    intent: 'quote',
    category: 'content',
    name: 'Quote with context',
    nameZh: '引言与注释',
    description: 'A strong statement paired with a compact contextual note.',
    descriptionZh: '重点语句配合紧凑的背景说明。',
    preview: 'quote',
    prompt:
      'Use a large statement zone paired with one compact context, source, or implication note. Maintain the statement as the visual anchor and keep the secondary note clearly subordinate.'
  },
  {
    id: 'quote-editorial',
    intent: 'quote',
    category: 'content',
    name: 'Editorial quote',
    nameZh: '编辑式引言',
    description: 'A statement staged through type, scale, and one supporting trace.',
    descriptionZh: '用字体、尺度和一条支撑线索来呈现重点表达。',
    preview: 'quote',
    prompt:
      'Stage the statement like an editorial moment. Let type scale, line breaks, framing space, and one trace of context or source make it felt before it is explained; the page can be quiet, dramatic, or documentary, but should not resemble a standard content card.'
  },
  {
    id: 'image-spotlight',
    intent: 'image-focus',
    category: 'content',
    name: 'Image spotlight',
    nameZh: '视觉聚焦',
    description: 'A dominant visual field with concise supporting copy.',
    descriptionZh: '主视觉区域占主导，文字简洁辅助。',
    preview: 'image-focus',
    prompt:
      'Give one image, product visual, or illustrated field dominant space. Keep text to a concise title and short supporting copy, positioned to complement rather than compete with the visual.'
  },
  {
    id: 'image-caption',
    intent: 'image-focus',
    category: 'content',
    name: 'Visual caption',
    nameZh: '图片注释页',
    description: 'A visual field supported by a structured caption block.',
    descriptionZh: '视觉主区域配合有层级的说明文字。',
    preview: 'image-focus',
    prompt:
      'Use a dominant visual field with a structured caption or annotation block. The supporting text should interpret the visual, not compete with it or turn into a generic card grid.'
  },
  {
    id: 'image-essay',
    intent: 'image-focus',
    category: 'content',
    name: 'Visual essay',
    nameZh: '视觉短章',
    description: 'A full visual field with a concise interpretive thread.',
    descriptionZh: '完整视觉场配合简洁的解读线索。',
    preview: 'image-focus',
    prompt:
      'Let the visual field establish the page mood and point of view, then place a concise title and interpretive thread where they create tension or dialogue with the image. Crop, scale, overlay, and annotation are expressive tools; the copy should read like a visual essay, not a caption card.'
  },
  {
    id: 'matrix-quadrant',
    intent: 'comparison',
    category: 'comparison',
    name: 'Quadrant matrix',
    nameZh: '四象限矩阵',
    description: 'A two-axis matrix that positions four options against each other.',
    descriptionZh: '用两条坐标轴把四个选项放进同一张矩阵。',
    preview: 'versus',
    prompt:
      'Plot the content on two explicit axes and place one compact item in each quadrant. Name both axes so the reader can locate every item without a legend, and let relative position express the judgement instead of restating it in prose.'
  },
  {
    id: 'funnel-stages',
    intent: 'process',
    category: 'narrative',
    name: 'Conversion funnel',
    nameZh: '漏斗转化',
    description: 'Sequential stages that narrow from a broad entry to a final outcome.',
    descriptionZh: '从宽入口逐级收窄到最终结果的阶段漏斗。',
    preview: 'process',
    prompt:
      'Stack the stages so width or visual weight narrows from the first to the last. Label each stage with its volume or conversion hint, and keep the drop-off between adjacent stages visually legible rather than equal.'
  },
  {
    id: 'pyramid-levels',
    intent: 'concept',
    category: 'content',
    name: 'Pyramid levels',
    nameZh: '金字塔层级',
    description: 'A hierarchy stacked from foundation to apex.',
    descriptionZh: '从地基到顶点的层级金字塔。',
    preview: 'editorial',
    prompt:
      'Build a clear hierarchy of levels, widest at the base and narrowest at the apex. Each level states its own role in a short phrase; the apex carries the single claim the structure supports.'
  },
  {
    id: 'fishbone-causes',
    intent: 'concept',
    category: 'content',
    name: 'Cause and effect',
    nameZh: '鱼骨归因',
    description: 'A spine leading to one effect with grouped causes branching off.',
    descriptionZh: '一条主干指向结果，分组原因以支线展开。',
    preview: 'editorial',
    prompt:
      'Draw one horizontal spine that ends at the named effect, then branch grouped causes above and below it. Group by category rather than listing flat bullets, and keep each cause to a short label.'
  },
  {
    id: 'roadmap-gantt',
    intent: 'timeline',
    category: 'narrative',
    name: 'Roadmap',
    nameZh: '路线图',
    description: 'Workstreams and phases laid across a time axis.',
    descriptionZh: '在时间轴上铺开工作流与阶段。',
    preview: 'timeline',
    prompt:
      'Lay phases or workstreams across a shared time axis and let bar length encode duration. Keep dependencies readable and call out one milestone as the anchor of the plan.'
  },
  {
    id: 'network-ecosystem',
    intent: 'concept',
    category: 'content',
    name: 'Ecosystem network',
    nameZh: '生态网络',
    description: 'A central node connected to a set of partners or entities.',
    descriptionZh: '中心节点连接一组伙伴或实体的生态网络。',
    preview: 'editorial',
    prompt:
      'Place one hub node and arrange connected nodes around it with visible links and uneven distance for emphasis. Distinguish node roles by size or ring, not by color alone.'
  },
  {
    id: 'flywheel-loop',
    intent: 'process',
    category: 'narrative',
    name: 'Flywheel loop',
    nameZh: '飞轮闭环',
    description: 'A reinforcing cycle of stages that returns to its start.',
    descriptionZh: '首尾相接、逐轮增强的飞轮闭环。',
    preview: 'process',
    prompt:
      'Arrange the stages around a closed loop and make the return arrow explicit. Show how each step feeds the next, and mark the point where the cycle compounds.'
  },
  {
    id: 'before-after-split',
    intent: 'comparison',
    category: 'comparison',
    name: 'Before and after',
    nameZh: '前后对照',
    description: 'Two contrasting states side by side with one takeaway.',
    descriptionZh: '左右并置前后两种状态，并给出一句结论。',
    preview: 'versus',
    prompt:
      'Set the current state and the target state side by side at equal weight, then use one short takeaway to name what changed. Avoid turning either side into a long bullet list.'
  },
  {
    id: 'gauge-kpi-cluster',
    intent: 'data-focus',
    category: 'data',
    name: 'KPI gauges',
    nameZh: '指标仪表盘',
    description: 'A small cluster of gauges or ring metrics around one headline number.',
    descriptionZh: '围绕一个主指标的小型仪表盘。',
    preview: 'metric-grid',
    prompt:
      'Lead with one headline number and support it with a small cluster of gauges or ring metrics. Keep each metric to a label, a value and a target hint; the headline must stay dominant.'
  },
  {
    id: 'canvas-blocks',
    intent: 'concept',
    category: 'content',
    name: 'Canvas blocks',
    nameZh: '画布九宫格',
    description: 'A structured grid of labelled blocks that together describe one model.',
    descriptionZh: '以带标签的方块网格共同描述一个模型。',
    preview: 'editorial',
    prompt:
      'Arrange labelled blocks on a single canvas so the reader can scan the whole model at once. Keep block sizes proportional to importance, leave real gaps between blocks, and avoid collapsing the canvas into a plain table.'
  },
  {
    id: 'five-w-one-h',
    intent: 'concept',
    category: 'content',
    name: 'Five W one H',
    nameZh: '5W1H 六面',
    description: 'One subject examined through six fixed question lenses.',
    descriptionZh: '用六个固定提问角度把同一主题拆开讲透。',
    preview: 'editorial',
    prompt:
      'Examine one subject through six question lenses and give each lens a short, concrete answer. Arrange the lenses as a readable constellation rather than a flat list, and let the most consequential answer carry the most weight.'
  },
  {
    id: 'double-diamond',
    intent: 'process',
    category: 'narrative',
    name: 'Double diamond',
    nameZh: '双钻模型',
    description: 'Two divergent-then-convergent cycles for problem and solution.',
    descriptionZh: '问题与方案各一次发散收敛的双钻结构。',
    preview: 'process',
    prompt:
      'Show two successive diverge-then-converge cycles, one for framing the problem and one for shaping the solution. Mark the brief between them and label each diamond by what it produces, not by generic process words.'
  },
  {
    id: 'dumbbell-range',
    intent: 'data-focus',
    category: 'data',
    name: 'Dumbbell range',
    nameZh: '哑铃区间',
    description: 'Pairs of start and end values joined across a shared axis.',
    descriptionZh: '同一坐标轴上用连线连接起点与终点的区间对比。',
    preview: 'chart-side',
    prompt:
      'Plot start and end pairs on one shared axis and connect each pair with a line so the gap reads instantly. Sort by gap size or magnitude, label only the endpoints, and reserve color for the direction of change.'
  },
  {
    id: 'bridge-contrast',
    intent: 'comparison',
    category: 'comparison',
    name: 'Bridge contrast',
    nameZh: '桥接对照',
    description: 'Two positions connected by an explicit bridge of reasoning.',
    descriptionZh: '两个立场之间由一条显式的论证桥连接。',
    preview: 'versus',
    prompt:
      'Place two opposing positions at opposite sides and make the bridge between them the hero element. State what each side believes in one line, then let the bridge name the condition, trade-off, or principle that connects them.'
  },
  {
    id: 'dense-modules',
    intent: 'data-focus',
    category: 'data',
    name: 'Dense modules',
    nameZh: '密集模块',
    description: 'A deliberate high-density grid of compact evidence modules.',
    descriptionZh: '以高密度网格承载紧凑证据模块，适合信息量大的页面。',
    preview: 'metric-grid',
    prompt:
      'Use a compact grid of small evidence modules with clear grouping and real gaps. Each module carries one label and one value or fact; the page may be dense, but alignment and grouping must make the structure scannable at a glance.'
  }
]

const cloneSlot = (slot: LayoutSlot): LayoutSlot => ({
  ...slot,
  image: slot.image ? { ...slot.image } : undefined
})

const cloneTemplate = (template: LayoutMasterTemplate): LayoutMasterTemplate => ({
  ...template,
  slots: template.slots.map(cloneSlot)
})

const LAYOUT_MASTER_BASES: LayoutVariantSource[] = LAYOUT_MASTER_TEMPLATE_DEFINITIONS.map(
  (template) => ({
    ...template,
    slots: (LAYOUT_MASTER_SLOTS[template.id] || []) as LayoutVariantSlot[]
  })
)

const LAYOUT_MASTER_TEMPLATES: LayoutMasterTemplate[] = expandLayoutVariants(
  LAYOUT_MASTER_BASES
).map((template) => ({
  ...(template as unknown as LayoutMasterTemplateDefinition),
  layoutContractVersion: LAYOUT_CONTRACT_VERSION,
  slots: template.slots.map((slot) => cloneSlot(slot as unknown as LayoutSlot))
}))

const DEFAULT_LAYOUT_MAPPINGS: Record<LayoutIntent, string> = {
  cover: 'cover-statement',
  'data-focus': 'data-metrics',
  comparison: 'comparison-versus',
  timeline: 'timeline-progress',
  concept: 'content-editorial',
  process: 'process-flow',
  summary: 'summary-takeaway',
  quote: 'quote-focus',
  'image-focus': 'image-spotlight'
}

const TEMPLATE_BY_ID = new Map(LAYOUT_MASTER_TEMPLATES.map((template) => [template.id, template]))

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const getLayoutMasterTemplates = (): LayoutMasterTemplate[] =>
  LAYOUT_MASTER_TEMPLATES.map(cloneTemplate)

export const getDefaultLayoutMasterMappings = (): Record<LayoutIntent, string> => ({
  ...DEFAULT_LAYOUT_MAPPINGS
})

export const getLayoutMasterTemplate = (value: unknown): LayoutMasterTemplate | null => {
  const id = typeof value === 'string' ? value.trim() : ''
  const template = TEMPLATE_BY_ID.get(id)
  return template ? cloneTemplate(template) : null
}

export const createPageLayoutSource = (template: LayoutMasterTemplate): PageLayoutSource => ({
  version: LAYOUT_CONTRACT_VERSION,
  layoutId: template.id,
  layoutContractVersion: template.layoutContractVersion,
  layoutIntent: template.intent
})

export const resolvePageLayoutSourceTemplate = (
  source: Pick<PageLayoutSource, 'layoutId' | 'layoutIntent'> | null | undefined
): LayoutMasterTemplate | null => {
  if (!source || !source.layoutId) return null
  const template = getLayoutMasterTemplate(source.layoutId)
  return template && template.intent === source.layoutIntent ? template : null
}

export const isCompatiblePageLayoutSource = (
  source: PageLayoutSource | null | undefined
): boolean => {
  if (!source || source.version !== LAYOUT_CONTRACT_VERSION) return false
  const template = resolvePageLayoutSourceTemplate(source)
  return Boolean(template && template.layoutContractVersion === source.layoutContractVersion)
}

export const validateLayoutMasterTemplate = (template: LayoutMasterTemplate): string[] => {
  const errors: string[] = []
  const slotIds = new Set<string>()
  for (const slot of template.slots) {
    if (!slot.id.trim()) {
      errors.push(`Layout ${template.id} has a slot without an id.`)
      continue
    }
    if (slotIds.has(slot.id)) {
      errors.push(`Layout ${template.id} has a duplicate slot id: ${slot.id}.`)
    }
    slotIds.add(slot.id)
    if (slot.maxItems !== undefined && (!Number.isInteger(slot.maxItems) || slot.maxItems < 1)) {
      errors.push(`Layout ${template.id} slot ${slot.id} has an invalid maxItems value.`)
    }
    if (slot.maxChars !== undefined && (!Number.isInteger(slot.maxChars) || slot.maxChars < 1)) {
      errors.push(`Layout ${template.id} slot ${slot.id} has an invalid maxChars value.`)
    }
    if (slot.image && slot.role !== 'visual') {
      errors.push(`Layout ${template.id} slot ${slot.id} declares image policy outside visual role.`)
    }
  }
  if (!template.slots.some((slot) => slot.role === 'title' || slot.role === 'quote')) {
    errors.push(`Layout ${template.id} must declare a title or quote slot.`)
  }
  return errors
}

export const buildDefaultSessionLayoutLibrary = (): SessionLayoutLibrary => ({
  version: MASTER_LAYOUTS_VERSION,
  mappings: getDefaultLayoutMasterMappings()
})

export const normalizeSessionLayoutLibrary = (value: unknown): SessionLayoutLibrary => {
  const input = isRecord(value) ? value : {}
  const rawMappings = isRecord(input.mappings) ? input.mappings : {}
  const mappings = getDefaultLayoutMasterMappings()
  for (const intent of LAYOUT_INTENTS) {
    const candidate = rawMappings[intent]
    const template = getLayoutMasterTemplate(candidate)
    if (template && template.intent === intent) mappings[intent] = template.id
  }
  return { version: MASTER_LAYOUTS_VERSION, mappings }
}

export const isValidSessionLayoutLibrary = (value: unknown): value is SessionLayoutLibrary => {
  if (!isRecord(value) || value.version !== MASTER_LAYOUTS_VERSION) return false
  const mappings = value.mappings
  if (!isRecord(mappings)) return false
  return LAYOUT_INTENTS.every((intent) => {
    const template = getLayoutMasterTemplate(mappings[intent])
    return template?.intent === intent
  })
}

export const resolveLayoutMasterTemplate = (
  library: unknown,
  intent: LayoutIntent | undefined
): LayoutMasterTemplate => {
  const normalizedIntent = normalizeLayoutIntent(intent)
  const normalizedLibrary = normalizeSessionLayoutLibrary(library)
  return (
    getLayoutMasterTemplate(normalizedLibrary.mappings[normalizedIntent]) ||
    getLayoutMasterTemplate(DEFAULT_LAYOUT_MAPPINGS[normalizedIntent]) ||
    getLayoutMasterTemplates()[0]
  )
}

/**
 * Resolve a deterministic creative variant for a page that has not persisted a
 * concrete layout yet. The session mapping remains the preferred first variant;
 * later pages of the same intent can use the other catalog entries without
 * changing the layout source of already-generated pages.
 */
export const resolveLayoutMasterTemplateVariant = (
  library: unknown,
  intent: LayoutIntent | undefined,
  variantIndex = 0
): LayoutMasterTemplate => {
  const normalizedIntent = normalizeLayoutIntent(intent)
  const candidates = getLayoutMasterTemplates().filter(
    (template) => template.intent === normalizedIntent
  )
  if (candidates.length === 0) return resolveLayoutMasterTemplate(library, normalizedIntent)

  const preferred = resolveLayoutMasterTemplate(library, normalizedIntent)
  const preferredIndex = Math.max(
    0,
    candidates.findIndex((template) => template.id === preferred.id)
  )
  const normalizedVariantIndex = Number.isInteger(variantIndex) && variantIndex >= 0 ? variantIndex : 0
  return candidates[(preferredIndex + normalizedVariantIndex) % candidates.length]
}

export type StablePageLayoutResolution = {
  layoutIntent: LayoutIntent
  layoutId: string
  layoutContractVersion: number
  layoutPrompt: string
  diagnostic?: 'layout-contract-incompatible'
}

/**
 * A persisted page source is authoritative over the current session mapping.
 * When a catalog entry has since disappeared, keep its identity instead of
 * silently regenerating the page with a different layout.
 */
export const resolveStablePageLayoutSource = (
  library: unknown,
  source: {
    layoutIntent?: LayoutIntent | null
    layoutId?: string | null
    layoutContractVersion?: number | null
  }
): StablePageLayoutResolution => {
  const layoutId = typeof source.layoutId === 'string' ? source.layoutId.trim() : ''
  const layoutContractVersion = Number(source.layoutContractVersion)
  const hasPersistedSource = Boolean(layoutId) && Number.isInteger(layoutContractVersion) && layoutContractVersion > 0
  const layoutIntent = normalizeLayoutIntent(source.layoutIntent)

  if (hasPersistedSource) {
    const template = getLayoutMasterTemplate(layoutId)
    if (template && (!source.layoutIntent || template.intent === layoutIntent)) {
      return {
        layoutIntent: source.layoutIntent || template.intent,
        layoutId,
        layoutContractVersion,
        layoutPrompt: formatLayoutMasterPrompt(template)
      }
    }
    return {
      layoutIntent,
      layoutId,
      layoutContractVersion,
      layoutPrompt:
        `Stored layout source ${layoutId} is unavailable or incompatible. ` +
        'Preserve the existing information architecture and do not remap this page to another layout.',
      diagnostic: 'layout-contract-incompatible'
    }
  }

  const template = resolveLayoutMasterTemplate(library, source.layoutIntent || undefined)
  return {
    layoutIntent: source.layoutIntent || template.intent,
    layoutId: template.id,
    layoutContractVersion: template.layoutContractVersion,
    layoutPrompt: formatLayoutMasterPrompt(template)
  }
}

export const formatLayoutMasterPrompt = (template: LayoutMasterTemplate): string =>
  [
    `Selected layout family: ${template.name} (${template.id}).`,
    `Creative direction: ${template.prompt}`,
    `Semantic anchors (layout compatibility v${template.layoutContractVersion}):`,
    ...template.slots.map((slot) => {
      const limits = [
        slot.maxItems ? `target up to ${slot.maxItems} concise content items` : '',
        slot.maxChars ? `target up to ${slot.maxChars} characters` : '',
        slot.image ? `image policy: ${slot.image.policy}` : ''
      ].filter(Boolean)
      return `- ${slot.id}: ${slot.role}, ${slot.required ? 'required' : 'optional'}, ${slot.priority}${limits.length ? `, ${limits.join(', ')}` : ''}`
    }),
    'Mark every used anchor on its rendered element with data-ppt-slot. Anchors may use any semantic HTML structure that fits the composition. Character and item budgets are density guidance, not structural requirements.',
    'Anchors name content roles, not coordinates or a mandatory grid. Recompose each use from the page thesis and current style: an asymmetric editorial field, centered hero, full-height split, layered annotation, spatial tension, or sequential path can all be valid. When nearby pages use the same family, choose a meaningfully different reading path or visual relationship instead of copying one memorized arrangement.',
    'Use major zones to check visual rhythm, not to force equal boxes. Independent cards, charts, tables, and callouts must retain an actual nonzero gap. With sparse content, redistribute height among existing high-priority zones rather than pinning every module to its minimum height or inventing filler facts.',
    'Treat this as a flexible information architecture, not a pixel-for-pixel template. Keep the current style contract authoritative for visual language, and let imagery, decoration, emphasis, and local composition create a distinct page.'
  ].join('\n')
