// [INPUT]: 只依赖自身常量表，不引入应用其它模块，避免与 layout-master 形成循环依赖。
// [OUTPUT]: 导出 expandLayoutVariants，把基础布局按构图方向扩成成体系的变体。
// [POS]: 布局库的参数化扩展器。每个变体沿用基础布局的语义锚点，只改写构图方向与命名。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export interface LayoutVariantSlot {
  id: string
  role: string
  required: boolean
  maxItems?: number
  maxChars?: number
  priority: string
  image?: {
    policy: string
    role: string
    layer: string
    aspectHint?: string
  }
}

export interface LayoutVariantSource {
  id: string
  intent: string
  category: string
  name: string
  nameZh: string
  description: string
  descriptionZh: string
  preview: string
  prompt: string
  slots: LayoutVariantSlot[]
}

export interface LayoutVariantAxis {
  id: string
  nameEn: string
  nameZh: string
  directive: string
}

export const LAYOUT_VARIANT_AXES: LayoutVariantAxis[] = [
  {
    id: 'lateral',
    nameEn: 'Lateral split',
    nameZh: '左右分栏',
    directive:
      'Composition direction: split the canvas into a dominant field on one side and a narrower rail on the other; keep the reading path horizontal and let the rail carry supporting evidence rather than duplicating the hero anchor.'
  },
  {
    id: 'radial',
    nameEn: 'Radial field',
    nameZh: '中心发散',
    directive:
      'Composition direction: place the hero anchor off-center and let secondary modules orbit it with unequal spacing; avoid a symmetric ring and keep one side deliberately open.'
  },
  {
    id: 'band',
    nameEn: 'Horizontal bands',
    nameZh: '横向条带',
    directive:
      'Composition direction: stack two or three full-width horizontal bands with generous vertical gaps; the upper band carries the claim and lower bands carry evidence with decreasing emphasis.'
  },
  {
    id: 'sequence',
    nameEn: 'Sequence path',
    nameZh: '序列路径',
    directive:
      'Composition direction: read left-to-right or top-to-bottom as a visible progression; number the stages and let spacing encode distance between steps.'
  },
  {
    id: 'mosaic',
    nameEn: 'Asymmetric mosaic',
    nameZh: '非对称拼贴',
    directive:
      'Composition direction: build an asymmetric mosaic of two or three unequal modules; the largest module holds the hero anchor and the smaller ones hold support with a real nonzero gap between them.'
  },
  {
    id: 'stacked',
    nameEn: 'Vertical stack',
    nameZh: '纵向堆叠',
    directive:
      'Composition direction: use a narrow measure and a vertical stack with deep whitespace; each module occupies its own row and no row shares a baseline with another.'
  }
]

const variantSlot = (slot: LayoutVariantSlot): LayoutVariantSlot => ({
  ...slot,
  ...(slot.image ? { image: { ...slot.image } } : {})
})

export function expandLayoutVariants(bases: LayoutVariantSource[]): LayoutVariantSource[] {
  const expanded: LayoutVariantSource[] = []
  for (const base of bases) {
    expanded.push({ ...base, slots: base.slots.map(variantSlot) })
    for (const axis of LAYOUT_VARIANT_AXES) {
      expanded.push({
        ...base,
        id: `${base.id}-${axis.id}`,
        name: `${base.name} · ${axis.nameEn}`,
        nameZh: `${base.nameZh}·${axis.nameZh}`,
        description: `${base.description} Composition: ${axis.nameEn.toLowerCase()}.`,
        descriptionZh: `${base.descriptionZh}构图：${axis.nameZh}。`,
        prompt: `${base.prompt} ${axis.directive}`,
        slots: base.slots.map(variantSlot)
      })
    }
  }
  return expanded
}
