import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * 桌面（>= 1024px）且不是劇院模式時，影片框填滿影片欄寬度、往下延伸到按鈕列貼齊視窗底部，
 * 播放器在框內加黑邊。這個行為完全由兩個 SFC 的 <style> 決定：
 * - PlayerToolArea.vue：.tool-stage 在桌面為 1 / 1 加 max-height 公式；手機與劇院模式仍是 16 / 9。
 * - [id].vue：桌面讓 .video-wrapper 與 .video-js.vjs-fluid 填滿影片框；原本固定 16:9 的規則保留。
 * 元件測試（happy-dom）不會載入 SFC 的樣式、也沒有版面計算，所以只能靜態檢查原始碼。
 * 每個檢查都附一個反例：對真實原始碼做最小修改後，檢查器必須回報失敗，避免檢查空轉。
 * 解析方式與 playerStacking.test.ts 相同（去註解、展開巢狀選擇器），另外記錄規則所在的 @media。
 */

const TOOL_AREA = 'app/components/player/PlayerToolArea.vue'
const PLAYER_PAGE = 'app/pages/courses/[classId]/[id].vue'

const DESKTOP_MEDIA = '@media (min-width: 1024px)'

interface Declaration {
  prop: string
  value: string
}

interface Rule {
  /** 展開 & 與逗號之後的完整選擇器 */
  selectors: string[]
  /** 所在的 @media 等 at-rule（沒有則為空字串；多層以 | 連接） */
  media: string
  declarations: Declaration[]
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
          const inner = media ? `${media} | ${tidy(text)}` : tidy(text)
          // 規則內的巢狀 @media：裡面的宣告屬於「同一組選擇器在該 @media 下」的另一條規則
          const scoped: Rule | undefined = owner
            ? { selectors: owner.selectors, media: inner, declarations: [] }
            : undefined
          if (scoped) rules.push(scoped)
          parseBlock(parents, scoped, inner, depth + 1)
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

/** 取出所有 <style …> 與 </style> 之間的內容 */
const styleOfSource = (source: string): string =>
  [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!).join('\n')

const sourceOf = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf-8')

/** 比較用：去掉空白與 !important 以外的差異，轉小寫 */
const norm = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * 在 media 內、選擇器完全等於 selector 的規則裡，找出 prop 的所有值。
 * selector 為 null 時改用 match 函式比對選擇器。
 */
function valuesOf(
  rules: Rule[],
  media: string,
  matchSelector: (selector: string) => boolean,
  prop: string,
): string[] {
  return rules
    .filter((rule) => rule.media === media && rule.selectors.some(matchSelector))
    .flatMap((rule) => rule.declarations)
    .filter((d) => d.prop === prop)
    .map((d) => norm(d.value))
}

const exactly = (expected: string) => (selector: string) => selector === expected

/** 檢查項目：test 對解析結果判斷；mutate 是讓這個檢查失敗的最小修改（對真實原始碼） */
interface Check {
  name: string
  path: string
  test: (rules: Rule[]) => boolean
  /** 一定要在原始碼中比對得到，否則反例沒有意義 */
  mutate: [
    pattern: RegExp,
    replacement: string | ((match: string, p1: string, p2: string) => string),
  ]
}

// ---------- PlayerToolArea.vue ----------

const ROOT_WIDTH = 'min(100%, calc((100vh - var(--header-h) - 2.5rem - 0.5rem - 1rem) * 16 / 9))'
const HIDDEN_WIDTH = 'min(100%, calc((100vh - var(--header-h)) * 16 / 9))'
const DESKTOP_AREA = '.player-tool-area:not(.is-tools-hidden)'
const MAX_HEIGHT = 'calc(100vh - var(--header-h) - 2.5rem - 0.5rem - 1rem)'

/** 從桌面媒體查詢開始往後比對（本檔只有一個 min-width: 1024px 的媒體查詢） */
const DESKTOP_FROM = '@media \\(min-width: 1024px\\)[\\s\\S]*?'

const TOOL_AREA_CHECKS: Check[] = [
  {
    name: '桌面規則放在 @media (min-width: 1024px) 裡',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(DESKTOP_AREA), 'width').length > 0 &&
      valuesOf(rules, DESKTOP_MEDIA, exactly(`${DESKTOP_AREA} .tool-stage`), 'aspect-ratio')
        .length > 0,
    mutate: [/@media \(min-width: 1024px\)/, '@media (min-width: 1025px)'],
  },
  {
    name: '.player-tool-area:not(.is-tools-hidden) 的 width 為 100%',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(DESKTOP_AREA), 'width').includes('100%'),
    mutate: [/(\.player-tool-area:not\(\.is-tools-hidden\)\s*\{\s*width:\s*)100%/, (_m, p1) => p1 + '90%'],
  },
  {
    name: '桌面的 .tool-stage 為 aspect-ratio: 1 / 1',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(`${DESKTOP_AREA} .tool-stage`), 'aspect-ratio')
        .map((v) => v.replace(/\s+/g, ''))
        .includes('1/1'),
    mutate: [new RegExp(`(${DESKTOP_FROM}aspect-ratio:\\s*)1 / 1`), (_m, p1) => p1 + '16 / 9'],
  },
  {
    name: '桌面的 .tool-stage 的 max-height 公式為 100vh − 頂部列 − 2.5rem − 0.5rem − 1rem',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(`${DESKTOP_AREA} .tool-stage`), 'max-height').includes(
        MAX_HEIGHT,
      ),
    mutate: [/(max-height:[^;]*?)1rem\)/, (_m, p1) => p1 + '3rem)'],
  },
  {
    name: '桌面 max-height 公式的頂部列高度用 var(--header-h)',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(`${DESKTOP_AREA} .tool-stage`), 'max-height').some(
        (v) => v.includes('var(--header-h)'),
      ),
    mutate: [/(max-height:[^;]*?)var\(--header-h\)/, (_m, p1) => p1 + '4rem'],
  },
  {
    name: '桌面的 .tool-stage 為 justify-self: stretch',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(`${DESKTOP_AREA} .tool-stage`), 'justify-self').includes(
        'stretch',
      ),
    mutate: [new RegExp(`(${DESKTOP_FROM}justify-self:\\s*)stretch`), '$1start'],
  },
  {
    name: '媒體查詢外的 .tool-stage 仍是 aspect-ratio: 16 / 9（手機與劇院模式）',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, '', exactly('.tool-stage'), 'aspect-ratio')
        .map((v) => v.replace(/\s+/g, ''))
        .includes('16/9'),
    mutate: [/(\.tool-stage\s*\{[^}]*aspect-ratio:\s*)16 \/ 9/, (_m, p1) => p1 + '1 / 1'],
  },
  {
    name: '根元素 .player-tool-area 的寬度公式不變',
    path: TOOL_AREA,
    test: (rules) => valuesOf(rules, '', exactly('.player-tool-area'), 'width').includes(ROOT_WIDTH),
    mutate: [/(2\.5rem - 0\.5rem - 1rem\) \* )16 \/ 9/, (_m, p1) => p1 + '4 / 3'],
  },
  {
    name: '根元素 .player-tool-area 的寬度公式扣掉的按鈕列高度為 2.5rem',
    path: TOOL_AREA,
    test: (rules) => valuesOf(rules, '', exactly('.player-tool-area'), 'width').includes(ROOT_WIDTH),
    mutate: [/(var\(--header-h\) - )2\.5rem( - 0\.5rem - 1rem\) \* 16 \/ 9)/, (_m, a, b) => a + '3.25rem' + b],
  },
  {
    name: '.tool-buttons（按鈕列）的 height 為 2.5rem',
    path: TOOL_AREA,
    test: (rules) => valuesOf(rules, '', exactly('.tool-buttons'), 'height').includes('2.5rem'),
    // 行首的 .tool-buttons 才是基本規則；媒體查詢內的規則有縮排，不會被比對到
    mutate: [/(\n\.tool-buttons\s*\{[^}]*?height:\s*)2\.5rem/, (_m, p1) => p1 + '3.25rem'],
  },
  {
    name: '手機（< 1024px）的 .tool-buttons（按鈕列）height 為 3.25rem',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, '@media (max-width: 1023px)', exactly('.tool-buttons'), 'height').includes(
        '3.25rem',
      ),
    mutate: [
      /(@media \(max-width: 1023px\)[\s\S]*?\.tool-buttons\s*\{[^}]*?height:\s*)3\.25rem/,
      (_m, p1) => p1 + '2.5rem',
    ],
  },
  {
    name: '基本的 .tool-btn 字級為 0.9375rem（15px）',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, '', exactly('.tool-btn'), 'font-size').includes('0.9375rem'),
    mutate: [/(\n\.tool-btn\s*\{[^}]*?font-size:\s*)0\.9375rem/, (_m, p1) => p1 + '1rem'],
  },
  {
    name: '手機（< 1024px）的 .tool-btn 字級仍是 0.9375rem',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, '@media (max-width: 1023px)', exactly('.tool-btn'), 'font-size').includes(
        '0.9375rem',
      ),
    mutate: [
      /(@media \(max-width: 1023px\)[\s\S]*?\.tool-btn\s*\{[^}]*?font-size:\s*)0\.9375rem/,
      (_m, p1) => p1 + '0.875rem',
    ],
  },
  {
    name: '根元素 .player-tool-area 的 row-gap 為 0.5rem（影片與按鈕列的間距）',
    path: TOOL_AREA,
    test: (rules) => valuesOf(rules, '', exactly('.player-tool-area'), 'row-gap').includes('0.5rem'),
    mutate: [/(\.player-tool-area\s*\{[^}]*row-gap:\s*)0\.5rem/, (_m, p1) => p1 + '0.75rem'],
  },
  {
    name: '.player-tool-area.is-tools-hidden 的寬度公式不變（劇院模式）',
    path: TOOL_AREA,
    test: (rules) =>
      valuesOf(rules, '', exactly('.player-tool-area.is-tools-hidden'), 'width').includes(
        HIDDEN_WIDTH,
      ),
    mutate: [/(\(100vh - var\(--header-h\)\) \* )16 \/ 9/, (_m, p1) => p1 + '4 / 3'],
  },
]

