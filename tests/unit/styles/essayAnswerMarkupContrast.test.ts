import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * 學生作答修改標記的色彩對比與非純色彩標示：
 * - 改寫（藍）用 --c-ai 當小字或白字底色時對比不到 WCAG AA 4.5:1，
 *   所以改寫的 ins 文字、「改寫」種類小標文字、改寫編號底色改用 --c-ai-dark（#0369a1）。
 * - 所有 ins（補充與改寫）都要有底線，不能只靠顏色區分。
 * 元件測試（happy-dom）不會載入 SFC 樣式，所以只能靜態檢查原始碼。
 * 每個檢查都附反例：把原始碼改壞後，檢查器必須回報失敗，避免檢查空轉。
 */

const COMPONENT = 'app/components/essay/EssayAnswerMarkup.vue'
const TOKENS = 'app/assets/styles/tokens.scss'

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf-8')

const readStyle = (sfc: string = read(COMPONENT)): string => {
  const match = sfc.match(/<style[^>]*>([\s\S]*?)<\/style>/)
  return match
    ? match[1]!
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/^\s*\/\/.*$/gm, '')
    : ''
}

interface Rule {
  /** 展開巢狀（&）後的完整選擇器，逗號分隔的各項 */
  selectors: string[]
  declarations: Record<string, string>
}

/** 逐字元解析 SCSS，並把巢狀選擇器展開（& 取代為父層，否則以空白接在父層後） */
function parseRules(style: string): Rule[] {
  const rules: Rule[] = []
  const stack: { selectors: string[]; at: boolean; decls: string }[] = []
  let buffer = ''
  const parentSelectors = (): string[] => {
    for (let i = stack.length - 1; i >= 0; i--) if (!stack[i]!.at) return stack[i]!.selectors
    return []
  }
  for (const ch of style) {
    if (ch === '{') {
      const prelude = buffer.replace(/\s+/g, ' ').trim()
      if (prelude.startsWith('@')) {
        stack.push({ selectors: [], at: true, decls: '' })
      } else {
        const parents = parentSelectors()
        const own = prelude.split(',').map((s) => s.trim()).filter(Boolean)
        const selectors = own.flatMap((s) =>
          parents.length
            ? parents.map((p) => (s.includes('&') ? s.replaceAll('&', p) : `${p} ${s}`))
            : [s],
        )
        stack.push({ selectors, at: false, decls: '' })
      }
      buffer = ''
    } else if (ch === ';') {
      if (stack.length) stack[stack.length - 1]!.decls += `${buffer};`
      buffer = ''
    } else if (ch === '}') {
      const top = stack.pop()!
      const tail = buffer.trim()
      const decls = tail.includes(':') ? `${top.decls}${tail};` : top.decls
      if (!top.at && decls) {
        const declarations: Record<string, string> = {}
        for (const d of decls.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
          declarations[d[1]!] = d[2]!.replace(/\s+/g, ' ').trim()
        }
        rules.push({ selectors: top.selectors, declarations })
      }
      buffer = ''
    } else {
      buffer += ch
    }
  }
  return rules
}

/** 選擇器的最後一個複合選擇器 */
const lastCompound = (selector: string): string => selector.trim().split(/[\s>+~]+/).pop() ?? ''

/** 選擇器的最後一個複合選擇器是 ins（可帶 class） */
const targetsIns = (selector: string): boolean => /^ins(?![\w-])/.test(lastCompound(selector))
const targetsInsRule = (r: Rule): boolean => r.selectors.some(targetsIns)

/** 改寫的 ins 文字：選擇器含 .is-rewrite 且最後落在 ins */
const isRewriteIns = (selector: string): boolean =>
  /\.is-rewrite(?![\w-])/.test(selector) && targetsIns(selector)

/** 改寫種類小標：最後一個複合選擇器同時有 .markup-kind 與 .is-rewrite */
const isRewriteKind = (selector: string): boolean => {
  const last = lastCompound(selector)
  return /\.markup-kind(?![\w-])/.test(last) && /\.is-rewrite(?![\w-])/.test(last)
}

/** 改寫編號：最後一個複合選擇器同時有 .markup-marker 與 .is-rewrite */
const isRewriteMarker = (selector: string): boolean => {
  const last = lastCompound(selector)
  return /\.markup-marker(?![\w-])/.test(last) && /\.is-rewrite(?![\w-])/.test(last)
}

const rulesFor = (style: string, matcher: (selector: string) => boolean): Rule[] =>
  parseRules(style).filter((r) => r.selectors.some(matcher))

/** 違規描述：沒有任何規則，或規則的指定屬性不是 var(--c-ai-dark)，或有規則用了 var(--c-ai) */
function darkViolations(
  style: string,
  matcher: (selector: string) => boolean,
  prop: 'color' | 'background',
  label: string,
): string[] {
  const rules = rulesFor(style, matcher)
  const out: string[] = []
  if (!rules.some((r) => r.declarations[prop] === 'var(--c-ai-dark)')) {
    out.push(`${label} 沒有 ${prop}: var(--c-ai-dark)`)
  }
  for (const r of rules) {
    for (const p of ['color', 'background', 'background-color']) {
      if (r.declarations[p] === 'var(--c-ai)') out.push(`${label} 的 ${r.selectors.join(', ')} 用了 ${p}: var(--c-ai)`)
    }
  }
  return out
}

