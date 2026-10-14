import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * 模擬全螢幕的 position: fixed; z-index: 9999 設在 .video-player-wrapper 本身。從版面的 <slot />
 * 到播放器之間的每一層只要建立堆疊層，或成為 fixed 後代的包含區塊，全螢幕就會被困在那一層裡。
 * 這支測試直接讀三個檔案的 <style>，檢查這些層的規則沒有寫入會造成上述後果的宣告：
 * - FORBIDDEN_PROPS：不論值為何都會建立堆疊層或包含區塊的屬性，包含個別的 transform 屬性
 *   （translate、rotate、scale）、offset-path、view-transition-name、mask-image、mask-border、
 *   content-visibility，以及 container（簡寫，會一併設定 container-type）。
 * - z-index、isolation：值不是 auto 才算。
 * - position：值為 sticky 或 fixed 本身就會建立堆疊層；static、relative、absolute 允許。
 * 元件測試（happy-dom）不會載入 SFC 的樣式、也沒有版面計算，所以只能靜態檢查原始碼。
 */

/** 被檢查的類別：從版面的 <slot /> 到播放器之間的每一層 */
const TARGET_CLASSES = [
  'app-shell',
  'shell-column',
  'layout-main',
  'player-page',
  'player-layout',
  'player-main', // [id].vue 掛在 PlayerToolArea 根元素上的類別（目前沒有樣式規則）
  'player-tool-area',
  'tool-stage',
]

/** 每個檔案至少要命中的類別：解析器壞掉時，檢查不能空轉 */
const FILES = [
  { path: 'app/layouts/default.vue', classes: ['app-shell', 'shell-column', 'layout-main'] },
  { path: 'app/pages/courses/[classId]/[id].vue', classes: ['player-page', 'player-layout'] },
  { path: 'app/components/player/PlayerToolArea.vue', classes: ['player-tool-area', 'tool-stage'] },
]

/** 這些屬性寫在播放器的祖先上，會建立堆疊層，或讓 fixed 的後代改以它為包含區塊 */
const FORBIDDEN_PROPS = new Set([
  'transform',
  'filter',
  'backdrop-filter',
  'perspective',
  'contain',
  'container',
  'container-type',
  'will-change',
  'overflow',
  'overflow-x',
  'overflow-y',
  'opacity',
  'mix-blend-mode',
  'clip-path',
  'mask',
  'translate',
  'rotate',
  'scale',
  'offset-path',
  'view-transition-name',
  'mask-image',
  'mask-border',
  'content-visibility',
])

/** 值為 auto 時不建立堆疊層，允許 */
const FORBIDDEN_UNLESS_AUTO = new Set(['z-index', 'isolation'])

/**
 * position 的這些值本身就會建立堆疊層（-webkit-sticky 是舊版 Safari 的 sticky 寫法）；
 * static、relative、absolute 允許
 */
const FORBIDDEN_POSITION_VALUES = new Set(['sticky', '-webkit-sticky', 'fixed'])

interface Declaration {
  prop: string
  value: string
}

interface Rule {
  /** 展開 & 與逗號之後的完整選擇器 */
  selectors: string[]
  /** 規則自己的宣告（包含寫在它裡面的 @media 等容器內的宣告） */
  declarations: Declaration[]
}

interface Violation {
  file: string
  selector: string
  prop: string
  value: string
}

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

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()

/** 以最外層的逗號切開；括號內的逗號（例如 :is(.a, .b)）不切 */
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

/** 巢狀選擇器展開：有 & 就以父層取代，沒有就是「父層 空白 子層」；父層與子層的逗號各自展開 */
function expandSelectors(parents: string[], prelude: string): string[] {
  const children = splitList(prelude)
  if (parents.length === 0) return children
  return parents.flatMap((parent) =>
    children.map((child) =>
      tidy(child.includes('&') ? child.split('&').join(parent) : `${parent} ${child}`),
    ),
  )
}