// ---------- [id].vue ----------

const PAGE_PREFIX = '.player-page:not(.fake-fullscreen-mode) > .player-page'
const FLUID_TAIL = '.video-player-wrapper :deep(.video-js.vjs-fluid:not(.vjs-fullscreen))'
const WRAPPER_TAIL = '.video-player-wrapper :deep(.video-wrapper)'
const ORIGINAL_16_9 = `${PAGE_PREFIX} ${FLUID_TAIL}`
const DESKTOP_FLUID = `${PAGE_PREFIX}:not(.is-theater) ${FLUID_TAIL}`
const DESKTOP_WRAPPER = `${PAGE_PREFIX}:not(.is-theater) ${WRAPPER_TAIL}`

const PLAYER_PAGE_CHECKS: Check[] = [
  {
    name: '桌面規則放在 @media (min-width: 1024px) 裡',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(DESKTOP_FLUID), 'aspect-ratio').length > 0 &&
      valuesOf(rules, DESKTOP_MEDIA, exactly(DESKTOP_WRAPPER), 'height').length > 0,
    mutate: [/@media \(min-width: 1024px\)/, '@media (min-width: 1025px)'],
  },
  {
    name: '桌面規則的選擇器排除模擬全螢幕（:not(.fake-fullscreen-mode)）',
    path: PLAYER_PAGE,
    test: (rules) =>
      rules.some(
        (rule) =>
          rule.media === DESKTOP_MEDIA &&
          rule.selectors.some(
            (s) => s.includes(':deep(.video-js.vjs-fluid') && s.includes(':not(.fake-fullscreen-mode)'),
          ),
      ),
    mutate: [new RegExp(`(${DESKTOP_FROM}\\.player-page):not\\(\\.fake-fullscreen-mode\\)`), '$1'],
  },
  {
    name: '桌面規則的選擇器排除劇院模式（:not(.is-theater)）',
    path: PLAYER_PAGE,
    test: (rules) =>
      rules.some(
        (rule) =>
          rule.media === DESKTOP_MEDIA &&
          rule.selectors.some(
            (s) => s.includes(':deep(.video-js.vjs-fluid') && s.includes(':not(.is-theater)'),
          ),
      ),
    mutate: [new RegExp(`(${DESKTOP_FROM}\\.player-page):not\\(\\.is-theater\\)`), '$1'],
  },
  {
    name: '桌面規則的選擇器排除原生全螢幕（:not(.vjs-fullscreen)）',
    path: PLAYER_PAGE,
    test: (rules) =>
      rules.some(
        (rule) =>
          rule.media === DESKTOP_MEDIA &&
          rule.selectors.some(
            (s) => s.includes(':deep(.video-js.vjs-fluid') && s.includes(':not(.vjs-fullscreen)'),
          ),
      ),
    mutate: [
      new RegExp(`(${DESKTOP_FROM}:deep\\(\\.video-js\\.vjs-fluid):not\\(\\.vjs-fullscreen\\)`),
      '$1',
    ],
  },
  {
    name: '桌面的 .video-js.vjs-fluid 為 height: 100% !important',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(DESKTOP_FLUID), 'height')
        .map((v) => v.replace(/\s+/g, ''))
        .includes('100%!important'),
    mutate: [new RegExp(`(${DESKTOP_FROM}height:\\s*100%)\\s*!important`), '$1'],
  },
  {
    name: '桌面的 .video-js.vjs-fluid 為 aspect-ratio: auto',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(DESKTOP_FLUID), 'aspect-ratio').includes('auto'),
    mutate: [new RegExp(`(${DESKTOP_FROM}aspect-ratio:\\s*)auto`), (_m, p1) => p1 + '16 / 9'],
  },
  {
    name: '桌面的 .video-wrapper 為 height: 100%',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(DESKTOP_WRAPPER), 'height').includes('100%'),
    mutate: [new RegExp(`(${DESKTOP_FROM}:deep\\(\\.video-wrapper\\)\\s*\\{\\s*height:\\s*)100%`), (_m, p1) => p1 + '50%'],
  },
  {
    name: '內層 .player-page 的 padding 為 0.5rem（四邊留白）',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly('.player-page > .player-page'), 'padding').includes('0.5rem'),
    mutate: [
      /(\.player-page > \.player-page\s*\{\s*padding:\s*)0\.5rem/,
      (_m, p1) => p1 + '1rem',
    ],
  },
  {
    name: '劇院模式的內層 .player-page 仍是 padding: 0',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly('.player-page > .player-page.is-theater'), 'padding').includes('0'),
    mutate: [/(&\.is-theater\s*\{\s*padding:\s*)0/, (_m, p1) => p1 + '0.5rem'],
  },
  {
    name: '.player-layout 展開時為 minmax(0, 1fr) 300px',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly('.player-layout'), 'grid-template-columns').includes(
        'minmax(0, 1fr) 300px',
      ),
    mutate: [/(grid-template-columns:\s*minmax\(0, 1fr\) )300px/, (_m, p1) => p1 + '380px'],
  },
  {
    name: '.player-layout 的 gap 為 0.75rem（影片欄與右側面板的間距）',
    path: PLAYER_PAGE,
    test: (rules) => valuesOf(rules, '', exactly('.player-layout'), 'gap').includes('0.75rem'),
    mutate: [/(\.player-layout\s*\{[^}]*?gap:\s*)0\.75rem/, (_m, p1) => p1 + '1.25rem'],
  },
  {
    name: '.player-layout.side-collapsed 仍是 minmax(0, 1fr) 48px',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly('.player-layout.side-collapsed'), 'grid-template-columns').includes(
        'minmax(0, 1fr) 48px',
      ),
    mutate: [
      /(&\.side-collapsed\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\) )48px/,
      (_m, p1) => p1 + '60px',
    ],
  },
  {
    name: '劇院模式的 .player-layout 仍是單欄、gap 為 0',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly('.player-layout.theater-mode'), 'gap').includes('0') &&
      valuesOf(rules, '', exactly('.player-layout.theater-mode'), 'grid-template-columns').includes(
        'minmax(0, 1fr)',
      ),
    mutate: [/(&\.theater-mode\s*\{[^}]*?gap:\s*)0/, (_m, p1) => p1 + '0.75rem'],
  },
  {
    name: '原本的 16:9 規則仍是 height: auto !important',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly(ORIGINAL_16_9), 'height')
        .map((v) => v.replace(/\s+/g, ''))
        .includes('auto!important'),
    mutate: [/(vjs-fluid:not\(\.vjs-fullscreen\)\)\s*\{[^}]*height:\s*)auto/, (_m, p1) => p1 + '100%'],
  },
  {
    name: '原本的 16:9 規則仍是 padding-top: 0 !important',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly(ORIGINAL_16_9), 'padding-top')
        .map((v) => v.replace(/\s+/g, ''))
        .includes('0!important'),
    mutate: [/(vjs-fluid:not\(\.vjs-fullscreen\)\)\s*\{[^}]*padding-top:\s*)0/, (_m, p1) => p1 + '56.25%'],
  },
  {
    name: '原本的 16:9 規則仍是 aspect-ratio: 16 / 9',
    path: PLAYER_PAGE,
    test: (rules) =>
      valuesOf(rules, '', exactly(ORIGINAL_16_9), 'aspect-ratio')
        .map((v) => v.replace(/\s+/g, ''))
        .includes('16/9'),
    mutate: [/(vjs-fluid:not\(\.vjs-fullscreen\)\)\s*\{[^}]*aspect-ratio:\s*)16 \/ 9/, '$1auto'],
  },
]

