import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { COMPACT_SHELL_QUERY } from '~/constants/breakpoints'

/*
 * 精簡外殼（抽屜取代側邊欄）的條件除了 768px 以下，還包含觸控裝置橫放（矮於 500px）。
 * CSS 的 @media 無法引用常數，所以讀原始碼，確認各處照抄同一個字串。
 */

const QUERY = '(max-width: 768px), (hover: none) and (pointer: coarse) and (max-height: 500px)'
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf-8')

interface Decl {
  prop: string
  value: string
  /** 由外到內的所有區塊標頭（選擇器或 at-rule），已正規化空白 */
  stack: string[]
}

/** 取出 <style> 內容並解析成「宣告 + 所在區塊鏈」，支援 SCSS 巢狀 */
function parseStyle(source: string): Decl[] {
  const style = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')
  const css = style.replace(/\/\*[\s\S]*?\*\//g, '')
  const decls: Decl[] = []
  const stack: string[] = []
  let buf = ''
  const flush = () => {
    const text = tidy(buf)
    buf = ''
    const idx = text.indexOf(':')
    if (idx > 0 && !text.startsWith('@')) {
      decls.push({
        prop: text.slice(0, idx).trim(),
        value: text.slice(idx + 1).trim(),
        stack: [...stack],
      })
    }
  }
  for (const ch of css) {
    if (ch === '{') {
      stack.push(tidy(buf))
      buf = ''
    } else if (ch === '}') {
      flush()
      stack.pop()
    } else if (ch === ';') {
      flush()
    } else {
      buf += ch
    }
  }
  return decls
}

const mediaOf = (d: Decl) => d.stack.filter((s) => s.startsWith('@media')).map((s) => tidy(s.slice(6)))
const selectorsOf = (d: Decl) => d.stack.filter((s) => !s.startsWith('@'))
const inRule = (d: Decl, cls: string) => selectorsOf(d).some((s) => s.includes(cls))

describe('精簡外殼條件', () => {
  it('COMPACT_SHELL_QUERY 為約定的字串', () => {
    expect(COMPACT_SHELL_QUERY).toBe(QUERY)
  })

  it('default.vue 以 matchMedia(COMPACT_SHELL_QUERY) 判斷', () => {
    const source = tidy(read('app/layouts/default.vue'))
    expect(source).toContain('matchMedia(COMPACT_SHELL_QUERY)')
    expect(source).not.toContain("matchMedia('(max-width: 768px)')")
  })

  it('default.vue 隱藏 .shell-rail 的 @media 使用同一個條件', () => {
    const decls = parseStyle(read('app/layouts/default.vue'))
    const hide = decls.filter(
      (d) =>
        d.prop === 'display' &&
        d.value === 'none' &&
        inRule(d, '.shell-rail') &&
        mediaOf(d).length > 0 &&
        !mediaOf(d).includes('print'),
    )
    expect(hide.length).toBeGreaterThan(0)
    for (const d of hide) expect(mediaOf(d)).toEqual([QUERY])
  })

  it('AppTopbar：.topbar-menu.is-mobile-only 預設隱藏，在精簡外殼條件下顯示', () => {
    const decls = parseStyle(read('app/components/shell/AppTopbar.vue')).filter(
      (d) => d.prop === 'display' && inRule(d, '.topbar-menu.is-mobile-only'),
    )
    const outside = decls.filter((d) => mediaOf(d).length === 0)
    expect(outside.map((d) => d.value)).toEqual(['none'])

    const inside = decls.filter((d) => mediaOf(d).length > 0)
    expect(inside.length).toBeGreaterThan(0)
    for (const d of inside) {
      expect(mediaOf(d)).toEqual([QUERY])
      expect(d.value).not.toBe('none')
    }
  })

  it('AppTopbar 不再有 min-width: 769px 的規則', () => {
    expect(tidy(read('app/components/shell/AppTopbar.vue'))).not.toMatch(/min-width:\s*769px/)
  })
})