/** 把 SCSS 解析成規則清單；@media、@supports 等 at-rule 只是容器，不算選擇器 */
function parseRules(scss: string): Rule[] {
  const src = stripComments(scss)
  const rules: Rule[] = []
  let pos = 0

  /** 讀到下一個 ; { }（字串、括號、#{ } 裡的不算），回傳前面的文字與結尾字元 */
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
      if (ch === '#' && src[pos + 1] === '{') {
        let braces = 0
        let j = pos + 1
        for (; j < src.length; j++) {
          if (src[j] === '{') braces++
          else if (src[j] === '}' && --braces === 0) break
        }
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

  /** owner 是這一層宣告的歸屬；at-rule 容器沿用外層的 owner 與選擇器 */
  const parseBlock = (parents: string[], owner: Rule | undefined, depth: number): void => {
    for (;;) {
      const { text, end } = readStatement()
      if (end === '{') {
        if (text.startsWith('@')) {
          parseBlock(parents, owner, depth + 1)
        } else {
          const rule: Rule = { selectors: expandSelectors(parents, text), declarations: [] }
          rules.push(rule)
          parseBlock(rule.selectors, rule, depth + 1)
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

  parseBlock([], undefined, 0)
  return rules
}

/** 以括號外的空白與 > + ~ 切段，取最後一段（複合選擇器） */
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

/** 複合選擇器最外層的類別名稱；:deep(...)、:not(...) 等括號內與屬性選擇器內的不算 */
function classesOf(compound: string): string[] {
  let depth = 0
  let flat = ''
  for (const ch of compound) {
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    else if (depth === 0) flat += ch
  }
  return [...flat.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]!)
}

/** 去掉廠商前綴：-webkit-backdrop-filter 與 backdrop-filter 是同一個屬性 */
const unprefixed = (prop: string) => prop.replace(/^-(?:webkit|moz|ms|o)-/, '')

/** 值去掉 !important 並轉小寫 */
const plainValue = (value: string) =>
  value
    .replace(/\s*!important\s*$/i, '')
    .trim()
    .toLowerCase()

const isForbidden = ({ prop, value }: Declaration): boolean => {
  const name = unprefixed(prop)
  if (FORBIDDEN_PROPS.has(name)) return true
  if (name === 'position') return FORBIDDEN_POSITION_VALUES.has(plainValue(value))
  return FORBIDDEN_UNLESS_AUTO.has(name) && plainValue(value) !== 'auto'
}

/** 分析一段 SCSS：每個目標類別命中幾條規則，以及違規的宣告 */
function analyze(file: string, scss: string) {
  const hits = new Map<string, number>()
  const violations: Violation[] = []
  for (const rule of parseRules(scss)) {
    for (const selector of rule.selectors) {
      const names = new Set(
        classesOf(lastCompound(selector)).filter((name) => TARGET_CLASSES.includes(name)),
      )
      if (names.size === 0) continue
      for (const name of names) hits.set(name, (hits.get(name) ?? 0) + 1)
      for (const declaration of rule.declarations) {
        if (isForbidden(declaration)) {
          violations.push({ file, selector, prop: declaration.prop, value: declaration.value })
        }
      }
    }
  }
  return { hits, violations }
}

/** 取出所有 <style …> 與 </style> 之間的內容（default.vue 有兩段） */
function styleOf(path: string): string {
  const source = readFileSync(resolve(process.cwd(), path), 'utf-8')
  return [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!).join('\n')
}

/** 違規清單轉成一行一筆的字串，方便在測試中比對 */
const violationsOf = (scss: string) =>
  analyze('inline.scss', scss).violations.map((v) => `${v.selector} { ${v.prop}: ${v.value} }`)

/** 檢查器必須抓到的違規：[說明, SCSS, 預期的違規清單] */
const CAUGHT: Array<[name: string, scss: string, expected: string[]]> = [
  [
    '直接宣告 z-index（position: relative 本身允許）',
    '.tool-stage { position: relative; z-index: 1; }',
    ['.tool-stage { z-index: 1 }'],
  ],
  [
    '寫在 @media 裡的宣告歸給外層規則',
    '.player-layout { @media (max-width: 10px) { overflow: hidden; } }',
    ['.player-layout { overflow: hidden }'],
  ],
  [
    '頂層 @media 裡的規則',
    '@media (max-width: 10px) { .player-page { will-change: transform; } }',
    ['.player-page { will-change: transform }'],
  ],
  [
    '& 以父層展開',
    '.layout-main { &.fluid-width { transform: none; } }',
    ['.layout-main.fluid-width { transform: none }'],
  ],
  [
    '父層有逗號時逐一展開，只有最後一段含目標類別的才算',
    '.box, .layout-main { &.on { filter: blur(1px); } }',
    ['.layout-main.on { filter: blur(1px) }'],
  ],
  [
    '@media 裡的巢狀規則仍以外層展開',
    '.shell-column { @media (max-width: 10px) { &.x { contain: layout; } } }',
    ['.shell-column.x { contain: layout }'],
  ],
  [
    '沒有 & 的巢狀選擇器是「父層 空白 子層」',
    '.box { .layout-main { opacity: 0.5; } }',
    ['.box .layout-main { opacity: 0.5 }'],
  ],
  [
    '最後一段含目標類別的複合選擇器',
    '.box > .player-page.is-theater { clip-path: none; }',
    ['.box > .player-page.is-theater { clip-path: none }'],
  ],
  [
    '廠商前綴與原屬性相同',
    '.app-shell { -webkit-backdrop-filter: blur(4px); }',
    ['.app-shell { -webkit-backdrop-filter: blur(4px) }'],
  ],
  [
    'isolation 與 z-index 的值不是 auto',
    '.player-tool-area { isolation: isolate; z-index: 0; }',
    ['.player-tool-area { isolation: isolate }', '.player-tool-area { z-index: 0 }'],
  ],
  [
    'url(...) 裡的 // 不是註解，後面的宣告照樣檢查',
    '.layout-main { background: url(http://example.com/a.png); overflow: hidden; }',
    ['.layout-main { overflow: hidden }'],
  ],
  ['最後一條宣告沒有分號', '.app-shell { width: 1px; mask: none }', ['.app-shell { mask: none }']],
  [
    'player-main（PlayerToolArea 根元素上的類別）也是被檢查的層',
    '.player-main { transform: none; }',
    ['.player-main { transform: none }'],
  ],
  [
    '個別的 transform 屬性 translate、rotate、scale 與 transform 一樣會建立堆疊層',
    '.tool-stage { translate: 0 10px; rotate: 5deg; scale: 1.1; }',
    [
      '.tool-stage { translate: 0 10px }',
      '.tool-stage { rotate: 5deg }',
      '.tool-stage { scale: 1.1 }',
    ],
  ],
  [
    'offset-path、view-transition-name、content-visibility',
    '.player-page { offset-path: ray(45deg); view-transition-name: player; content-visibility: auto; }',
    [
      '.player-page { offset-path: ray(45deg) }',
      '.player-page { view-transition-name: player }',
      '.player-page { content-visibility: auto }',
    ],
  ],
  [
    'mask-image 與 mask-border（含廠商前綴）',
    '.app-shell { -webkit-mask-image: linear-gradient(#000, transparent); mask-border: url(mask.png) 30; }',
    [
      '.app-shell { -webkit-mask-image: linear-gradient(#000, transparent) }',
      '.app-shell { mask-border: url(mask.png) 30 }',
    ],
  ],
  [
    'container 簡寫會一併設定 container-type，後果與 container-type 相同',
    '.tool-stage { container: main / inline-size; }',
    ['.tool-stage { container: main / inline-size }'],
  ],
  [
    'position: sticky 本身就會建立堆疊層',
    '.tool-stage { position: sticky; top: 0; }',
    ['.tool-stage { position: sticky }'],
  ],
  [
    'position: fixed 去掉 !important、轉小寫後比較',
    '.player-layout { position: FIXED !important; }',
    ['.player-layout { position: FIXED !important }'],
  ],
  [
    'position: -webkit-sticky（舊版 Safari 的 sticky 寫法）',
    '.layout-main { position: -webkit-sticky; }',
    ['.layout-main { position: -webkit-sticky }'],
  ],
]

/** 檢查器不能誤報的寫法：[說明, SCSS] */
const ALLOWED: Array<[name: string, scss: string]> = [
  [
    'z-index: auto 與 isolation: auto（含 !important）',
    '.app-shell { z-index: auto; isolation: auto !important; }',
  ],
  ['最後一段是子元素', '.layout-main { .inner { opacity: 0.5; } }'],
  [':deep() 裡的類別不算', '.app-shell :deep(.layout-main) { overflow: hidden; }'],
  ['類別名稱要完整比對', '.player-page-x, .my-tool-stage { overflow: hidden; }'],
  [
    '不在清單內的屬性',
    '.layout-main { position: relative; display: flex; overflow-wrap: anywhere; }',
  ],
  ['@keyframes 裡的 to { … }', '@keyframes spin { to { transform: rotate(360deg); } }'],
  [
    '註解裡的宣告與大括號',
    '/* .app-shell { z-index: 5; } */\n.app-shell {\n  // transform: none;\n  width: 1px; /* overflow: hidden; } */\n}',
  ],
  ['position: relative 允許', '.tool-stage { position: relative; }'],
  ['position: absolute 允許', '.tool-stage { position: absolute; inset: 0; }'],
  ['position: static 允許（含 !important）', '.app-shell { position: static !important; }'],
  [
    '屬性名稱只是長得像：值裡的 translate、transition 與 mask-position、mask-size',
    '.tool-stage { transition: translate 0.2s; mask-position: center; mask-size: cover; }',
  ],
  ['player-main 的一般宣告', '.player-main { width: 100%; margin-inline: auto; }'],
]

/** 契約列出的宣告：寫在被檢查的類別上都要抓到 */
const FORBIDDEN_DECLARATIONS = [
  'z-index: 1',
  'transform: none',
  'filter: blur(1px)',
  'backdrop-filter: blur(1px)',
  'perspective: 100px',
  'contain: layout',
  'container-type: inline-size',
  'container: main / inline-size',
  'will-change: transform',
  'overflow: hidden',
  'overflow-x: hidden',
  'overflow-y: auto',
  'isolation: isolate',
  'opacity: 0.9',
  'mix-blend-mode: multiply',
  'clip-path: circle(50%)',
  'mask: none',
  'translate: 0 10px',
  'rotate: 5deg',
  'scale: 1.1',
  'offset-path: ray(45deg)',
  'view-transition-name: player',
  'mask-image: linear-gradient(#000, transparent)',
  'mask-border: url(mask.png) 30',
  'content-visibility: auto',
  'position: sticky',
  'position: fixed',
]

describe('播放頁堆疊層（靜態檢查 <style> 原始碼）', () => {
  describe('檢查器本身（內嵌的 SCSS）', () => {
    it.each(CAUGHT)('抓得到違規：%s', (_name, scss, expected) => {
      expect(violationsOf(scss)).toEqual(expected)
    })

    it.each(ALLOWED)('不誤報：%s', (_name, scss) => {
      expect(violationsOf(scss)).toEqual([])
    })

    it.each(FORBIDDEN_DECLARATIONS)('契約列出的宣告「%s」寫在 .tool-stage 上會被抓到', (declaration) => {
      expect(violationsOf(`.tool-stage { ${declaration}; }`)).toEqual([
        `.tool-stage { ${declaration} }`,
      ])
    })

    it.each(['.a { color: red;', '.a { color: red; } }'])('大括號不成對時丟出錯誤：%j', (scss) => {
      expect(() => parseRules(scss)).toThrow()
    })
  })

  describe.each(FILES)('$path', ({ path, classes }) => {
    const { hits, violations } = analyze(path, styleOf(path))

    it.each(classes)('.%s 至少命中一條規則（檢查沒有空轉）', (name) => {
      expect(hits.get(name) ?? 0).toBeGreaterThan(0)
    })

    it('播放器的祖先層沒有建立堆疊層或包含區塊的宣告', () => {
      expect(violations).toEqual([])
    })
  })

  it('default.vue：看課頁的頂部列（.app-shell.is-player-route :deep(.app-topbar)）宣告 position: static 與 z-index: auto', () => {
    // 頂部列是 .shell-column 的 flex 項目，position: static 時 z-index: 100 仍會建立堆疊層
    const rules = parseRules(styleOf('app/layouts/default.vue')).filter((rule) =>
      rule.selectors.includes('.app-shell.is-player-route :deep(.app-topbar)'),
    )
    expect(rules.length, '找不到頂部列的規則').toBeGreaterThan(0)
    const declared = rules
      .flatMap((rule) => rule.declarations)
      .map(({ prop, value }) => `${prop}: ${plainValue(value)}`)

    expect(declared).toContain('position: static')
    expect(declared).toContain('z-index: auto')
  })

  it('[id].vue：固定 16:9 的規則（.video-js.vjs-fluid）宣告 height: auto !important、padding-top: 0 !important、aspect-ratio: 16 / 9', () => {
    // Video.js 的 fluid 模式依影片原始比例設定 padding-top，
    // 非 16:9 影片會超出影片格、蓋住工具按鈕。
    // 開頭的 :not(.fake-fullscreen-mode) 讓模擬全螢幕（類別在外層 .player-page）不套用；
    // :not(.vjs-fullscreen) 排除原生全螢幕。選擇器的結構依賴見 playerLayout.test.ts
    const selector =
      '.player-page:not(.fake-fullscreen-mode) > .player-page .video-player-wrapper :deep(.video-js.vjs-fluid:not(.vjs-fullscreen))'
    const rules = parseRules(styleOf('app/pages/courses/[classId]/[id].vue')).filter((rule) =>
      rule.selectors.includes(selector),
    )
    expect(rules.length, '找不到固定 16:9 的規則').toBeGreaterThan(0)
    const declared = rules.flatMap((rule) => rule.declarations)
    // 比較時忽略空白與大小寫；height、padding-top 的原始值都要帶 !important
    // （fluid 的樣式比一般宣告強）
    const valuesOf = (prop: string) =>
      declared.filter((d) => d.prop === prop).map((d) => d.value.replace(/\s+/g, '').toLowerCase())

    expect(valuesOf('height')).toContain('auto!important')
    expect(valuesOf('padding-top')).toContain('0!important')
    expect(valuesOf('aspect-ratio')).toContain('16/9')
  })
})