// ---------- PlayerSidePanel.vue ----------

const SIDE_PANEL = 'app/components/player/PlayerSidePanel.vue'
const PANEL = '.player-side-panel'

const SIDE_PANEL_CHECKS: Check[] = [
  {
    name: '桌面規則放在 @media (min-width: 1024px) 裡',
    path: SIDE_PANEL,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(PANEL), 'position').length > 0 &&
      valuesOf(rules, DESKTOP_MEDIA, exactly(PANEL), 'width').length > 0,
    mutate: [/@media \(min-width: 1024px\)(\s*\{\s*position: sticky)/, (_m, p1) => '@media (min-width: 1025px)' + p1],
  },
  {
    name: '桌面的右側面板為 position: sticky',
    path: SIDE_PANEL,
    test: (rules) => valuesOf(rules, DESKTOP_MEDIA, exactly(PANEL), 'position').includes('sticky'),
    mutate: [/position:\s*sticky/, 'position: static'],
  },
  {
    name: '桌面的右側面板 top 為 0.5rem',
    path: SIDE_PANEL,
    test: (rules) => valuesOf(rules, DESKTOP_MEDIA, exactly(PANEL), 'top').includes('0.5rem'),
    mutate: [/(\n\s*top:\s*)0\.5rem/, (_m, p1) => p1 + '1rem'],
  },
  {
    name: '桌面的右側面板 width 為 300px',
    path: SIDE_PANEL,
    test: (rules) => valuesOf(rules, DESKTOP_MEDIA, exactly(PANEL), 'width').includes('300px'),
    mutate: [/(\n\s*width:\s*)300px/, (_m, p1) => p1 + '380px'],
  },
  {
    name: '桌面的右側面板 height 為 100vh − 頂部列 − 1rem',
    path: SIDE_PANEL,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(PANEL), 'height').includes(
        'calc(100vh - var(--header-h) - 1rem)',
      ),
    mutate: [/(height:\s*calc\(100vh - var\(--header-h\) - )1rem\)/, (_m, p1) => p1 + '2rem)'],
  },
  {
    name: '桌面收合時右側面板 width 仍是 48px',
    path: SIDE_PANEL,
    test: (rules) =>
      valuesOf(rules, DESKTOP_MEDIA, exactly(`${PANEL}.is-collapsed`), 'width').includes('48px'),
    mutate: [/(&\.is-collapsed\s*\{\s*width:\s*)48px/, (_m, p1) => p1 + '60px'],
  },
]

