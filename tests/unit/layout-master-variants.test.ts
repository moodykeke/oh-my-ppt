import { describe, expect, it } from 'vitest'
import {
  expandLayoutVariants,
  LAYOUT_VARIANT_AXES,
  type LayoutVariantSource
} from '@shared/layout-master-variants'
import { getLayoutMasterTemplates, formatLayoutMasterPrompt } from '@shared/layout-master'
import { LAYOUT_INTENTS } from '@shared/layout-intent'

const base = (id: string, intent: string): LayoutVariantSource => ({
  id,
  intent,
  category: intent,
  name: `Base ${id}`,
  nameZh: `基础 ${id}`,
  description: 'base description',
  descriptionZh: '基础描述',
  preview: 'editorial',
  prompt: 'base prompt',
  slots: [
    { id: 'title', role: 'title', required: true, priority: 'hero', maxChars: 80 },
    {
      id: 'visual',
      role: 'visual',
      required: false,
      priority: 'support',
      image: { policy: 'optional', role: 'hero-image', layer: 'visual' }
    }
  ]
})

describe('expandLayoutVariants', () => {
  it('produces the base plus one variant per axis', () => {
    const expanded = expandLayoutVariants([base('cover-statement', 'cover')])
    expect(expanded).toHaveLength(LAYOUT_VARIANT_AXES.length + 1)
    expect(new Set(expanded.map((item) => item.id)).size).toBe(expanded.length)
  })

  it('keeps intent and slot semantics while changing composition wording', () => {
    const expanded = expandLayoutVariants([base('data-metrics', 'data-focus')])
    const lateral = expanded.find((item) => item.id === 'data-metrics-lateral')
    expect(lateral?.intent).toBe('data-focus')
    expect(lateral?.slots.map((slot) => slot.id)).toEqual(['title', 'visual'])
    expect(lateral?.prompt).toContain('Composition direction')
    expect(lateral?.nameZh).toContain('左右分栏')
  })

  it('does not share mutable slot objects between variants', () => {
    const expanded = expandLayoutVariants([base('summary-takeaway', 'summary')])
    const [, first, second] = expanded
    first.slots[0].maxChars = 1
    expect(second.slots[0].maxChars).toBe(80)
  })
})

describe('layout master library', () => {
  it('expands every intent well beyond the upstream baseline', () => {
    const templates = getLayoutMasterTemplates()
    expect(templates.length).toBeGreaterThanOrEqual(180)
    for (const intent of LAYOUT_INTENTS) {
      const count = templates.filter((template) => template.intent === intent).length
      expect(count).toBeGreaterThanOrEqual(10)
    }
  })

  it('keeps ids unique and every template usable', () => {
    const templates = getLayoutMasterTemplates()
    expect(new Set(templates.map((template) => template.id)).size).toBe(templates.length)
    for (const template of templates) {
      expect(template.slots.length).toBeGreaterThan(0)
      expect(template.prompt.trim().length).toBeGreaterThan(0)
      expect(template.layoutContractVersion).toBe(1)
    }
  })

  it('formats a complete prompt for every template with unique slot anchors', () => {
    const templates = getLayoutMasterTemplates()
    for (const template of templates) {
      const prompt = formatLayoutMasterPrompt(template)
      expect(prompt).toContain(`(${template.id})`)
      expect(prompt).toContain('data-ppt-slot')
      const slotIds = template.slots.map((slot) => slot.id)
      expect(new Set(slotIds).size).toBe(slotIds.length)
      expect(template.slots.some((slot) => slot.required)).toBe(true)
    }
  })
})
