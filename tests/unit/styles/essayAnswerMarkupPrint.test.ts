import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * 學生作答修改標記的列印（匯出 PDF）規則：
 * 一律印「AI 修改」畫面與「為什麼這樣改」，不論學生切在哪個畫面。
 * 所以 .is-hidden（切到原文時隱藏的 class）只能出現在 @media screen 裡；
 * @media print 內切換鈕隱藏、「原文」畫面 display: none、「AI 修改」與理由清單顯示。
 * 元件測試（happy-dom）不會載入 SFC 樣式，所以只能靜態檢查 <style> 原始碼。
 * 各 data-testid 對應的 class 從樣板讀出，不寫死 class 名稱。
 * 每個檢查都附一個反例：把原始碼改壞後，檢查器必須回報失敗，避免檢查空轉。
 */

const COMPONENT = 'app/components/essay/EssayAnswerMarkup.vue'

const readSfc = (): string => readFileSync(resolve(process.cwd(), COMPONENT), 'utf-8')

const readTemplate = (sfc: string = readSfc()): string => {
  // 頂層 <template> 在行首開始、行首結束；script 與 style 區塊不算
  const start = sfc.search(/^<template[^>]*>/m)
  const end = sfc.search(/^<\/template>/m)
  return start === -1 || end === -1 ? '' : sfc.slice(start, end)
}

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
      // 最後一條宣告可以沒有分號
      const tail = buffer.trim()
      const decls = tail.includes(':') ? `${top.decls}${tail};` : top.decls
      if (decls) {
        const declarations: Record<string, string> = {}
        for (const d of decls.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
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

const isNone = (rule: Rule): boolean => /^none(\s*!important)?$/.test(rule.declarations.display ?? '')
const isShown = (rule: Rule): boolean => {
  const d = rule.declarations.display
  return d !== undefined && !/^none\b/.test(d)
}

interface Tag {
  /** 開頭標籤的原始字串 */
  raw: string
  /** 靜態 class 的各個 token */
  classes: string[]
  testid: string | null
  /** 外層元素（由近到遠）的開頭標籤 */
  ancestors: Tag[]
}

const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link'])

/** 掃描樣板的所有開頭標籤，記錄靜態 class、data-testid 與祖先鏈 */
function scanTags(template: string): Tag[] {
  const tags: Tag[] = []
  const open: Tag[] = []
  const re = /<(\/?)([A-Za-z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g
  for (const m of template.matchAll(re)) {
    const closing = m[1] === '/'
    const name = m[2]!.toLowerCase()
    const attrs = m[3]!
    if (closing) {
      open.pop()
      continue
    }
    const cls = attrs.match(/(?:^|\s)class="([^"]*)"/)
    const testid = attrs.match(/data-testid="([^"]*)"/)
    const tag: Tag = {
      raw: m[0],
      classes: cls ? cls[1]!.split(/\s+/).filter(Boolean) : [],
      testid: testid ? testid[1]! : null,
      ancestors: [...open].reverse(),
    }
    tags.push(tag)
    const selfClosing = attrs.trimEnd().endsWith('/') || VOID.has(name)
    if (!selfClosing) open.push(tag)
  }
  return tags
}

const tagOf = (template: string, testid: string): Tag | undefined =>
  scanTags(template).find((t) => t.testid === testid)

/** 回傳違規描述：提到指定 class 的規則若不在 @media screen 內 */
function screenOnlyViolations(style: string, cls: string): string[] {
  return parseRules(style)
    .filter((r) => mentions(r, cls))
    .filter((r) => !inMedia(r, 'screen'))
    .map((r) => `${r.context.join(' > ') || '(最外層)'} ${r.selector}`)
}

/** 回傳違規描述：@media print 內沒有任何一個 class 被 display: none 隱藏 */
function printHiddenViolations(style: string, classes: string[]): string[] {
  const rules = parseRules(style).filter((r) => inMedia(r, 'print'))
  return rules.some((r) => classes.some((c) => mentions(r, c)) && isNone(r))
    ? []
    : [`@media print 內沒有隱藏 ${classes.map((c) => `.${c}`).join(', ')}`]
}

/** 回傳違規描述：@media print 內沒有任何一個 class 明確顯示，或有 class 被隱藏 */
function printShownViolations(style: string, classes: string[]): string[] {
  const rules = parseRules(style).filter((r) => inMedia(r, 'print'))
  const out: string[] = []
  if (!rules.some((r) => classes.some((c) => mentions(r, c)) && isShown(r))) {
    out.push(`@media print 內沒有顯示 ${classes.map((c) => `.${c}`).join(', ')}`)
  }
  for (const r of rules) {
    if (classes.some((c) => mentions(r, c)) && isNone(r)) out.push(`@media print 隱藏了 ${r.selector}`)
  }
  return out
}

describe('EssayAnswerMarkup 列印樣式', () => {
  const template = readTemplate()

  it('樣板中三個畫面與兩個切換鈕都帶有靜態 class，才能由樣式控制', () => {
    for (const id of ['markup-marked', 'markup-original', 'markup-reasons']) {
      const tag = tagOf(template, id)
      expect(tag, id).toBeDefined()
      expect(tag!.classes.length, id).toBeGreaterThan(0)
    }
    for (const id of ['markup-tab-marked', 'markup-tab-original']) {
      expect(tagOf(template, id), id).toBeDefined()
    }
  })

  describe('.is-hidden 只在 @media screen', () => {
    it('元件確實有 .is-hidden 規則，且是 display: none', () => {
      const rules = parseRules(readStyle()).filter((r) => mentions(r, 'is-hidden'))
      expect(rules.length).toBeGreaterThan(0)
      expect(rules.some(isNone)).toBe(true)
    })

    it('所有 .is-hidden 規則都在 @media screen 之內，最外層與 @media print 沒有', () => {
      expect(screenOnlyViolations(readStyle(), 'is-hidden')).toEqual([])
    })

    it('樣板中的 is-hidden 確實綁在原文、AI 修改與理由三個畫面上', () => {
      for (const id of ['markup-marked', 'markup-original', 'markup-reasons']) {
        const tag = tagOf(template, id)!
        expect(tag.raw, id).toMatch(/is-hidden/)
      }
    })

    it('反例：把 .is-hidden 規則移到 @media 外，檢查器會回報違規', () => {
      const broken = `${readStyle()}\n.is-hidden { display: none; }\n`
      expect(screenOnlyViolations(broken, 'is-hidden')).toEqual(['(最外層) .is-hidden'])
    })

    it('反例：把 .is-hidden 規則放進 @media print，檢查器會回報違規', () => {
      const broken = `${readStyle()}\n@media print { .markup-original.is-hidden { display: none; } }\n`
      expect(screenOnlyViolations(broken, 'is-hidden')).toEqual([
        '@media print .markup-original.is-hidden',
      ])
    })
  })

  describe('@media print', () => {
    it('切換鈕隱藏：兩個切換鈕或它們外層的容器有 class 在 print 內 display: none', () => {
      const style = readStyle()
      for (const id of ['markup-tab-marked', 'markup-tab-original']) {
        const tag = tagOf(template, id)!
        const candidates = [tag, ...tag.ancestors]
        // 找到至少一個（自己或祖先）被 print 隱藏，且它不是整個 AI 修改畫面
        const hiddenBy = candidates.filter(
          (t) => t.classes.length > 0 && printHiddenViolations(style, t.classes).length === 0,
        )
        expect(hiddenBy.length, `${id} 在列印時沒有被隱藏`).toBeGreaterThan(0)
        const shownIds = ['markup-marked', 'markup-reasons']
        for (const t of hiddenBy) {
          expect(shownIds.includes(t.testid ?? ''), `${id} 的隱藏落在 ${t.testid}`).toBe(false)
        }
      }
    })

    it('「原文」畫面（markup-original 對應的 class）在列印時 display: none', () => {
      const tag = tagOf(template, 'markup-original')!
      expect(printHiddenViolations(readStyle(), tag.classes)).toEqual([])
    })

    it('「AI 修改」畫面與「為什麼這樣改」（markup-marked、markup-reasons 對應的 class）在列印時顯示', () => {
      const style = readStyle()
      for (const id of ['markup-marked', 'markup-reasons']) {
        const tag = tagOf(template, id)!
        expect(printShownViolations(style, tag.classes), id).toEqual([])
      }
    })

    it('列印時顯示的規則不會同時套用到原文畫面', () => {
      const original = tagOf(template, 'markup-original')!
      const marked = tagOf(template, 'markup-marked')!
      const reasons = tagOf(template, 'markup-reasons')!
      // 原文畫面不能與其他兩個畫面共用同一個靠 class 控制的顯示規則
      const shared = original.classes.filter(
        (c) => marked.classes.includes(c) && reasons.classes.includes(c),
      )
      const printRules = parseRules(readStyle()).filter((r) => inMedia(r, 'print'))
      for (const c of shared) {
        expect(
          printRules.filter((r) => mentions(r, c) && isShown(r)).map((r) => r.selector),
          c,
        ).toEqual([])
      }
    })

    it('反例：原文畫面只在螢幕規則裡隱藏時，檢查器會回報', () => {
      const broken = `@media screen { .markup-original { display: none; } }\n@media print { .markup-marked { display: block; } }`
      expect(printHiddenViolations(broken, ['markup-original'])).toHaveLength(1)
    })

    it('反例：@media print 內原文畫面不是 display: none 時，檢查器會回報', () => {
      const broken = `@media print { .markup-original { display: block; } }`
      expect(printHiddenViolations(broken, ['markup-original'])).toHaveLength(1)
    })

    it('反例：@media print 內沒有任何顯示規則時，檢查器會回報未顯示', () => {
      const broken = `@media print { .markup-original { display: none; } }`
      expect(printShownViolations(broken, ['markup-marked'])).toHaveLength(1)
    })

    it('反例：@media print 內把 AI 修改畫面隱藏時，檢查器會回報', () => {
      const broken = `@media print { .markup-marked { display: none; } }`
      expect(printShownViolations(broken, ['markup-marked']).length).toBeGreaterThan(0)
    })

    it('正例：檢查器對正確的列印樣式不回報', () => {
      const good = `@media print { .tabs { display: none; } .view-original { display: none; } .view-marked { display: block; } }`
      expect(printHiddenViolations(good, ['view-original'])).toEqual([])
      expect(printHiddenViolations(good, ['tabs'])).toEqual([])
      expect(printShownViolations(good, ['view-marked'])).toEqual([])
    })
  })
})