const ALL_CHECKS = [...TOOL_AREA_CHECKS, ...PLAYER_PAGE_CHECKS, ...SIDE_PANEL_CHECKS]

/** 對原始碼套用反例的修改；比對不到就丟錯，免得反例沒有真的改到東西 */
function mutated(source: string, [pattern, replacement]: Check['mutate']): string {
  if (!pattern.test(source)) throw new Error(`反例的修改比對不到原始碼：${pattern}`)
  // 字串形式的 $1 後面若緊接數字會有歧義（如 $190%），所以這類替換一律用函式形式
  return typeof replacement === 'string'
    ? source.replace(pattern, replacement)
    : source.replace(pattern, replacement)
}

describe('播放器桌面影片框填滿（靜態檢查 <style> 原始碼）', () => {
  describe('解析器本身（內嵌的 SCSS）', () => {
    it('規則會記下所在的 @media，巢狀選擇器依 & 展開', () => {
      const rules = parseRules(
        '.a { width: 1px; } @media (min-width:  1024px) { .a:not(.b) { width: 100%; .c { aspect-ratio: 1 / 1; } } }',
      )
      expect(rules.map((r) => [r.selectors, r.media])).toEqual([
        [['.a'], ''],
        [['.a:not(.b)'], '@media (min-width: 1024px)'],
        [['.a:not(.b) .c'], '@media (min-width: 1024px)'],
      ])
      expect(rules[2]!.declarations).toEqual([{ prop: 'aspect-ratio', value: '1 / 1' }])
    })

    it('註解裡的宣告不算', () => {
      const rules = parseRules('.a { /* width: 1px; */ // height: 2px;\n color: red; }')
      expect(rules[0]!.declarations).toEqual([{ prop: 'color', value: 'red' }])
    })

    it('規則內的巢狀 @media，宣告記在該 @media 之下', () => {
      const rules = parseRules(
        '.a { top: 1px; @media (min-width: 1024px) { top: 2px; &.b { top: 3px; } } }',
      )
      const find = (selector: string, media: string) =>
        rules.find((r) => r.selectors.includes(selector) && r.media === media)
      expect(find('.a', '')!.declarations).toEqual([{ prop: 'top', value: '1px' }])
      expect(find('.a', DESKTOP_MEDIA)!.declarations).toEqual([{ prop: 'top', value: '2px' }])
      expect(find('.a.b', DESKTOP_MEDIA)!.declarations).toEqual([{ prop: 'top', value: '3px' }])
    })

    it.each(['.a { color: red;', '.a { color: red; } }'])('大括號不成對時丟出錯誤：%j', (scss) => {
      expect(() => parseRules(scss)).toThrow()
    })
  })

  describe.each([TOOL_AREA, PLAYER_PAGE, SIDE_PANEL])('%s', (path) => {
    const source = sourceOf(path)
    const checks = ALL_CHECKS.filter((check) => check.path === path)

    it('有 @media (min-width: 1024px) 的規則（解析沒有空轉）', () => {
      expect(parseRules(styleOfSource(source)).some((r) => r.media === DESKTOP_MEDIA)).toBe(true)
    })

    it.each(checks.map((check) => [check.name, check] as const))('%s', (_name, check) => {
      expect(check.test(parseRules(styleOfSource(source)))).toBe(true)
    })

    it.each(checks.map((check) => [check.name, check] as const))('反例：%s', (_name, check) => {
      const rules = parseRules(styleOfSource(mutated(source, check.mutate)))
      expect(check.test(rules)).toBe(false)
    })
  })
})
