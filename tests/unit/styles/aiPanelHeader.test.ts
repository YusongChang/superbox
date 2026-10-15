import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * AI 助教面板標題列的版面：標題與操作按鈕在第 1 列，科目標籤獨佔第 2 列，
 * 不再和標題擠在同一列、也不再有 12rem 的寬度上限。
 * 元件測試（happy-dom）不會載入 SFC 樣式，所以只能靜態檢查 <style> 原始碼。
 * 每個檢查都附一個反例：把值改掉後，檢查器必須回報失敗，避免檢查空轉。
 */

const PANEL = 'app/components/player/AiAssistantPanel.vue'

const readStyle = (): string => {
  const sfc = readFileSync(resolve(process.cwd(), PANEL), 'utf-8')
  const match = sfc.match(/<style[^>]*>([\s\S]*?)<\/style>/)
  return match ? match[1]!.replace(/\/\*[\s\S]*?\*\//g, ' ') : ''
}

/** 取得頂層規則的宣告；巢狀規則（& 開頭）之後的內容不計入 */
function declarations(style: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = style.match(new RegExp(`^${escaped}\\s*\\{([\\s\\S]*?)^\\}`, 'm'))
  if (!m) return {}
  let body = m[1]!
  const nested = body.search(/^\s*&/m)
  if (nested !== -1) body = body.slice(0, nested)
  const result: Record<string, string> = {}
  for (const d of body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
    result[d[1]!] = d[2]!.replace(/\s+/g, ' ').trim()
  }
  return result
}

type Expectation = [selector: string, prop: string, value: string]

const EXPECTED: Expectation[] = [
  ['.ai-panel__header', 'display', 'grid'],
  ['.ai-panel__header', 'grid-template-columns', 'auto minmax(0, 1fr) auto'],
  ['.ai-panel__title', 'grid-row', '1'],
  ['.ai-panel__title', 'grid-column', '1'],
  ['.ai-panel__actions', 'grid-row', '1'],
  ['.ai-panel__actions', 'grid-column', '3'],
  ['.ai-panel__tag', 'grid-row', '2'],
  ['.ai-panel__tag', 'grid-column', '1 / -1'],
  ['.ai-panel__tag', 'max-width', '100%'],
  ['.ai-panel__tag', 'text-overflow', 'ellipsis'],
  ['.ai-panel__tag', 'white-space', 'nowrap'],
]

/** 回傳不符合的項目（空陣列表示全部符合） */
function check(style: string): string[] {
  const failures = EXPECTED.filter(
    ([selector, prop, value]) => declarations(style, selector)[prop] !== value,
  ).map(([selector, prop, value]) => `${selector} { ${prop}: ${value} }`)
  if ('max-width' in declarations(style, '.ai-panel__tag')) {
    if (/12rem/.test(declarations(style, '.ai-panel__tag')['max-width']!)) {
      failures.push('.ai-panel__tag 不可再有 max-width: 12rem')
    }
  }
  return failures
}

describe('AiAssistantPanel 標題列版面', () => {
  const style = readStyle()

  it('能讀到元件的 <style>', () => {
    expect(style).toContain('.ai-panel__header')
  })

  it('標題列是三欄 grid：標題、可收縮的空白、操作按鈕', () => {
    const header = declarations(style, '.ai-panel__header')
    expect(header['display']).toBe('grid')
    expect(header['grid-template-columns']).toBe('auto minmax(0, 1fr) auto')
  })

  it('標題固定在第 1 列第 1 欄', () => {
    const title = declarations(style, '.ai-panel__title')
    expect(title['grid-row']).toBe('1')
    expect(title['grid-column']).toBe('1')
  })

  it('操作按鈕固定在第 1 列第 3 欄', () => {
    const actions = declarations(style, '.ai-panel__actions')
    expect(actions['grid-row']).toBe('1')
    expect(actions['grid-column']).toBe('3')
  })

  it('科目標籤獨佔第 2 列並橫跨全部欄', () => {
    const tag = declarations(style, '.ai-panel__tag')
    expect(tag['grid-row']).toBe('2')
    expect(tag['grid-column']).toBe('1 / -1')
  })

  it('科目標籤最大寬度是 100%，不再限制為 12rem', () => {
    const tag = declarations(style, '.ai-panel__tag')
    expect(tag['max-width']).toBe('100%')
    expect(Object.values(tag).join(' ')).not.toContain('12rem')
  })

  it('科目標籤過長時仍以省略號截斷且不換行', () => {
    const tag = declarations(style, '.ai-panel__tag')
    expect(tag['text-overflow']).toBe('ellipsis')
    expect(tag['white-space']).toBe('nowrap')
  })

  describe('檢查器的反例', () => {
    it('真實原始碼全部符合', () => {
      expect(check(style)).toEqual([])
    })

    it('標題列改回 flex 時回報失敗', () => {
      const mutated = style.replace(/display:\s*grid/, 'display: flex')
      expect(check(mutated)).toContain('.ai-panel__header { display: grid }')
    })

    it('標籤改回 max-width: 12rem 時回報失敗', () => {
      const mutated = style.replace(
        /(\.ai-panel__tag\s*\{[^}]*?)max-width:\s*100%/,
        '$1max-width: 12rem',
      )
      expect(mutated).not.toBe(style)
      const failures = check(mutated)
      expect(failures).toContain('.ai-panel__tag { max-width: 100% }')
      expect(failures).toContain('.ai-panel__tag 不可再有 max-width: 12rem')
    })

    it('標籤移回第 1 列時回報失敗', () => {
      const mutated = style.replace(
        /(\.ai-panel__tag\s*\{[^}]*?)grid-row:\s*2/,
        '$1grid-row: 1',
      )
      expect(mutated).not.toBe(style)
      expect(check(mutated)).toContain('.ai-panel__tag { grid-row: 2 }')
    })

    it('操作按鈕移出第 3 欄時回報失敗', () => {
      const mutated = style.replace(
        /(\.ai-panel__actions\s*\{[^}]*?)grid-column:\s*3/,
        '$1grid-column: 2',
      )
      expect(mutated).not.toBe(style)
      expect(check(mutated)).toContain('.ai-panel__actions { grid-column: 3 }')
    })
  })
})
