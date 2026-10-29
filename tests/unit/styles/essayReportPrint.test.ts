import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * AI 申論批改報告的列印（匯出 PDF）規則：
 * 收合與截斷（.is-collapsed、.is-clamped）只能出現在 @media screen 裡，
 * 這樣列印時內容一律展開；@media print 內要隱藏匯出鈕與所有展開／收合鈕。
 * 元件測試（happy-dom）不會載入 SFC 樣式，所以只能靜態檢查 <style> 原始碼。
 * 每個檢查都附一個反例：把原始碼改壞後，檢查器必須回報失敗，避免檢查空轉。
 */

const COMPONENT = 'app/components/essay/EssayReport.vue'

const readSfc = (): string => readFileSync(resolve(process.cwd(), COMPONENT), 'utf-8')

const readStyle = (sfc: string = readSfc()): string => {
  const match = sfc.match(/<style[^>]*>([\s\S]*?)<\/style>/)
  return match
    ? match[1]!
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/^\s*\/\/.*$/gm, '')
    : ''
}

interface Rule {
  /** 外層 at-rule 前導（例如 "@media screen"），由外而內 */
  context: string[]
  selector: string
  declarations: Record<string, string>
}

/** 逐字元解析 SCSS：每個含宣告的區塊記為一條規則，並記錄它外層的 at-rule */
function parseRules(style: string): Rule[] {
  const rules: Rule[] = []
  const stack: { prelude: string; decls: string }[] = []
  let buffer = ''
  for (const ch of style) {
    if (ch === '{') {
      stack.push({ prelude: buffer.replace(/\s+/g, ' ').trim(), decls: '' })
      buffer = ''
    } else if (ch === ';') {
      if (stack.length) stack[stack.length - 1]!.decls += `${buffer};`
      buffer = ''
    } else if (ch === '}') {
      const top = stack.pop()!
      if (top.decls) {
        const declarations: Record<string, string> = {}
        for (const d of top.decls.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
          declarations[d[1]!] = d[2]!.replace(/\s+/g, ' ').trim()
        }
        rules.push({
          context: stack.filter((s) => s.prelude.startsWith('@')).map((s) => s.prelude),
          selector: top.prelude,
          declarations,
        })
      }
      buffer = ''
    } else {
      buffer += ch
    }
  }
  return rules
}

const inMedia = (rule: Rule, media: string): boolean => rule.context.includes(`@media ${media}`)

/** 選擇器（逗號分隔的任一個）是否包含指定 class */
const mentions = (rule: Rule, cls: string): boolean =>
  rule.selector.split(',').some((s) => new RegExp(String.raw`\.${cls}(?![\w-])`).test(s))

const HIDE_CLASSES = ['is-collapsed', 'is-clamped']

/** 回傳違規描述：提到收合 class 的規則若不在 @media screen 內 */
function collapseViolations(style: string): string[] {
  return parseRules(style)
    .filter((r) => HIDE_CLASSES.some((c) => mentions(r, c)))
    .filter((r) => !inMedia(r, 'screen'))
    .map((r) => `${r.context.join(' > ') || '(最外層)'} ${r.selector}`)
}

/** 回傳違規描述：@media print 內沒有被 display: none 隱藏的按鈕 class */
function printViolations(style: string, classes: string[]): string[] {
  const rules = parseRules(style).filter((r) => inMedia(r, 'print'))
  return classes.filter(
    (cls) =>
      !rules.some(
        (r) => mentions(r, cls) && /^none(\s*!important)?$/.test(r.declarations.display ?? ''),
      ),
  )
}