/** 違規描述：沒有 ins 規則設 text-decoration-line: underline，或有 ins 規則設 text-decoration: none */
function underlineViolations(style: string): string[] {
  const rules = parseRules(style).filter(targetsInsRule)
  const out: string[] = []
  if (!rules.some((r) => r.declarations['text-decoration-line'] === 'underline')) {
    out.push('ins 沒有 text-decoration-line: underline')
  }
  for (const r of rules) {
    if (/^none\b/.test(r.declarations['text-decoration'] ?? '')) {
      out.push(`${r.selectors.join(', ')} 設了 text-decoration: none`)
    }
    if (/^none\b/.test(r.declarations['text-decoration-line'] ?? '')) {
      out.push(`${r.selectors.join(', ')} 設了 text-decoration-line: none`)
    }
  }
  return out
}

describe('EssayAnswerMarkup 色彩對比', () => {
  describe('tokens.scss', () => {
    it('定義 --c-ai-dark: #0369a1', () => {
      expect(read(TOKENS)).toMatch(/--c-ai-dark:\s*#0369a1\s*;/i)
    })

    it('--c-ai 與 --c-ai-light 的值沒有被更動', () => {
      const tokens = read(TOKENS)
      expect(tokens).toMatch(/--c-ai:\s*#0284c7\s*;/i)
      expect(tokens).toMatch(/--c-ai-light:\s*#f0f9ff\s*;/i)
    })
  })

  describe('改寫（藍）改用 --c-ai-dark', () => {
    it('改寫的 ins 文字 color 是 var(--c-ai-dark)，且沒有規則設 var(--c-ai)', () => {
      expect(darkViolations(readStyle(), isRewriteIns, 'color', '改寫 ins')).toEqual([])
    })

    it('「改寫」種類小標文字 color 是 var(--c-ai-dark)，且沒有規則設 var(--c-ai)', () => {
      expect(darkViolations(readStyle(), isRewriteKind, 'color', '改寫小標')).toEqual([])
    })

    it('改寫編號底色 background 是 var(--c-ai-dark)，且沒有規則設 var(--c-ai)', () => {
      expect(darkViolations(readStyle(), isRewriteMarker, 'background', '改寫編號')).toEqual([])
    })

    it('反例：改寫 ins 文字改回 var(--c-ai) 時，檢查器會回報', () => {
      const broken = `.markup-mark.is-rewrite ins { color: var(--c-ai); background: var(--c-ai-light); }`
      const out = darkViolations(broken, isRewriteIns, 'color', '改寫 ins')
      expect(out.length).toBeGreaterThan(0)
    })

    it('反例：巢狀的改寫小標用 var(--c-ai) 時，檢查器會回報', () => {
      const broken = `.markup-kind { &.is-rewrite { background: var(--c-ai-light); color: var(--c-ai); } }`
      expect(darkViolations(broken, isRewriteKind, 'color', '改寫小標').length).toBeGreaterThan(0)
    })

    it('反例：巢狀的改寫編號底色用 var(--c-ai) 時，檢查器會回報', () => {
      const broken = `.markup-marker { &.is-rewrite { background: var(--c-ai); } }`
      expect(darkViolations(broken, isRewriteMarker, 'background', '改寫編號').length).toBeGreaterThan(0)
    })

    it('反例：找不到對應規則時，檢查器會回報', () => {
      expect(darkViolations('.other { color: red; }', isRewriteKind, 'color', '改寫小標')).toHaveLength(1)
    })

    it('正例：巢狀與非巢狀的正確寫法都不回報', () => {
      const good = `
        .markup-mark.is-rewrite ins { color: var(--c-ai-dark); background: var(--c-ai-light); }
        .markup-kind { &.is-rewrite { background: var(--c-ai-light); color: var(--c-ai-dark); } }
        .markup-marker { &.is-rewrite { background: var(--c-ai-dark); } &:focus-visible { outline: 2px solid var(--c-ai); } }
      `
      expect(darkViolations(good, isRewriteIns, 'color', 'x')).toEqual([])
      expect(darkViolations(good, isRewriteKind, 'color', 'x')).toEqual([])
      expect(darkViolations(good, isRewriteMarker, 'background', 'x')).toEqual([])
    })
  })

  describe('ins 不只靠顏色：有底線', () => {
    it('ins 規則設 text-decoration-line: underline，且沒有 ins 規則設 text-decoration: none', () => {
      expect(underlineViolations(readStyle())).toEqual([])
    })

    it('ins 規則的底線粗細是 1px、與文字距離 3px', () => {
      const rules = parseRules(readStyle()).filter(targetsInsRule)
      const merged = Object.assign({}, ...rules.map((r) => r.declarations)) as Record<string, string>
      expect(merged['text-decoration-thickness']).toBe('1px')
      expect(merged['text-underline-offset']).toBe('3px')
    })

    it('反例：ins 規則留著 text-decoration: none 時，檢查器會回報', () => {
      const broken = `ins { padding: 0 2px; text-decoration: none; }`
      expect(underlineViolations(broken).length).toBeGreaterThan(0)
    })

    it('反例：沒有任何 ins 底線規則時，檢查器會回報', () => {
      expect(underlineViolations('del { text-decoration-thickness: 2px; }')).toHaveLength(1)
    })

    it('正例：有底線且沒有 none 時不回報', () => {
      const good = `ins { text-decoration-line: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }`
      expect(underlineViolations(good)).toEqual([])
    })
  })
})
