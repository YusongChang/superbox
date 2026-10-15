import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * 學習報告用瀏覽器列印匯出。列印時 default.vue 要隱藏側邊欄、頂部列與頁尾，並取消主內容的
 * max-width 限制，這些全由 <style> 裡的 @media print 決定。
 * 元件測試（happy-dom）不會載入 SFC 的樣式，所以直接讀 default.vue 的原始碼，解析 <style> 檢查。
 * 解析方式沿用 playerDesktopFill.test.ts（去註解、展開巢狀選擇器、記錄規則所在的 at-rule）。
 * 每個檢查都附反例：對真實原始碼做最小修改（替換字串一律用函式形式）後，檢查必須回報失敗，
 * 避免檢查空轉。
 */

const LAYOUT = 'app/layouts/default.vue'
const HIDDEN_IN_PRINT = ['shell-rail', 'app-topbar', 'layout-footer'] as const

interface Declaration {
  prop: string
  value: string
}

interface Rule {
  /** 展開 & 與逗號之後的完整選擇器 */
  selectors: string[]
  /** 所在的 at-rule（沒有則為空字串；多層以 | 連接） */
  media: string
  declarations: Declaration[]
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()

/** 去掉 /* *\/ 與 // 註解；字串與 url(...) 裡的 // 保留 */
function stripComments(scss: string): string {
  let out = ''
  let i = 0
  while (i < scss.length) {
    const ch = scss[i]!
    const pair = scss.slice(i, i + 2)
    if (pair === '/*') {
      const end = scss.indexOf('*/', i + 2)
      i = end === -1 ? scss.length : end + 2
      out += ' '
    } else if (pair === '//') {
      while (i < scss.length && scss[i] !== '\n') i++
    } else if (ch === '"' || ch === "'") {
      let j = i + 1
      while (j < scss.length && scss[j] !== ch) j += scss[j] === '\\' ? 2 : 1
      out += scss.slice(i, j + 1)
      i = j + 1
    } else if (/^url\(/i.test(scss.slice(i, i + 4))) {
      const end = scss.indexOf(')', i)
      const stop = end === -1 ? scss.length : end + 1
      out += scss.slice(i, stop)
      i = stop
    } else {
      out += ch
      i++
    }
  }
  return out
}

/** 以最外層的逗號切開；括號內的逗號不切 */
function splitList(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    if (ch === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  parts.push(current)
  return parts.map(tidy).filter(Boolean)
}

/** 巢狀選擇器展開：有 & 就以父層取代，沒有就是「父層 空白 子層」 */
function expandSelectors(parents: string[], prelude: string): string[] {
  const children = splitList(prelude)
  if (parents.length === 0) return children
  return parents.flatMap((parent) =>
    children.map((child) =>
      tidy(child.includes('&') ? child.split('&').join(parent) : `${parent} ${child}`),
    ),
  )
}

/** 把 SCSS 解析成規則清單；@media 等 at-rule 是容器，規則會記下所在的 at-rule */
function parseRules(scss: string): Rule[] {
  const src = stripComments(scss)
  const rules: Rule[] = []
  let pos = 0

  const readStatement = (): { text: string; end: string } => {
    let text = ''
    let depth = 0
    while (pos < src.length) {
      const ch = src[pos]!
      if (ch === '"' || ch === "'") {
        let j = pos + 1
        while (j < src.length && src[j] !== ch) j += src[j] === '\\' ? 2 : 1
        text += src.slice(pos, j + 1)
        pos = j + 1
        continue
      }
      pos++
      if (ch === '(' || ch === '[') depth++
      else if (ch === ')' || ch === ']') depth--
      else if (depth <= 0 && (ch === ';' || ch === '{' || ch === '}')) {
        return { text: text.trim(), end: ch }
      }
      text += ch
    }
    return { text: text.trim(), end: '' }
  }

  const parseBlock = (
    parents: string[],
    owner: Rule | undefined,
    media: string,
    depth: number,
  ): void => {
    for (;;) {
      const { text, end } = readStatement()
      if (end === '{') {
        if (text.startsWith('@')) {
          const nested = media ? `${media} | ${tidy(text)}` : tidy(text)
          // 規則裡的 @media：裡面的宣告屬於「同選擇器、在這個 @media 之下」的另一條規則，
          // 不能算在外層規則上，否則 .shell-rail 在 ≤768px 的 display: none 會被當成無條件隱藏
          const inner: Rule | undefined = owner
            ? { selectors: owner.selectors, media: nested, declarations: [] }
            : undefined
          if (inner) rules.push(inner)
          parseBlock(parents, inner, nested, depth + 1)
        } else {
          const rule: Rule = { selectors: expandSelectors(parents, text), media, declarations: [] }
          rules.push(rule)
          parseBlock(rule.selectors, rule, media, depth + 1)
        }
        continue
      }
      const colon = text.indexOf(':')
      if (owner && colon > 0 && !text.startsWith('@')) {
        owner.declarations.push({
          prop: text.slice(0, colon).trim().toLowerCase(),
          value: tidy(text.slice(colon + 1)),
        })
      }
      if (end === ';') continue
      // 大括號不成對時直接報錯，免得解析提早結束、後面的規則沒被檢查卻仍然通過
      if (end === '}' && depth === 0) throw new Error('樣式多了一個 }')
      if (end === '' && depth > 0) throw new Error('樣式少了一個 }')
      return
    }
  }

  parseBlock([], undefined, '', 0)
  return rules
}

/** 取出所有 <style …> 與 </style> 之間的內容（default.vue 有兩段） */
const styleOfSource = (source: string): string =>
  [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!).join('\n')

const readLayout = () => readFileSync(resolve(process.cwd(), LAYOUT), 'utf-8')
const rulesOf = (source: string) => parseRules(styleOfSource(source))

/** 比較用：去掉 !important、空白差異，轉小寫 */
const norm = (value: string) =>
  value
    .replace(/\s*!important\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** 選擇器（含 :deep(...) 裡）是否提到這個類別 */
const mentions = (selector: string, cls: string) =>
  new RegExp(`\\.${cls}(?![\\w-])`).test(selector)

/** 以括號外的空白與 > + ~ 切段，取最後一段（複合選擇器）；:deep(.x) 的括號內容留在該段裡 */
function lastCompound(selector: string): string {
  let depth = 0
  let current = ''
  let last = ''
  for (const ch of selector) {
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    if (depth === 0 && /[\s>+~]/.test(ch)) {
      if (current) last = current
      current = ''
    } else {
      current += ch
    }
  }
  return current || last
}

/** 選擇器的最後一段提到這個類別：.app-shell .layout-main 算 layout-main，不算 app-shell */
const targets = (selector: string, cls: string) => mentions(lastCompound(selector), cls)

/** 規則是否位在 @media print 之內 */
const inPrint = (rule: Rule) => rule.media.split(' | ').some((m) => /^@media\s+print$/i.test(m))

/** 列印時，cls 被 display: none 隱藏 */
function hiddenInPrint(rules: Rule[], cls: string): boolean {
  return rules.some(
    (rule) =>
      inPrint(rule) &&
      rule.selectors.some((s) => targets(s, cls)) &&
      rule.declarations.some((d) => d.prop === 'display' && norm(d.value) === 'none'),
  )
}

/** 列印時 .layout-main 取消 max-width 限制（none、100% 或重設為預設值） */
function layoutMainUncapped(rules: Rule[]): boolean {
  return rules.some(
    (rule) =>
      inPrint(rule) &&
      rule.selectors.some((s) => targets(s, 'layout-main')) &&
      rule.declarations.some(
        (d) => d.prop === 'max-width' && ['none', '100%', 'unset', 'initial'].includes(norm(d.value)),
      ),
  )
}

/**
 * 螢幕上就生效的 display: none：不在 @media print 內，也不限定視窗寬度。
 * （.shell-rail 在 ≤768px 本來就隱藏，那是依視窗寬度的條件規則，不算列印規則外洩。）
 */
function screenLeaks(rules: Rule[], cls: string): Declaration[] {
  return rules
    .filter(
      (rule) =>
        !inPrint(rule) &&
        !/\b(?:min|max)-width\b/i.test(rule.media) &&
        rule.selectors.some((s) => targets(s, cls)),
    )
    .flatMap((rule) => rule.declarations)
    .filter((d) => d.prop === 'display' && norm(d.value) === 'none')
}

/** 取得 @media print 區塊的 [起, 迄) 位置（大括號內的內容） */
function printBlockRange(source: string): [number, number] {
  const head = /@media\s+print\s*\{/.exec(source)
  if (!head) throw new Error('找不到 @media print')
  const start = head.index + head[0].length
  let depth = 1
  for (let i = start; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}' && --depth === 0) return [start, i]
  }
  throw new Error('@media print 沒有結尾')
}

/** 只修改 @media print 區塊的內容，其餘原樣保留 */
function mutatePrint(source: string, fn: (block: string) => string): string {
  const [start, end] = printBlockRange(source)
  return source.slice(0, start) + fn(source.slice(start, end)) + source.slice(end)
}

describe('default.vue 的列印樣式', () => {
  const source = readLayout()
  const rules = rulesOf(source)

  it('檔案有 @media print 區塊，且解析得到列印規則（解析器沒有空轉）', () => {
    expect(/@media\s+print\s*\{/.test(source)).toBe(true)
    expect(rules.filter(inPrint).length).toBeGreaterThan(0)
    // 對照：解析得到既有的 .layout-main 螢幕規則
    expect(
      rules.some((r) => !inPrint(r) && r.media === '' && r.selectors.includes('.layout-main')),
    ).toBe(true)
  })

  describe.each(HIDDEN_IN_PRINT)('.%s', (cls) => {
    it('列印時 display: none', () => {
      expect(hiddenInPrint(rules, cls)).toBe(true)
    })

    it('沒有在 @media print 之外無條件隱藏（螢幕上仍顯示）', () => {
      expect(screenLeaks(rules, cls)).toEqual([])
    })

    it('反例：把列印區塊裡的 display: none 改成 block，檢查必須失敗', () => {
      const mutated = mutatePrint(source, (block) =>
        block.replace(/display:\s*none/g, () => 'display: block'),
      )
      expect(hiddenInPrint(rulesOf(mutated), cls)).toBe(false)
    })

    it('反例：把列印區塊裡的類別名稱改掉，只有這個類別的檢查失敗', () => {
      const mutated = mutatePrint(source, (block) =>
        block.split(`.${cls}`).join('.renamed-by-test'),
      )
      expect(hiddenInPrint(rulesOf(mutated), cls)).toBe(false)
      HIDDEN_IN_PRINT.filter((other) => other !== cls).forEach((other) => {
        expect(hiddenInPrint(rulesOf(mutated), other)).toBe(true)
      })
    })

    it('反例：把 @media print 換成 @media all，display: none 變成螢幕規則，外洩檢查必須失敗', () => {
      const mutated = source.replace(/@media\s+print/g, () => '@media all')
      expect(hiddenInPrint(rulesOf(mutated), cls)).toBe(false)
      expect(screenLeaks(rulesOf(mutated), cls).length).toBeGreaterThan(0)
    })

    it('反例：在螢幕規則裡加上 display: none，外洩檢查必須失敗', () => {
      // 在第一個 <style> 的結尾前加一條無條件規則
      const mutated = source.replace(/<\/style>/, () => `.${cls} { display: none; }\n</style>`)
      expect(screenLeaks(rulesOf(mutated), cls)).toEqual([{ prop: 'display', value: 'none' }])
    })
  })

  describe('.layout-main', () => {
    it('列印時取消 max-width 限制', () => {
      expect(layoutMainUncapped(rules)).toBe(true)
    })

    it('螢幕上的 max-width: 1400px 規則沒有被改掉', () => {
      const screen = rules
        .filter((r) => !inPrint(r) && r.media === '' && r.selectors.includes('.layout-main'))
        .flatMap((r) => r.declarations)
        .filter((d) => d.prop === 'max-width')
        .map((d) => norm(d.value))
      expect(screen).toEqual(['1400px'])
    })

    it('反例：把列印區塊裡的 max-width 改回 1400px，檢查必須失敗', () => {
      const mutated = mutatePrint(source, (block) =>
        block.replace(/max-width:\s*[^;}]+/g, () => 'max-width: 1400px'),
      )
      expect(layoutMainUncapped(rulesOf(mutated))).toBe(false)
    })

    it('反例：移除列印區塊裡的 max-width 宣告，檢查必須失敗', () => {
      const mutated = mutatePrint(source, (block) =>
        block.replace(/max-width:\s*[^;}]+;?/g, () => ''),
      )
      expect(layoutMainUncapped(rulesOf(mutated))).toBe(false)
    })

    it('反例：把 @media print 換成 @media screen，檢查必須失敗', () => {
      const mutated = source.replace(/@media\s+print/g, () => '@media screen')
      expect(layoutMainUncapped(rulesOf(mutated))).toBe(false)
    })
  })

  it('輔助函式的反例：規則裡依視窗寬度的 display: none 不算外洩，無條件的才算', () => {
    const conditional = parseRules('.a { color: red; @media (max-width: 768px) { display: none; } }')
    expect(screenLeaks(conditional, 'a')).toEqual([])
    expect(screenLeaks(parseRules('.a { display: none; }'), 'a')).toHaveLength(1)
    // 對照：真實檔案裡 .shell-rail 的 ≤768px 隱藏規則確實被解析成條件規則
    expect(
      rules.some(
        (r) =>
          r.selectors.includes('.shell-rail') &&
          /max-width/.test(r.media) &&
          r.declarations.some((d) => d.prop === 'display'),
      ),
    ).toBe(true)
  })

  it('輔助函式的反例：.app-shell .layout-main 只算 layout-main，不算 app-shell', () => {
    const parsed = parseRules('@media print { .app-shell .layout-main { display: none; } }')
    expect(hiddenInPrint(parsed, 'layout-main')).toBe(true)
    expect(hiddenInPrint(parsed, 'app-shell')).toBe(false)
  })
})
