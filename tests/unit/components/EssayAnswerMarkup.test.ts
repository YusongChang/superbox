import { describe, it, expect, vi, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import EssayAnswerMarkup from '~/components/essay/EssayAnswerMarkup.vue'
import type { AnswerMarkup } from '~/types/essay'

/*
 * 學生作答修改標記元件。測試直接用手寫的 AnswerMarkup（不依賴切段函式的實作）。
 * 元件的契約：props { answer, markup }、無 emit；
 * data-testid：markup-tab-marked／markup-tab-original（aria-pressed）、markup-marked、
 * markup-original、markup-reasons、markup-mark（data-n）、markup-marker（data-n）、
 * markup-reason（data-n）；標亮 class is-active，非目前畫面 class is-hidden。
 */

const q = (id: string) => `[data-testid="${id}"]`
const byN = (id: string, n: number) => `[data-testid="${id}"][data-n="${n}"]`

const ANSWER = '甲段開頭\n乙丙丁戊己庚辛壬癸'

// 1 刪除「乙丙」、2 補充（接在「丁」後）、3 改寫「庚辛」
const MARKUP: AnswerMarkup = {
  segments: [
    { kind: 'text', text: '甲段開頭\n' },
    { kind: 'delete', n: 1, quote: '乙丙' },
    { kind: 'text', text: '丁' },
    { kind: 'add', n: 2, text: '補充的新句子' },
    { kind: 'text', text: '戊己' },
    { kind: 'rewrite', n: 3, quote: '庚辛', text: '改寫後的句子' },
    { kind: 'text', text: '壬癸' },
  ],
  items: [
    { n: 1, type: 'delete', reason: '刪除的理由ONE' },
    { n: 2, type: 'add', reason: '補充的理由TWO' },
    { n: 3, type: 'rewrite', reason: '改寫的理由THREE' },
  ],
}

const mountMarkup = (
  answer: string = ANSWER,
  markup: AnswerMarkup = MARKUP,
): Promise<VueWrapper> => mountSuspended(EssayAnswerMarkup, { props: { answer, markup } })

describe('EssayAnswerMarkup', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('預設顯示 AI 修改', async () => {
    const w = await mountMarkup()
    expect(w.find(q('markup-tab-marked')).attributes('aria-pressed')).toBe('true')
    expect(w.find(q('markup-tab-original')).attributes('aria-pressed')).toBe('false')
    expect(w.find(q('markup-tab-marked')).text()).toContain('AI 修改')
    expect(w.find(q('markup-tab-original')).text()).toContain('原文')
    expect(w.find(q('markup-marked')).classes()).not.toContain('is-hidden')
    expect(w.find(q('markup-original')).classes()).toContain('is-hidden')
    expect(w.find(q('markup-reasons')).classes()).not.toContain('is-hidden')
    expect(w.find(q('markup-reasons')).text()).toContain('為什麼這樣改')
    // 一開始沒有任何標亮
    expect(w.findAll('.is-active')).toHaveLength(0)
  })

  it('三種修改的標記', async () => {
    const w = await mountMarkup()
    const marks = w.findAll(q('markup-mark'))
    expect(marks.map((m) => m.attributes('data-n'))).toEqual(['1', '2', '3'])

    // delete：<del> 含 quote，沒有 <ins>
    const del = w.find(byN('markup-mark', 1))
    expect(del.find('del').exists()).toBe(true)
    expect(del.find('del').text()).toContain('乙丙')
    expect(del.find('ins').exists()).toBe(false)
    expect(del.find('.sr-only').exists()).toBe(true)
    expect(del.text()).toContain('建議刪除：')

    // add：<ins> 含 text，沒有 <del>
    const add = w.find(byN('markup-mark', 2))
    expect(add.find('ins').exists()).toBe(true)
    expect(add.find('ins').text()).toContain('補充的新句子')
    expect(add.find('del').exists()).toBe(false)
    expect(add.text()).toContain('補充：')
    expect(add.findAll('.sr-only').some((e) => e.text().includes('補充：'))).toBe(true)

    // rewrite：<del>（原文）加 <ins>（新文字）
    const rw = w.find(byN('markup-mark', 3))
    expect(rw.find('del').text()).toContain('庚辛')
    expect(rw.find('ins').text()).toContain('改寫後的句子')
    expect(rw.findAll('.sr-only').some((e) => e.text().includes('改寫為：'))).toBe(true)

    // 螢幕閱讀器前綴要在 sr-only 元素裡，且 delete 的前綴不出現在 add 內
    expect(
      del.findAll('.sr-only').some((e) => e.text().includes('建議刪除：')),
    ).toBe(true)
    expect(add.text()).not.toContain('建議刪除：')

    // 編號按鈕：aria-label、data-n，一個 mark 一個
    const marker2 = w.find(byN('markup-marker', 2))
    expect(marker2.element.tagName).toBe('BUTTON')
    expect(marker2.attributes('aria-label')).toBe('第 2 處修改說明')
    expect(marker2.text()).toContain('2')
    expect(w.findAll(q('markup-marker'))).toHaveLength(3)
    expect(w.find(byN('markup-marker', 1)).attributes('aria-label')).toBe('第 1 處修改說明')
    expect(w.find(byN('markup-marker', 3)).attributes('aria-label')).toBe('第 3 處修改說明')
    // 編號按鈕在對應的 mark 之內
    expect(w.find(byN('markup-mark', 2)).find(byN('markup-marker', 2)).exists()).toBe(true)

    // 一般文字段照常顯示
    const marked = w.find(q('markup-marked')).text()
    expect(marked).toContain('甲段開頭')
    expect(marked).toContain('壬癸')
  })

  it('理由清單依編號', async () => {
    const w = await mountMarkup()
    const reasons = w.findAll(q('markup-reason'))
    expect(reasons.map((r) => r.attributes('data-n'))).toEqual(['1', '2', '3'])

    expect(reasons[0]!.text()).toContain('1')
    expect(reasons[0]!.text()).toContain('刪除')
    expect(reasons[0]!.text()).toContain('刪除的理由ONE')

    expect(reasons[1]!.text()).toContain('2')
    expect(reasons[1]!.text()).toContain('補充')
    expect(reasons[1]!.text()).toContain('補充的理由TWO')

    expect(reasons[2]!.text()).toContain('3')
    expect(reasons[2]!.text()).toContain('改寫')
    expect(reasons[2]!.text()).toContain('改寫的理由THREE')

    // 理由放在 markup-reasons 之內
    expect(w.find(q('markup-reasons')).findAll(q('markup-reason'))).toHaveLength(3)
  })

  it('點編號與理由互相標亮', async () => {
    const w = await mountMarkup()

    await w.find(byN('markup-marker', 2)).trigger('click')
    for (const n of [1, 2, 3]) {
      const on = n === 2
      expect(w.find(byN('markup-mark', n)).classes().includes('is-active'), `mark ${n}`).toBe(on)
      expect(w.find(byN('markup-reason', n)).classes().includes('is-active'), `reason ${n}`).toBe(
        on,
      )
    }
    // 同一時間只標亮一處：mark 與 reason 各一個
    expect(w.findAll(q('markup-mark')).filter((e) => e.classes().includes('is-active'))).toHaveLength(1)
    expect(w.findAll(q('markup-reason')).filter((e) => e.classes().includes('is-active'))).toHaveLength(1)

    await w.find(byN('markup-reason', 3)).trigger('click')
    for (const n of [1, 2, 3]) {
      const on = n === 3
      expect(w.find(byN('markup-mark', n)).classes().includes('is-active'), `mark ${n}`).toBe(on)
      expect(w.find(byN('markup-reason', n)).classes().includes('is-active'), `reason ${n}`).toBe(
        on,
      )
    }
  })

  it('點編號時把對應理由捲到可見範圍；點理由時把文中的修改捲到可見範圍', async () => {
    const scroll = vi.fn()
    const proto = Element.prototype as unknown as { scrollIntoView?: unknown }
    const original = proto.scrollIntoView
    proto.scrollIntoView = scroll
    try {
      const w = await mountMarkup()

      await w.find(byN('markup-marker', 2)).trigger('click')
      expect(scroll).toHaveBeenCalledTimes(1)
      expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' })
      const target1 = scroll.mock.contexts[0] as Element
      expect(target1.getAttribute('data-testid')).toBe('markup-reason')
      expect(target1.getAttribute('data-n')).toBe('2')

      await w.find(byN('markup-reason', 3)).trigger('click')
      expect(scroll).toHaveBeenCalledTimes(2)
      expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' })
      const target2 = scroll.mock.contexts[1] as Element
      expect(target2.getAttribute('data-testid')).toBe('markup-mark')
      expect(target2.getAttribute('data-n')).toBe('3')
    } finally {
      if (original === undefined) delete proto.scrollIntoView
      else proto.scrollIntoView = original
    }
  })

  it('環境沒有 scrollIntoView 時點擊也不會出錯', async () => {
    const proto = Element.prototype as unknown as { scrollIntoView?: unknown }
    const original = proto.scrollIntoView
    delete proto.scrollIntoView
    try {
      const w = await mountMarkup()
      await w.find(byN('markup-marker', 1)).trigger('click')
      await w.find(byN('markup-reason', 2)).trigger('click')
      expect(w.find(byN('markup-reason', 2)).classes()).toContain('is-active')
    } finally {
      if (original !== undefined) proto.scrollIntoView = original
    }
  })

  it('切到原文', async () => {
    const w = await mountMarkup()
    await w.find(q('markup-tab-original')).trigger('click')

    expect(w.find(q('markup-tab-original')).attributes('aria-pressed')).toBe('true')
    expect(w.find(q('markup-tab-marked')).attributes('aria-pressed')).toBe('false')

    const original = w.find(q('markup-original'))
    expect(original.classes()).not.toContain('is-hidden')
    expect(original.text()).toContain(ANSWER)
    expect(original.find('del').exists()).toBe(false)
    expect(original.find('ins').exists()).toBe(false)

    expect(w.find(q('markup-marked')).classes()).toContain('is-hidden')
    expect(w.find(q('markup-reasons')).classes()).toContain('is-hidden')

    // 再切回 AI 修改
    await w.find(q('markup-tab-marked')).trigger('click')
    expect(w.find(q('markup-tab-marked')).attributes('aria-pressed')).toBe('true')
    expect(w.find(q('markup-marked')).classes()).not.toContain('is-hidden')
    expect(w.find(q('markup-reasons')).classes()).not.toContain('is-hidden')
    expect(w.find(q('markup-original')).classes()).toContain('is-hidden')
  })

  it('兩個畫面都一直渲染（只用 is-hidden 切換）', async () => {
    const w = await mountMarkup()
    expect(w.find(q('markup-original')).exists()).toBe(true)
    expect(w.find(q('markup-marked')).exists()).toBe(true)
    expect(w.find(q('markup-reasons')).exists()).toBe(true)
    await w.find(q('markup-tab-original')).trigger('click')
    expect(w.find(q('markup-marked')).exists()).toBe(true)
    expect(w.find(q('markup-reasons')).exists()).toBe(true)
  })

  it('原文與修改中的 HTML 以純文字顯示', async () => {
    const answer = '前文<b>x</b>後文'
    const markup: AnswerMarkup = {
      segments: [
        { kind: 'text', text: '前文<b>x</b>' },
        { kind: 'add', n: 1, text: '補<b>x</b>充' },
        { kind: 'text', text: '後文' },
      ],
      items: [{ n: 1, type: 'add', reason: '理由<i>斜體</i>' }],
    }
    const w = await mountMarkup(answer, markup)

    const marked = w.find(q('markup-marked'))
    expect(marked.element.innerHTML).toContain('&lt;b&gt;')
    expect(marked.find('b').exists()).toBe(false)
    expect(marked.text()).toContain('補<b>x</b>充')

    const original = w.find(q('markup-original'))
    expect(original.element.innerHTML).toContain('&lt;b&gt;')
    expect(original.find('b').exists()).toBe(false)
    expect(original.text()).toContain('前文<b>x</b>後文')

    const reasons = w.find(q('markup-reasons'))
    expect(reasons.element.innerHTML).toContain('&lt;i&gt;')
    expect(reasons.find('i').exists()).toBe(false)
    expect(reasons.text()).toContain('理由<i>斜體</i>')

    // 整個元件裡不會憑空長出 b、i 元素
    expect(w.find('b').exists()).toBe(false)
    expect(w.find('i').exists()).toBe(false)
  })

  it('delete 與 rewrite 的 quote 含 HTML 時也以純文字顯示', async () => {
    const markup: AnswerMarkup = {
      segments: [
        { kind: 'delete', n: 1, quote: '<script>alert(1)</script>' },
        { kind: 'rewrite', n: 2, quote: '<u>舊</u>', text: '<em>新</em>' },
      ],
      items: [
        { n: 1, type: 'delete', reason: 'r1' },
        { n: 2, type: 'rewrite', reason: 'r2' },
      ],
    }
    const w = await mountMarkup('<script>alert(1)</script><u>舊</u>', markup)
    expect(w.find('script').exists()).toBe(false)
    expect(w.find('u').exists()).toBe(false)
    expect(w.find('em').exists()).toBe(false)
    expect(w.find(byN('markup-mark', 1)).find('del').text()).toContain('<script>alert(1)</script>')
    expect(w.find(byN('markup-mark', 2)).find('ins').text()).toContain('<em>新</em>')
  })

  it('props 變更後重新渲染新的修改', async () => {
    const w = await mountMarkup()
    const next: AnswerMarkup = {
      segments: [
        { kind: 'text', text: '新作答' },
        { kind: 'delete', n: 1, quote: '尾巴' },
      ],
      items: [{ n: 1, type: 'delete', reason: '新理由' }],
    }
    await w.setProps({ answer: '新作答尾巴', markup: next })
    expect(w.findAll(q('markup-mark'))).toHaveLength(1)
    expect(w.findAll(q('markup-reason'))).toHaveLength(1)
    expect(w.find(q('markup-marked')).text()).toContain('新作答')
    expect(w.find(q('markup-reasons')).text()).toContain('新理由')
    expect(w.find(q('markup-original')).text()).toContain('新作答尾巴')
  })
})
