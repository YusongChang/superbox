// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { renderSafeMarkdown } from '~/utils/safeMarkdown'

// 將輸出解析成脫離文件的元素，改以 DOM 斷言
const toDom = (html: string): HTMLElement => {
  const el = document.createElement('div')
  el.innerHTML = html
  return el
}

const render = (md: string) => toDom(renderSafeMarkdown(md))

// 任何元素都不得帶有 on* 屬性
const hasEventHandlerAttr = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('*')).some((el) =>
    el.getAttributeNames().some((n) => n.toLowerCase().startsWith('on'))
  )

describe('測試環境', () => {
  it('DOMPurify.isSupported 為 true（避免只測到後備路徑）', () => {
    expect(DOMPurify.isSupported).toBe(true)
  })
})

describe('renderSafeMarkdown 基本渲染', () => {
  it('**粗體** 轉為 <strong>', () => {
    expect(render('**粗體**').querySelector('strong')?.textContent).toBe('粗體')
  })

  it('清單轉為 <ul><li>', () => {
    const items = render('- 一\n- 二').querySelectorAll('ul > li')
    expect(Array.from(items).map((li) => li.textContent?.trim())).toEqual(['一', '二'])
  })

  it('行內 code 轉為 <code>', () => {
    const code = render('使用 `foo()` 呼叫').querySelector('code')
    expect(code?.textContent).toBe('foo()')
  })

  it('圍欄程式碼轉為 <pre><code>', () => {
    const code = render('```js\nconst a = 1\n```').querySelector('pre > code')
    expect(code?.textContent).toContain('const a = 1')
  })

  it('gfm 表格轉為 <table>', () => {
    const table = render('| a | b |\n| - | - |\n| 1 | 2 |').querySelector('table')
    expect(table).not.toBeNull()
    expect(table?.querySelectorAll('th')).toHaveLength(2)
    expect(table?.querySelectorAll('td')).toHaveLength(2)
  })

  it('單一換行轉為 <br>', () => {
    const p = render('第一行\n第二行').querySelector('p')
    expect(p?.querySelector('br')).not.toBeNull()
  })
})

describe('renderSafeMarkdown 輸入邊界', () => {
  it('空字串回傳空字串', () => {
    expect(renderSafeMarkdown('')).toBe('')
  })

  it.each([null, undefined, 123, {}, [], true])('非字串輸入（%o）回傳空字串', (v) => {
    expect(renderSafeMarkdown(v as unknown as string)).toBe('')
  })
})