describe('EssayReport 列印樣式', () => {
  describe('收合與截斷只在 @media screen', () => {
    it('元件確實有 is-collapsed 與 is-clamped 的規則，且隱藏／截斷內容', () => {
      const rules = parseRules(readStyle())
      const collapsed = rules.filter((r) => mentions(r, 'is-collapsed'))
      const clamped = rules.filter((r) => mentions(r, 'is-clamped'))
      expect(collapsed.length).toBeGreaterThan(0)
      expect(clamped.length).toBeGreaterThan(0)
      expect(collapsed.some((r) => r.declarations.display === 'none')).toBe(true)
      expect(clamped.some((r) => '-webkit-line-clamp' in r.declarations)).toBe(true)
    })

    it('所有 .is-collapsed、.is-clamped 規則都在 @media screen 之內，最外層與 @media print 沒有', () => {
      expect(collapseViolations(readStyle())).toEqual([])
    })

    it('@media print 內不碰 .is-collapsed、.is-clamped', () => {
      const printRules = parseRules(readStyle()).filter((r) => inMedia(r, 'print'))
      for (const cls of HIDE_CLASSES) {
        expect(
          printRules.filter((r) => mentions(r, cls)).map((r) => r.selector),
          cls,
        ).toEqual([])
      }
    })

    it('反例：把 .is-collapsed 規則移到 @media 外，檢查器會回報違規', () => {
      const broken = `${readStyle()}\n.is-collapsed { display: none; }\n`
      expect(collapseViolations(broken)).toEqual(['(最外層) .is-collapsed'])
    })

    it('反例：把 .is-clamped 規則放進 @media print，檢查器會回報違規', () => {
      const broken = `${readStyle()}\n@media print { .answer-text.is-clamped { overflow: hidden; } }\n`
      expect(collapseViolations(broken)).toEqual(['@media print .answer-text.is-clamped'])
    })
  })

  describe('@media print 隱藏按鈕', () => {
    it('匯出 PDF 鈕（.export-btn）在列印時 display: none', () => {
      expect(printViolations(readStyle(), ['export-btn'])).toEqual([])
    })

    it('所有展開／收合鈕（.text-btn，含 .toggle-btn）在列印時 display: none', () => {
      expect(printViolations(readStyle(), ['text-btn'])).toEqual([])
    })

    it('樣板中的展開／收合鈕與匯出鈕都帶有被隱藏的 class', () => {
      const sfc = readSfc()
      const template = sfc.slice(0, sfc.indexOf('<script'))
      for (const testid of ['answer-toggle', 'criterion-toggle', 'full-toggle']) {
        const tag = template.match(new RegExp(`<button[^>]*data-testid="${testid}"[^>]*>`))
        expect(tag, testid).not.toBeNull()
        expect(tag![0], testid).toMatch(/class="[^"]*\btext-btn\b/)
      }
      const exportTag = template.match(/<Button[^>]*data-testid="essay-export"[^>]*>/)
      expect(exportTag).not.toBeNull()
      expect(exportTag![0]).toMatch(/class="[^"]*\bexport-btn\b/)
    })

    it('反例：@media print 只在螢幕規則裡隱藏時，檢查器會回報未隱藏的 class', () => {
      const broken = `@media screen { .export-btn, .text-btn { display: none; } }\n@media print { .report-card { display: block; } }`
      expect(printViolations(broken, ['export-btn', 'text-btn'])).toEqual(['export-btn', 'text-btn'])
    })

    it('反例：@media print 內的 .export-btn 不是 display: none 時，檢查器會回報', () => {
      const broken = `@media print { .export-btn { display: block; } .text-btn { display: none; } }`
      expect(printViolations(broken, ['export-btn', 'text-btn'])).toEqual(['export-btn'])
    })
  })

  describe('@media print 隱藏修改標記的狀態行', () => {
    const STATE_IDS = ['markup-pending', 'markup-failed']

    /** 樣板中帶有指定 data-testid 的標籤所用的靜態 class（不假設選擇器叫什麼名字） */
    const classesOf = (sfc: string, testid: string): string[] => {
      const template = sfc.slice(0, sfc.indexOf('<script'))
      const tag = template.match(new RegExp(`<[a-zA-Z][^>]*data-testid="${testid}"[^>]*>`))
      if (!tag) return []
      const cls = tag[0].match(/(?:^|\s)class="([^"]*)"/)
      return cls ? cls[1]!.split(/\s+/).filter(Boolean) : []
    }

    /** 該元素的 class 之中，是否有任何一個在 @media print 內被 display: none 隱藏 */
    const hiddenInPrint = (style: string, classes: string[]): boolean => {
      const rules = parseRules(style).filter((r) => inMedia(r, 'print'))
      return classes.some((cls) =>
        rules.some(
          (r) => mentions(r, cls) && /^none(\s*!important)?$/.test(r.declarations.display ?? ''),
        ),
      )
    }

    /** 該元素的 class 之中，是否有任何一個在 @media print 以外被 display: none 隱藏 */
    const hiddenOutsidePrint = (style: string, classes: string[]): boolean =>
      parseRules(style)
        .filter((r) => !inMedia(r, 'print'))
        .some(
          (r) =>
            classes.some((cls) => mentions(r, cls)) &&
            /^none(\s*!important)?$/.test(r.declarations.display ?? ''),
        )

    it.each(STATE_IDS)('樣板中的 %s 帶有 class，且該 class 在 @media print 內 display: none', (id) => {
      const classes = classesOf(readSfc(), id)
      expect(classes, `${id} 應有 class`).not.toHaveLength(0)
      expect(hiddenInPrint(readStyle(), classes), `${id} 的 class：${classes.join(' ')}`).toBe(true)
    })

    it.each(STATE_IDS)('%s 在螢幕上沒有被 display: none 隱藏（只有列印才藏）', (id) => {
      const classes = classesOf(readSfc(), id)
      expect(hiddenOutsidePrint(readStyle(), classes)).toBe(false)
    })

    it('反例：@media print 內沒有隱藏規則時，檢查器回報未隱藏', () => {
      const sfc = readSfc()
      const classes = classesOf(sfc, 'markup-pending')
      const cls = classes[0]!
      const broken = `@media screen { .${cls} { display: none; } }\n@media print { .${cls} { display: block; } }`
      expect(hiddenInPrint(broken, classes)).toBe(false)
      expect(hiddenOutsidePrint(broken, classes)).toBe(true)
    })

    it('反例：只隱藏 markup-pending 的 class 而漏掉 markup-failed 的 class 時，檢查器能分辨', () => {
      const sfc = readSfc()
      const pending = classesOf(sfc, 'markup-pending')
      const failed = classesOf(sfc, 'markup-failed')
      const only = failed.filter((c) => !pending.includes(c))
      // 兩行共用同一個 class 時沒有可分辨的 class，這個反例就不適用
      if (only.length === 0) return
      const broken = `@media print { .${pending[0]} { display: none; } }`
      expect(hiddenInPrint(broken, pending)).toBe(true)
      expect(hiddenInPrint(broken, only)).toBe(false)
    })
  })
})
