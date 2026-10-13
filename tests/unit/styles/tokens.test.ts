import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const source = readFileSync(resolve(process.cwd(), 'app/assets/styles/tokens.scss'), 'utf-8')

/** 取出所有 --name: value; 宣告 */
function declarations(): Map<string, string> {
  const map = new Map<string, string>()
  for (const m of source.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    map.set(m[1]!, m[2]!.trim())
  }
  return map
}

describe('設計 Token（tokens.scss）', () => {
  const decls = declarations()
  const rgbNames = [...decls.keys()].filter((k) => /^--c-.+-rgb$/.test(k))
  const baseNames = rgbNames.map((n) => n.replace(/^--c-|-rgb$/g, ''))

  it('共有 8 個 -rgb 變數', () => {
    expect(baseNames.sort()).toEqual(
      ['primary', 'accent', 'highlight', 'success', 'warning', 'danger', 'info', 'ai'].sort(),
    )
  })

  it.each(['primary', 'accent', 'highlight', 'success', 'warning', 'danger', 'info', 'ai'])(
    '--c-%s-rgb 的三個分量等於同名六位色碼',
    (name) => {
      const hex = decls.get(`--c-${name}`)
      const rgb = decls.get(`--c-${name}-rgb`)
      expect(hex).toMatch(/^#[0-9a-fA-F]{6}$/)
      const h = hex!.slice(1)
      const expected = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
      expect(rgb!.split(',').map((s) => Number(s.trim()))).toEqual(expected)
    },
  )

  it('--c-text-inverse 為 #ffffff', () => {
    expect(decls.get('--c-text-inverse')?.toLowerCase()).toBe('#ffffff')
  })
})