describe('renderSafeMarkdown 消毒', () => {
  it('移除 <script>', () => {
    const dom = render('hi <script>alert(1)</script>')
    expect(dom.querySelector('script')).toBeNull()
  })

  it('<img onerror> 不保留 onerror', () => {
    const dom = render('<img src=x onerror="alert(1)">')
    expect(dom.querySelector('[onerror]')).toBeNull()
    expect(hasEventHandlerAttr(dom)).toBe(false)
  })

  it('javascript: 連結不保留 href', () => {
    const dom = render('[x](javascript:alert(1))')
    dom.querySelectorAll('a').forEach((a) => {
      expect((a.getAttribute('href') ?? '').toLowerCase()).not.toContain('javascript:')
    })
  })

  it('原始 HTML 的 javascript: href 也被移除', () => {
    const dom = render('<a href="javascript:alert(1)">x</a>')
    dom.querySelectorAll('a').forEach((a) => {
      expect((a.getAttribute('href') ?? '').toLowerCase()).not.toContain('javascript:')
    })
  })

  it.each([
    'img',
    'picture',
    'source',
    'video',
    'audio',
    'track',
    'map',
    'area',
    'dialog',
    'marquee',
    'iframe',
    'object',
    'embed',
    'style',
    'form',
    'input',
    'button',
    'textarea',
    'select',
  ])('移除 <%s>', (tag) => {
    const dom = render(`前<${tag} src="https://evil.test"></${tag}>後`)
    expect(dom.querySelector(tag)).toBeNull()
  })

  it('Markdown 圖片不產生 <img>，輸出中也不含請求網址', () => {
    const html = renderSafeMarkdown('![a](https://e/p.gif?q=secret)')
    expect(toDom(html).querySelector('img')).toBeNull()
    expect(html).not.toContain('p.gif')
    expect(html).not.toContain('secret')
  })

  it('GFM 工作清單保留項目文字，但不產生 checkbox', () => {
    const dom = render('- [x] a')
    expect(dom.querySelector('input')).toBeNull()
    expect(dom.querySelector('ul > li')?.textContent).toContain('a')
  })

  it.each([
    ['style', '<p style="color:red">x</p>'],
    ['class', '<p class="fixed inset-0">x</p>'],
    ['id', '<p id="app">x</p>'],
    ['name', '<a name="n" href="https://ok.example">x</a>'],
    ['data-foo', '<p data-foo="1" data-bar="2">x</p>'],
    ['background', '<table background="https://e/x.png"><tr><td>x</td></tr></table>'],
  ])('移除 %s 屬性', (attr, payload) => {
    const dom = render(payload)
    expect(dom.querySelector(`[${attr}]`)).toBeNull()
    expect(
      Array.from(dom.querySelectorAll('*')).some((el) =>
        el.getAttributeNames().some((n) => n.startsWith('data-'))
      )
    ).toBe(false)
  })

  it('class 與 PrimeVue 遮罩類別在非 code 元素上被移除', () => {
    const dom = render(
      '<p class="fixed inset-0">x</p><a class="p-dialog-mask" href="https://a.example">y</a>'
    )
    expect(dom.querySelector('[class]')).toBeNull()
  })

  it('<code class="language-js"> 保留語言 class', () => {
    const code = render('```js\nconst a = 1\n```').querySelector('pre > code')
    expect(code?.getAttribute('class')).toBe('language-js')
  })

  it('<code class="evil x"> 的 class 被移除', () => {
    const code = render('<code class="evil x">a</code>').querySelector('code')
    expect(code).not.toBeNull()
    expect(code?.hasAttribute('class')).toBe(false)
  })

  it('code 的 class 不符 language-* 格式時移除', () => {
    const code = render('<code class="language-js evil">a</code>').querySelector('code')
    expect(code?.hasAttribute('class')).toBe(false)
  })

  it('移除 srcset 與 poster 屬性', () => {
    const dom = render('<p srcset="https://e/a.png 1x" poster="https://e/p.png">x</p>')
    expect(dom.querySelector('[srcset]')).toBeNull()
    expect(dom.querySelector('[poster]')).toBeNull()
  })

  it.each([
    ['//evil.example'],
    ['/relative'],
    ['ftp://x'],
    ['tel:123'],
    ['javascript:alert(1)'],
    ['data:text/html;base64,PHNjcmlwdD4='],
  ])('連結 %s 不保留 href', (url) => {
    const a = render(`[a](${url})`).querySelector('a')
    expect(a?.hasAttribute('href') ?? false).toBe(false)
  })

  it('https 連結保留 href 並加上 target 與 rel', () => {
    const a = render('[e](https://ok.example)').querySelector('a')
    expect(a?.getAttribute('href')).toBe('https://ok.example')
    expect(a?.getAttribute('target')).toBe('_blank')
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('http 連結保留 href', () => {
    const a = render('[h](http://ok.example)').querySelector('a')
    expect(a?.getAttribute('href')).toBe('http://ok.example')
  })

  it('mailto 連結保留 href', () => {
    const a = render('[m](mailto:a@b.c)').querySelector('a')
    expect(a?.getAttribute('href')).toBe('mailto:a@b.c')
  })

  it('# 錨點連結保留 href', () => {
    const a = render('[t](#top)').querySelector('a')
    expect(a?.getAttribute('href')).toBe('#top')
  })

  it('移除 style 屬性', () => {
    const dom = render('<p style="color:red">x</p><span style="position:fixed">y</span>')
    expect(dom.querySelector('[style]')).toBeNull()
  })

  it('保留 <a href> 並加上 target="_blank" 與 rel="noopener noreferrer"', () => {
    const a = render('<a href="https://example.com">link</a>').querySelector('a')
    expect(a?.getAttribute('href')).toBe('https://example.com')
    expect(a?.getAttribute('target')).toBe('_blank')
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('Markdown 連結同樣加上 target 與 rel', () => {
    const a = render('[x](https://example.com/p)').querySelector('a')
    expect(a?.getAttribute('href')).toBe('https://example.com/p')
    expect(a?.getAttribute('target')).toBe('_blank')
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it.each([
    '<svg><script>alert(1)</script></svg>',
    '<svg onload="alert(1)"></svg>',
    '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
    '<math><mtext><script>alert(1)</script></mtext></math>',
    '<math href="javascript:alert(1)" onclick="alert(1)">x</math>',
  ])('svg / mathml 酬載無 script 與 on* 屬性：%s', (payload) => {
    const dom = render(payload)
    expect(dom.querySelector('script')).toBeNull()
    expect(hasEventHandlerAttr(dom)).toBe(false)
    expect(dom.innerHTML.toLowerCase()).not.toContain('javascript:')
  })
})

describe('renderSafeMarkdown 保留版面屬性', () => {
  it('表格欄位對齊：th 與 td 保留 align', () => {
    const dom = render('| a | b |\n|:-:|--:|\n| 1 | 2 |')
    const ths = dom.querySelectorAll('th')
    const tds = dom.querySelectorAll('td')
    expect(ths[0]?.getAttribute('align')).toBe('center')
    expect(ths[1]?.getAttribute('align')).toBe('right')
    expect(tds[0]?.getAttribute('align')).toBe('center')
    expect(tds[1]?.getAttribute('align')).toBe('right')
  })

  it('有序清單起始編號：ol 保留 start', () => {
    const ol = render('3. a\n4. b').querySelector('ol')
    expect(ol?.getAttribute('start')).toBe('3')
  })

  it('被圍欄程式碼打斷的有序清單，第二個 ol 的 start 為 2', () => {
    const ols = render('1. a\n\n```js\nx\n```\n\n2. b').querySelectorAll('ol')
    expect(ols).toHaveLength(2)
    expect(ols[1]?.getAttribute('start')).toBe('2')
  })

  it('原始 HTML 的 td 保留 colspan 與 rowspan', () => {
    const td = render('<table><tr><td colspan="2" rowspan="3">x</td></tr></table>').querySelector(
      'td'
    )
    expect(td?.getAttribute('colspan')).toBe('2')
    expect(td?.getAttribute('rowspan')).toBe('3')
  })

  it('保留非 URI 屬性後，javascript: href 仍被移除', () => {
    const dom = render('<a href="javascript:alert(1)" start="3">x</a>')
    dom.querySelectorAll('a').forEach((a) => {
      expect((a.getAttribute('href') ?? '').toLowerCase()).not.toContain('javascript:')
    })
  })
})

describe('renderSafeMarkdown 不污染全域 marked 設定', () => {
  it('呼叫後 marked.defaults.breaks 不變，且 marked.parse 全域行為不產生 <br>', () => {
    const before = marked.defaults.breaks
    const gfmBefore = marked.defaults.gfm
    renderSafeMarkdown('a\nb')
    expect(marked.defaults.breaks).toBe(before)
    expect(marked.defaults.gfm).toBe(gfmBefore)
    expect(before).toBeFalsy()
    expect(marked.parse('a\nb', { async: false })).not.toContain('<br')
  })
})

describe('renderSafeMarkdown 不污染全域 DOMPurify', () => {
  it('呼叫後預設 DOMPurify.sanitize 的 <a> 不帶 target / rel', () => {
    renderSafeMarkdown('[x](https://example.com)')
    const a = toDom(DOMPurify.sanitize('<a href="https://x">x</a>')).querySelector('a')
    expect(a).not.toBeNull()
    expect(a?.hasAttribute('target')).toBe(false)
    expect(a?.hasAttribute('rel')).toBe(false)
  })

  it('多次呼叫後仍不污染，且連結不重複處理', () => {
    renderSafeMarkdown('[x](https://example.com)')
    renderSafeMarkdown('[y](https://example.org)')
    const a = toDom(DOMPurify.sanitize('<a href="https://x">x</a>')).querySelector('a')
    expect(a?.hasAttribute('target')).toBe(false)
    expect(a?.hasAttribute('rel')).toBe(false)
  })
})

describe('renderSafeMarkdown SSR 後備（DOMPurify 不支援）', () => {
  afterEach(() => {
    vi.doUnmock('dompurify')
    vi.resetModules()
  })

  it('輸出為 HTML 跳脫後的輸入，換行轉 <br>，不保留任何輸入標籤', async () => {
    vi.resetModules()
    const sanitize = vi.fn((s: string) => s)
    vi.doMock('dompurify', () => {
      const impl = { isSupported: false, sanitize, addHook: vi.fn(), removeHook: vi.fn() }
      // 相容工廠函式（DOMPurify(window)）與直接使用預設匯出兩種呼叫方式
      const factory = Object.assign(() => impl, impl)
      return { default: factory, ...impl }
    })
    const mod = await import('~/utils/safeMarkdown')
    expect(mod.renderSafeMarkdown('<b>x</b>\ny')).toBe('&lt;b&gt;x&lt;/b&gt;<br>y')
  })

  it('後備路徑仍然對非字串與空字串回傳空字串', async () => {
    vi.resetModules()
    vi.doMock('dompurify', () => {
      const impl = { isSupported: false, sanitize: (s: string) => s, addHook: vi.fn() }
      const factory = Object.assign(() => impl, impl)
      return { default: factory, ...impl }
    })
    const mod = await import('~/utils/safeMarkdown')
    expect(mod.renderSafeMarkdown('')).toBe('')
    expect(mod.renderSafeMarkdown(null as unknown as string)).toBe('')
  })
})
