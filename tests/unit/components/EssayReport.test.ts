import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import EssayReport from '~/components/essay/EssayReport.vue'
import EssayAnswerMarkup from '~/components/essay/EssayAnswerMarkup.vue'
import { buildAnswerSegments } from '~/utils/essayMarkup'
import type { EssayAnswerEdit, EssaySubmissionDetail } from '~/types/essay'

// 接線測試：happy-dom 下 DOMPurify 無法真正消毒，所以把 renderSafeMarkdown 換成哨兵，
// 只驗證「只有題目、解題分析、參考解答經過它，其餘字串一律以文字插值顯示」
const { render } = vi.hoisted(() => ({
  render: vi.fn((c: string) => `<p class="md-sentinel">MD[${c}]</p>`),
}))
vi.mock('~/utils/safeMarkdown', () => ({ renderSafeMarkdown: render }))

const q = (id: string) => `[data-testid="${id}"]`

// 由上而下的區塊順序
const SECTION_IDS = [
  'report-hero',
  'report-disclaimer',
  'report-basic',
  'report-question',
  'report-answer',
  'report-criteria',
  'report-strengths',
  'report-improvements',
  'report-suggestions',
  'report-extension',
  'report-full',
] as const

const DISCLAIMER =
  '本網站的AI申論批閱工具旨在為您的學習提供一個啟發性的參考方向，幫助您審視答題思路，快速掌握作答優勢與不足之處。AI可能會有不盡完美之處，僅能有效輔助您進行自我評估與調整。若需更權威的見解，請向專業老師求證以獲得更全面的解答。'

// 學生作答與 AI 欄位都帶 HTML，用來確認它們只會被當成文字
const ANSWER = '第一段<b>x</b>\n第二段'
const SCORE_REASON = '給分原因<i>斜體原因</i>'

const makeDetail = (overrides: Partial<EssaySubmissionDetail> = {}): EssaySubmissionDetail => ({
  id: 5,
  created_at: '2026-10-24 09:00:00',
  subject_name: '行政學',
  exam_title: '115年 高考(三級) 行政學｜模擬試題｜2026-10-23',
  question_no: '第二題',
  status: 'done',
  total_score: 85,
  max_score: 100,
  subject_code: 'D068',
  question_text: 'QTEXT 請論述新公共管理',
  answer_text: ANSWER,
  graded_at: '2026-10-24 09:03:21',
  can_regrade: false,
  report: {
    criteria_scores: [
      {
        criterion_no: 'A',
        description: '規準說明甲',
        max_points: 15,
        score: 8,
        comment: '評語甲<u>底線</u>',
      },
      {
        criterion_no: 'B',
        description: '規準說明乙',
        max_points: 10,
        score: 10,
        comment: '評語乙',
      },
      {
        criterion_no: 'C',
        description: '規準說明丙',
        max_points: 15,
        score: 9,
        comment: '評語丙',
      },
      {
        criterion_no: 'D',
        description: '規準說明丁',
        max_points: 15,
        score: 12,
        comment: '評語丁',
      },
    ],
    score_reason: SCORE_REASON,
    solution_analysis: 'SOLUTION 分（一）定義',
    structure_analysis: '結構分析內容<s>刪除</s>',
    strengths: ['優點甲', '優點乙'],
    improvements: ['改進甲', '改進乙', '改進丙'],
    high_score_strategies: ['策略甲', '策略乙'],
    concrete_suggestions: ['建議甲', '建議乙'],
    extension_question: '延伸題目內容<em>強調</em>',
    extension_answer: 'EXTANS 參考解答',
  },
  ...overrides,
})

describe('EssayReport', () => {
  let wrapper: VueWrapper

  const mountReport = async (detail: EssaySubmissionDetail = makeDetail()) => {
    wrapper = (await mountSuspended(EssayReport, { props: { detail } })) as unknown as VueWrapper
    return wrapper
  }

  const el = (id: string) => wrapper.find(q(id)).element as HTMLElement

  beforeEach(() => {
    render.mockClear()
  })

  afterEach(() => {
    wrapper?.unmount()
  })

  describe('整體結構', () => {
    it('根元素為 essay-report，各區塊都存在且依序排列', async () => {
      await mountReport()
      expect(wrapper.find(q('essay-report')).exists()).toBe(true)
      const els = SECTION_IDS.map((id) => {
        const found = wrapper.findAll(q(id))
        expect(found, id).toHaveLength(1)
        return found[0]!.element
      })
      for (let i = 1; i < els.length; i++) {
        const follows =
          els[i - 1]!.compareDocumentPosition(els[i]!) & Node.DOCUMENT_POSITION_FOLLOWING
        expect(follows, `${SECTION_IDS[i]} 應在 ${SECTION_IDS[i - 1]} 之後`).toBeTruthy()
      }
    })

    it('各區塊的標題文字', async () => {
      await mountReport()
      const titles: Record<string, string> = {
        'report-basic': '基本資訊',
        'report-question': '題目內容',
        'report-answer': '學生作答',
        'report-criteria': '各面向評分分析',
        'report-strengths': '優點',
        'report-improvements': '待改進',
        'report-suggestions': 'AI 綜合建議',
        'report-extension': '延伸提問',
        'report-full': '完整分析',
      }
      for (const [id, title] of Object.entries(titles)) {
        expect(wrapper.find(q(id)).text(), id).toContain(title)
      }
    })

    it('舊版的表格、批改結果區塊與「報告生成時間」頁尾都已移除', async () => {
      await mountReport()
      expect(wrapper.find('table').exists()).toBe(false)
      for (const id of ['report-score', 'report-footer', 'report-solution', 'report-analysis']) {
        expect(wrapper.find(q(id)).exists(), id).toBe(false)
      }
      expect(wrapper.text()).not.toContain('報告生成時間')
    })

    it('畫面上任何地方都沒有「重新批改」', async () => {
      await mountReport()
      expect(wrapper.text()).not.toContain('重新批改')
      expect(wrapper.html()).not.toContain('重新批改')
      const buttons = wrapper.findAll('button').map((b) => b.text())
      expect(buttons.some((t) => t.includes('重新批改'))).toBe(false)
    })
  })

  describe('總覽卡片', () => {
    it('顯示整體得分、總分數字與「/ max」，給分原因以文字顯示', async () => {
      await mountReport()
      const hero = wrapper.find(q('report-hero'))
      expect(hero.text()).toContain('整體得分')
      expect(wrapper.find(q('report-total')).text()).toBe('85')
      expect(hero.text()).toMatch(/\/\s*100/)
      const reason = wrapper.find(q('report-reason'))
      expect(reason.text()).toBe(SCORE_REASON)
      expect(reason.find('i').exists()).toBe(false)
      expect(render.mock.calls.some((c) => c[0] === SCORE_REASON)).toBe(false)
    })

    it('分數 0 與滿分照實顯示', async () => {
      await mountReport(makeDetail({ total_score: 0, max_score: 100 }))
      expect(wrapper.find(q('report-total')).text()).toBe('0')
      wrapper.unmount()
      await mountReport(makeDetail({ total_score: 100, max_score: 100 }))
      expect(wrapper.find(q('report-total')).text()).toBe('100')
    })

    it('含圓環（SVG circle）與裝飾用插圖（aria-hidden、無外部圖片）', async () => {
      await mountReport()
      const hero = wrapper.find(q('report-hero'))
      expect(hero.find('svg circle').exists()).toBe(true)
      expect(hero.findAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(1)
      expect(hero.find('img').exists()).toBe(false)
    })

    it.each([
      [85, 'good', '🌟 表現亮眼，持續保持'],
      [63, 'mid', '👍 穩定進步中，繼續加油'],
      [50, 'low', '💪 持續努力中，進步可期'],
    ] as const)('%i / 100 的評語標籤為 %s', async (total, tone, label) => {
      await mountReport(makeDetail({ total_score: total, max_score: 100 }))
      const band = wrapper.find(q('report-band'))
      expect(band.exists()).toBe(true)
      expect(band.text()).toBe(label)
      expect(band.classes()).toContain(`tone-${tone}`)
      for (const other of ['good', 'mid', 'low'].filter((t) => t !== tone)) {
        expect(band.classes()).not.toContain(`tone-${other}`)
      }
    })

    it.each([
      [80, 'good'],
      [79, 'mid'],
      [60, 'mid'],
      [59, 'low'],
    ] as const)('門檻邊界：%i / 100 為 %s', async (total, tone) => {
      await mountReport(makeDetail({ total_score: total, max_score: 100 }))
      expect(wrapper.find(q('report-band')).classes()).toContain(`tone-${tone}`)
    })

    it('total_score 為 null 時不顯示評語標籤，其餘照常渲染', async () => {
      await mountReport(makeDetail({ total_score: null }))
      expect(wrapper.find(q('report-band')).exists()).toBe(false)
      expect(wrapper.find(q('report-hero')).exists()).toBe(true)
      expect(wrapper.find(q('report-reason')).text()).toBe(SCORE_REASON)
    })

    it('匯出 PDF 按鈕顯示文字與圖示，點擊時發出 export', async () => {
      await mountReport()
      const btn = wrapper.find(q('essay-export'))
      expect(btn.exists()).toBe(true)
      expect(btn.text()).toContain('匯出 PDF')
      expect(btn.html()).toContain('pi-file-pdf')
      expect(wrapper.find(q('report-hero')).find(q('essay-export')).exists()).toBe(true)
      expect(wrapper.emitted('export')).toBeUndefined()
      await btn.trigger('click')
      expect(wrapper.emitted('export')).toHaveLength(1)
    })
  })

  describe('免責聲明', () => {
    it('固定顯示完整免責文字，位於總覽之後、基本資訊之前', async () => {
      await mountReport()
      const box = wrapper.find(q('report-disclaimer'))
      expect(box.text()).toContain(DISCLAIMER)
      const hero = el('report-hero')
      const basic = el('report-basic')
      expect(hero.compareDocumentPosition(box.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(box.element.compareDocumentPosition(basic) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('不在可收合的完整分析內，也不帶收合 class', async () => {
      await mountReport()
      const box = wrapper.find(q('report-disclaimer'))
      expect(wrapper.find(q('full-body')).find(q('report-disclaimer')).exists()).toBe(false)
      expect(box.element.closest(q('full-body'))).toBeNull()
      expect(box.element.closest('.is-collapsed')).toBeNull()
      expect(box.element.closest('.is-clamped')).toBeNull()
      expect(wrapper.find(q('full-body')).text()).not.toContain(DISCLAIMER)
    })
  })

  describe('基本資訊', () => {
    it('四格：科目、試卷、題號、批改時間（只到分）', async () => {
      await mountReport()
      expect(wrapper.find(q('basic-subject')).text()).toContain('行政學')
      expect(wrapper.find(q('basic-exam')).text()).toContain(
        '115年 高考(三級) 行政學｜模擬試題｜2026-10-23',
      )
      expect(wrapper.find(q('basic-question-no')).text()).toContain('第二題')
      const gradedAt = wrapper.find(q('basic-graded-at')).text()
      expect(gradedAt).toContain('2026-10-24 09:03')
      expect(gradedAt).not.toContain('09:03:21')
      const basic = wrapper.find(q('report-basic')).text()
      for (const label of ['科目', '試卷', '題號', '批改時間']) {
        expect(basic).toContain(label)
      }
    })

    it('graded_at 為 null 時批改時間顯示「—」', async () => {
      await mountReport(makeDetail({ graded_at: null }))
      expect(wrapper.find(q('basic-graded-at')).text()).toContain('—')
    })
  })

  describe('題目內容', () => {
    it('question_text 經 renderSafeMarkdown 後放進題目區塊', async () => {
      await mountReport()
      const section = wrapper.find(q('report-question'))
      expect(render).toHaveBeenCalledWith('QTEXT 請論述新公共管理')
      expect(section.find('.md-sentinel').text()).toBe('MD[QTEXT 請論述新公共管理]')
    })
  })

  describe('學生作答', () => {
    it('作答以純文字顯示：HTML 不會變成元素，也不經 renderSafeMarkdown', async () => {
      await mountReport()
      const section = wrapper.find(q('report-answer'))
      const text = wrapper.find(q('answer-text'))
      expect(text.text()).toBe(ANSWER)
      expect(text.text()).toContain('<b>x</b>')
      expect(section.find('b').exists()).toBe(false)
      expect(section.find('.md-sentinel').exists()).toBe(false)
      expect(render.mock.calls.some((c) => c[0] === ANSWER)).toBe(false)
    })

    it('字數徽章為「約 N 字」，N 為 countChars(answer_text)', async () => {
      await mountReport(makeDetail({ answer_text: '  一二三四五  ' }))
      expect(wrapper.find(q('answer-count')).text()).toBe('約 5 字')
    })

    it('短答案：不截斷也沒有展開鈕', async () => {
      await mountReport()
      expect(wrapper.find(q('answer-text')).classes()).not.toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).exists()).toBe(false)
    })

    it('邊界：剛好 6 行且不超過 180 字，不截斷', async () => {
      const answer = ['一', '二', '三', '四', '五', '六'].join('\n')
      await mountReport(makeDetail({ answer_text: answer }))
      expect(wrapper.find(q('answer-text')).classes()).not.toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).exists()).toBe(false)
    })

    it('邊界：剛好 180 字的單行答案，不截斷', async () => {
      await mountReport(makeDetail({ answer_text: '字'.repeat(180) }))
      expect(wrapper.find(q('answer-count')).text()).toBe('約 180 字')
      expect(wrapper.find(q('answer-toggle')).exists()).toBe(false)
    })

    it('超過 6 行的答案：預設截斷，可展開再收合', async () => {
      const answer = Array.from({ length: 7 }, (_, i) => `第${i + 1}行`).join('\n')
      await mountReport(makeDetail({ answer_text: answer }))
      const text = wrapper.find(q('answer-text'))
      const toggle = wrapper.find(q('answer-toggle'))
      expect(text.classes()).toContain('is-clamped')
      expect(toggle.exists()).toBe(true)
      expect(toggle.attributes('aria-expanded')).toBe('false')
      expect(toggle.text()).toContain('展開全文')
      // 截斷只是樣式，全文仍在 DOM
      expect(text.text()).toBe(answer)

      await toggle.trigger('click')
      expect(wrapper.find(q('answer-text')).classes()).not.toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).attributes('aria-expanded')).toBe('true')
      expect(wrapper.find(q('answer-toggle')).text()).toContain('收合')

      await wrapper.find(q('answer-toggle')).trigger('click')
      expect(wrapper.find(q('answer-text')).classes()).toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).attributes('aria-expanded')).toBe('false')
      expect(wrapper.find(q('answer-toggle')).text()).toContain('展開全文')
    })

    it('超過 180 字的單行答案：同樣預設截斷並有展開鈕', async () => {
      await mountReport(makeDetail({ answer_text: '字'.repeat(181) }))
      expect(wrapper.find(q('answer-count')).text()).toBe('約 181 字')
      expect(wrapper.find(q('answer-text')).classes()).toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).attributes('aria-expanded')).toBe('false')
    })
  })

  describe('學生作答修改標記', () => {
    // 第一行 0..9 為「新公共管理強調效率。」，「強調」位於 start 5、length 2
    const MARKED_FIRST_LINE = '新公共管理強調效率。'
    const MARKED_ANSWER = `${MARKED_FIRST_LINE}\n其餘不贅述。`
    const LONG_MARKED_ANSWER = [
      MARKED_FIRST_LINE,
      ...Array.from({ length: 7 }, (_, i) => `第${i + 2}行`),
    ].join('\n')
    const EDIT: EssayAnswerEdit = {
      type: 'rewrite',
      start: 5,
      length: 2,
      quote: '強調',
      text: '著重',
      reason: '用詞更精確',
    }

    const withEdits = (
      answer: string,
      edits: unknown,
      id = 5,
    ): EssaySubmissionDetail => {
      const detail = makeDetail({ id, answer_text: answer })
      ;(detail.report as unknown as Record<string, unknown>).answer_edits = edits
      return detail
    }

    const LEGEND_LABELS = ['刪修建議', 'AI 補充', 'AI 改寫']

    it('有有效修改時改用修改標記：EssayAnswerMarkup 收到作答與 buildAnswerSegments 的結果', async () => {
      await mountReport(withEdits(MARKED_ANSWER, [EDIT]))
      const comp = wrapper.findComponent(EssayAnswerMarkup)
      expect(comp.exists()).toBe(true)
      expect(wrapper.find(q('report-answer')).findComponent(EssayAnswerMarkup).exists()).toBe(true)
      const expected = buildAnswerSegments(MARKED_ANSWER, [EDIT])
      expect(expected).not.toBeNull()
      expect(comp.props('answer')).toBe(MARKED_ANSWER)
      expect(comp.props('markup')).toEqual(expected)
      // 實際畫面：標記、編號、理由都在
      expect(wrapper.findAll(q('markup-mark'))).toHaveLength(1)
      expect(wrapper.findAll(q('markup-reason'))).toHaveLength(1)
      expect(wrapper.find(q('markup-reason')).text()).toContain('用詞更精確')
    })

    it('有有效修改時：卡片標題列出現 markup-legend，三個圖例文字齊全', async () => {
      await mountReport(withEdits(MARKED_ANSWER, [EDIT]))
      const section = wrapper.find(q('report-answer'))
      const legend = section.find(q('markup-legend'))
      expect(legend.exists()).toBe(true)
      expect(wrapper.findAll(q('markup-legend'))).toHaveLength(1)
      for (const label of LEGEND_LABELS) expect(legend.text()).toContain(label)
      // 圖例在標題列：位於「學生作答」標題之後、修改標記內容之前，且不在標記元件內
      expect(section.text()).toContain('學生作答')
      expect(legend.element.closest(q('markup-marked'))).toBeNull()
      expect(wrapper.findComponent(EssayAnswerMarkup).find(q('markup-legend')).exists()).toBe(false)
      const markupEl = wrapper.findComponent(EssayAnswerMarkup).element
      expect(
        legend.element.compareDocumentPosition(markupEl) & Node.DOCUMENT_POSITION_FOLLOWING,
        '圖例應在修改標記之前（標題列）',
      ).toBeTruthy()
      expect(section.find(q('answer-count')).exists()).toBe(true)
    })

    it('有有效修改時：沒有 answer-text 與 answer-toggle，字數徽章照舊', async () => {
      await mountReport(withEdits(MARKED_ANSWER, [EDIT]))
      expect(wrapper.find(q('answer-text')).exists()).toBe(false)
      expect(wrapper.find(q('answer-toggle')).exists()).toBe(false)
      expect(wrapper.find(q('answer-count')).text()).toBe(
        `約 ${Array.from(MARKED_ANSWER).length} 字`,
      )
    })

    it('有有效修改時：超過 6 行的長作答也不收合', async () => {
      await mountReport(withEdits(LONG_MARKED_ANSWER, [EDIT]))
      expect(wrapper.find(q('answer-text')).exists()).toBe(false)
      expect(wrapper.find(q('answer-toggle')).exists()).toBe(false)
      expect(wrapper.find(q('report-answer')).find('.is-clamped').exists()).toBe(false)
      expect(wrapper.findComponent(EssayAnswerMarkup).exists()).toBe(true)
      // 全文都在「原文」畫面
      expect(wrapper.find(q('markup-original')).text()).toBe(LONG_MARKED_ANSWER)
    })

    it('部分項目無效時，只用有效的項目；全部無效才回到原本顯示', async () => {
      const badQuote: EssayAnswerEdit = { ...EDIT, start: 0, length: 2, quote: '不符' }
      await mountReport(withEdits(MARKED_ANSWER, [badQuote, EDIT]))
      const comp = wrapper.findComponent(EssayAnswerMarkup)
      expect(comp.exists()).toBe(true)
      expect(comp.props('markup')).toEqual(buildAnswerSegments(MARKED_ANSWER, [badQuote, EDIT]))
      expect(wrapper.findAll(q('markup-reason'))).toHaveLength(1)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(true)
    })

    it('修改標記內的作答與 AI 欄位都以文字顯示，不經 renderSafeMarkdown', async () => {
      const answer = '甲<b>乙</b>丙丁戊'
      // 「乙</b>」不易定位，改用 code point 位移：<b>乙</b> 共 8 字元，位於 start 1
      const edit: EssayAnswerEdit = {
        type: 'rewrite',
        start: 1,
        length: 8,
        quote: '<b>乙</b>',
        text: '<i>新</i>',
        reason: '理由<u>底線</u>',
      }
      await mountReport(withEdits(answer, [edit]))
      const section = wrapper.find(q('report-answer'))
      expect(section.findComponent(EssayAnswerMarkup).exists()).toBe(true)
      // 標題列的圖示本身是 <i>，所以只查標記元件內部
      const markup = section.findComponent(EssayAnswerMarkup)
      for (const tag of ['b', 'i', 'u']) expect(markup.find(tag).exists(), `<${tag}>`).toBe(false)
      expect(section.text()).toContain('<i>新</i>')
      expect(section.text()).toContain('理由<u>底線</u>')
      expect(section.find('.md-sentinel').exists()).toBe(false)
      expect(render.mock.calls.some((c) => c[0] === answer)).toBe(false)
    })

    it('沒有 answer_edits（舊報告）：維持原本顯示', async () => {
      const detail = makeDetail({ answer_text: LONG_MARKED_ANSWER })
      expect('answer_edits' in detail.report!).toBe(false)
      await mountReport(detail)
      expect(wrapper.findComponent(EssayAnswerMarkup).exists()).toBe(false)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(false)
      expect(wrapper.find(q('answer-text')).text()).toBe(LONG_MARKED_ANSWER)
      expect(wrapper.find(q('answer-text')).classes()).toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).text()).toContain('展開全文')
    })

    it.each([
      ['null', null],
      ['空陣列', []],
      ['不是陣列的物件', { type: 'delete' }],
      ['字串', '壞掉'],
      ['項目位移不符 quote', [{ ...EDIT, start: 0 }]],
      ['項目超出作答範圍', [{ ...EDIT, start: 9999 }]],
      ['項目缺欄位', [{ type: 'delete', start: 5, length: 2 }]],
      ['項目不是物件', [null, 'x', 3]],
      ['未知的種類', [{ ...EDIT, type: 'move' }]],
    ])('answer_edits 格式不對（%s）時維持原本顯示', async (_name, edits) => {
      await mountReport(withEdits(LONG_MARKED_ANSWER, edits))
      expect(wrapper.findComponent(EssayAnswerMarkup).exists()).toBe(false)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(false)
      expect(wrapper.find(q('markup-reasons')).exists()).toBe(false)
      const text = wrapper.find(q('answer-text'))
      expect(text.exists()).toBe(true)
      expect(text.text()).toBe(LONG_MARKED_ANSWER)
      expect(text.classes()).toContain('is-clamped')
      const toggle = wrapper.find(q('answer-toggle'))
      expect(toggle.attributes('aria-expanded')).toBe('false')
      expect(toggle.text()).toContain('展開全文')
      await toggle.trigger('click')
      expect(wrapper.find(q('answer-text')).classes()).not.toContain('is-clamped')
    })

    it('換到另一筆作答時重設：標記元件重新掛載，回到「AI 修改」且無標亮', async () => {
      await mountReport(withEdits(MARKED_ANSWER, [EDIT], 5))
      const before = wrapper.findComponent(EssayAnswerMarkup).vm

      await wrapper.find(q('markup-tab-original')).trigger('click')
      expect(wrapper.find(q('markup-tab-marked')).attributes('aria-pressed')).toBe('false')
      expect(wrapper.find(q('markup-tab-original')).attributes('aria-pressed')).toBe('true')
      await wrapper.find(q('markup-marker')).trigger('click')
      expect(wrapper.find('.is-active').exists()).toBe(true)

      await wrapper.setProps({ detail: withEdits(MARKED_ANSWER, [EDIT], 6) })

      const after = wrapper.findComponent(EssayAnswerMarkup)
      expect(after.exists()).toBe(true)
      expect(after.vm).not.toBe(before)
      expect(wrapper.find(q('markup-tab-marked')).attributes('aria-pressed')).toBe('true')
      expect(wrapper.find(q('markup-tab-original')).attributes('aria-pressed')).toBe('false')
      expect(wrapper.find(q('markup-tab-marked')).classes()).not.toContain('is-active')
      expect(wrapper.find(q('report-answer')).find('.is-active').exists()).toBe(false)
      expect(wrapper.find(q('markup-marked')).classes()).not.toContain('is-hidden')
      expect(wrapper.find(q('markup-original')).classes()).toContain('is-hidden')
    })

    it('同一筆作答換成沒有修改的報告時，回到原本顯示；反之亦然', async () => {
      await mountReport(withEdits(LONG_MARKED_ANSWER, undefined, 5))
      expect(wrapper.find(q('answer-text')).exists()).toBe(true)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(false)

      await wrapper.setProps({ detail: withEdits(LONG_MARKED_ANSWER, [EDIT], 6) })
      expect(wrapper.find(q('answer-text')).exists()).toBe(false)
      expect(wrapper.find(q('answer-toggle')).exists()).toBe(false)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(true)

      await wrapper.setProps({ detail: withEdits(LONG_MARKED_ANSWER, null, 7) })
      expect(wrapper.findComponent(EssayAnswerMarkup).exists()).toBe(false)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(false)
      expect(wrapper.find(q('answer-text')).classes()).toContain('is-clamped')
    })
  })

  describe('學生作答修改標記的進度（answer_edits_status）', () => {
    const FIRST_LINE = '新公共管理強調效率。'
    const ANSWER_TEXT = `${FIRST_LINE}\n其餘不贅述。`
    const LONG_ANSWER = [FIRST_LINE, ...Array.from({ length: 7 }, (_, i) => `第${i + 2}行`)].join(
      '\n',
    )
    const EDIT: EssayAnswerEdit = {
      type: 'rewrite',
      start: 5,
      length: 2,
      quote: '強調',
      text: '著重',
      reason: '用詞更精確',
    }
    const PENDING_TEXT = 'AI 正在標記修改建議…'
    const FAILED_TEXT = '這次沒能產生修改標記'

    const withStatus = (
      answer: string,
      status: string | undefined,
      edits?: unknown,
      id = 5,
    ): EssaySubmissionDetail => {
      const detail = makeDetail({ id, answer_text: answer })
      const report = detail.report as unknown as Record<string, unknown>
      if (status !== undefined) report.answer_edits_status = status
      if (edits !== undefined) report.answer_edits = edits
      return detail
    }

    const noStateLines = () => {
      expect(wrapper.find(q('markup-pending')).exists()).toBe(false)
      expect(wrapper.find(q('markup-failed')).exists()).toBe(false)
      expect(wrapper.text()).not.toContain(PENDING_TEXT)
      expect(wrapper.text()).not.toContain(FAILED_TEXT)
    }

    const plainAnswerShown = (answer: string) => {
      expect(wrapper.findComponent(EssayAnswerMarkup).exists()).toBe(false)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(false)
      expect(wrapper.find(q('markup-mark')).exists()).toBe(false)
      expect(wrapper.find(q('markup-marker')).exists()).toBe(false)
      expect(wrapper.find(q('markup-reasons')).exists()).toBe(false)
      expect(wrapper.find(q('answer-text')).text()).toBe(answer)
    }

    it('pending：role="status" 的「AI 正在標記修改建議…」，附裝飾用轉圈圖示', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'pending'))
      const line = wrapper.find(q('markup-pending'))
      expect(line.exists()).toBe(true)
      expect(wrapper.findAll(q('markup-pending'))).toHaveLength(1)
      expect(line.attributes('role')).toBe('status')
      expect(line.text()).toBe(PENDING_TEXT)
      const spinner = line.find('i.pi-spinner')
      expect(spinner.exists()).toBe(true)
      expect(spinner.classes()).toContain('pi-spin')
      expect(spinner.attributes('aria-hidden')).toBe('true')
      expect(wrapper.find(q('markup-failed')).exists()).toBe(false)
    })

    it('pending：仍顯示純文字作答，狀態行在作答上方，沒有修改標記', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'pending'))
      plainAnswerShown(ANSWER_TEXT)
      const follows =
        wrapper.find(q('markup-pending')).element.compareDocumentPosition(el('answer-text')) &
        Node.DOCUMENT_POSITION_FOLLOWING
      expect(follows, '狀態行應在作答文字之前').toBeTruthy()
      // 狀態行在學生作答卡片內
      expect(wrapper.find(q('report-answer')).find(q('markup-pending')).exists()).toBe(true)
      // 字數徽章照舊
      expect(wrapper.find(q('answer-count')).text()).toBe(
        `約 ${Array.from(ANSWER_TEXT).length} 字`,
      )
    })

    it('pending：長作答照原本規則截斷，可展開', async () => {
      await mountReport(withStatus(LONG_ANSWER, 'pending'))
      expect(wrapper.find(q('markup-pending')).exists()).toBe(true)
      expect(wrapper.find(q('answer-text')).classes()).toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).text()).toContain('展開全文')
    })

    it('pending：作答裡的 HTML 仍只是文字', async () => {
      await mountReport(withStatus('甲<b>乙</b>', 'pending'))
      const text = wrapper.find(q('answer-text'))
      expect(text.text()).toBe('甲<b>乙</b>')
      expect(text.find('b').exists()).toBe(false)
    })

    it('failed：淡色「這次沒能產生修改標記」與純文字作答，沒有轉圈狀態行', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'failed'))
      const line = wrapper.find(q('markup-failed'))
      expect(line.exists()).toBe(true)
      expect(wrapper.findAll(q('markup-failed'))).toHaveLength(1)
      expect(line.text()).toBe(FAILED_TEXT)
      expect(line.attributes('role')).not.toBe('status')
      expect(line.find('.pi-spinner').exists()).toBe(false)
      expect(wrapper.find(q('markup-pending')).exists()).toBe(false)
      plainAnswerShown(ANSWER_TEXT)
      const follows =
        line.element.compareDocumentPosition(el('answer-text')) & Node.DOCUMENT_POSITION_FOLLOWING
      expect(follows, '狀態行應在作答文字之前').toBeTruthy()
    })

    it('done 且有有效修改：顯示修改標記，沒有任何狀態行', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'done', [EDIT]))
      const comp = wrapper.findComponent(EssayAnswerMarkup)
      expect(comp.exists()).toBe(true)
      expect(comp.props('markup')).toEqual(buildAnswerSegments(ANSWER_TEXT, [EDIT]))
      expect(wrapper.findAll(q('markup-mark'))).toHaveLength(1)
      expect(wrapper.find(q('markup-legend')).exists()).toBe(true)
      expect(wrapper.find(q('answer-text')).exists()).toBe(false)
      noStateLines()
    })

    it('done 但 answer_edits 是空陣列：純文字，沒有說明也沒有狀態行', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'done', []))
      plainAnswerShown(ANSWER_TEXT)
      noStateLines()
    })

    it('done 但缺 answer_edits：純文字，沒有狀態行', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'done'))
      plainAnswerShown(ANSWER_TEXT)
      noStateLines()
    })

    it('done 但修改全部對不上作答：純文字，沒有狀態行', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'done', [{ ...EDIT, start: 0 }]))
      plainAnswerShown(ANSWER_TEXT)
      noStateLines()
    })

    it('沒有 answer_edits_status（舊報告、功能關閉）：與現狀相同，沒有狀態行', async () => {
      const detail = withStatus(LONG_ANSWER, undefined)
      expect('answer_edits_status' in detail.report!).toBe(false)
      await mountReport(detail)
      plainAnswerShown(LONG_ANSWER)
      noStateLines()
      expect(wrapper.find(q('answer-text')).classes()).toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).text()).toContain('展開全文')
    })

    it('沒有 answer_edits_status 但有有效修改：照現狀顯示修改標記', async () => {
      await mountReport(withStatus(ANSWER_TEXT, undefined, [EDIT]))
      expect(wrapper.findComponent(EssayAnswerMarkup).exists()).toBe(true)
      noStateLines()
    })

    it('同一個 id 的 props 從 pending 換成 done：切到修改標記，狀態行消失，停在「AI 修改」', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'pending', undefined, 5))
      expect(wrapper.find(q('markup-pending')).exists()).toBe(true)
      expect(wrapper.findComponent(EssayAnswerMarkup).exists()).toBe(false)

      await wrapper.setProps({ detail: withStatus(ANSWER_TEXT, 'done', [EDIT], 5) })

      noStateLines()
      expect(wrapper.find(q('answer-text')).exists()).toBe(false)
      const comp = wrapper.findComponent(EssayAnswerMarkup)
      expect(comp.exists()).toBe(true)
      expect(comp.props('markup')).toEqual(buildAnswerSegments(ANSWER_TEXT, [EDIT]))
      expect(wrapper.find(q('markup-legend')).exists()).toBe(true)
      expect(wrapper.findAll(q('markup-mark'))).toHaveLength(1)
      expect(wrapper.find(q('markup-tab-marked')).attributes('aria-pressed')).toBe('true')
      expect(wrapper.find(q('markup-tab-original')).attributes('aria-pressed')).toBe('false')
    })

    it('同一個 id 的 props 從 pending 換成 failed：換成「這次沒能產生修改標記」', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'pending', undefined, 5))
      await wrapper.setProps({ detail: withStatus(ANSWER_TEXT, 'failed', undefined, 5) })
      expect(wrapper.find(q('markup-pending')).exists()).toBe(false)
      expect(wrapper.find(q('markup-failed')).text()).toBe(FAILED_TEXT)
      plainAnswerShown(ANSWER_TEXT)
    })

    it('換成另一筆 pending 的作答：只有一行狀態，作答文字更新', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'pending', undefined, 5))
      await wrapper.setProps({ detail: withStatus('另一份作答', 'pending', undefined, 6) })
      expect(wrapper.findAll(q('markup-pending'))).toHaveLength(1)
      expect(wrapper.find(q('answer-text')).text()).toBe('另一份作答')
    })

    it('狀態文字是固定字串，不經 renderSafeMarkdown', async () => {
      await mountReport(withStatus(ANSWER_TEXT, 'pending'))
      expect(render.mock.calls.some((c) => String(c[0]).includes('標記修改建議'))).toBe(false)
      expect(wrapper.find(q('markup-pending')).find('.md-sentinel').exists()).toBe(false)
    })
  })

  describe('各面向評分分析', () => {
    it('每個規準一張卡片，依原順序，顯示編號與說明', async () => {
      await mountReport()
      const cards = wrapper.findAll(q('criterion-card'))
      expect(cards).toHaveLength(4)
      const expected = [
        ['A', '規準說明甲'],
        ['B', '規準說明乙'],
        ['C', '規準說明丙'],
        ['D', '規準說明丁'],
      ]
      cards.forEach((card, i) => {
        expect(card.text()).toContain(expected[i]![0])
        expect(card.text()).toContain(expected[i]![1])
      })
    })

    it('分數文字為「score / max_points」', async () => {
      await mountReport()
      const scores = wrapper.findAll(q('criterion-score')).map((s) => s.text())
      expect(scores).toEqual(['8 / 15', '10 / 10', '9 / 15', '12 / 15'])
    })

    it('進度條寬度為 round(score / max_points * 100)%，色調依 scoreTone', async () => {
      await mountReport()
      const bars = wrapper.findAll(q('criterion-bar'))
      expect(bars).toHaveLength(4)
      const expected = [
        { width: '53%', tone: 'low' }, // 8/15 = 0.533
        { width: '100%', tone: 'good' }, // 10/10
        { width: '60%', tone: 'mid' }, // 9/15 = 0.6 剛好是 mid 門檻
        { width: '80%', tone: 'good' }, // 12/15 = 0.8 剛好是 good 門檻
      ]
      bars.forEach((bar, i) => {
        // 容許 data-testid 放在軌道或填色元素上：在自身與子孫中找帶 width 的那個
        const nodes = [bar.element, ...Array.from(bar.element.querySelectorAll('*'))] as HTMLElement[]
        const fill = nodes.find((n) => n.style.width !== '')
        expect(fill, `第 ${i + 1} 條應有 style width`).toBeTruthy()
        expect(fill!.style.width).toBe(expected[i]!.width)
        const toneClasses = nodes.flatMap((n) => Array.from(n.classList)).filter((c) => c.startsWith('tone-'))
        expect(toneClasses).toEqual([`tone-${expected[i]!.tone}`])
      })
    })

    it('零分的進度條寬度為 0%', async () => {
      const detail = makeDetail()
      detail.report!.criteria_scores = [
        { criterion_no: 'A', description: '零分規準', max_points: 10, score: 0, comment: '無' },
      ]
      await mountReport(detail)
      const bar = wrapper.find(q('criterion-bar'))
      const nodes = [bar.element, ...Array.from(bar.element.querySelectorAll('*'))] as HTMLElement[]
      expect(nodes.find((n) => n.style.width !== '')?.style.width).toBe('0%')
      expect(wrapper.find(q('criterion-score')).text()).toBe('0 / 10')
    })

    it('評語預設收合（內容仍在 DOM），各卡片獨立切換', async () => {
      await mountReport()
      const comments = () => wrapper.findAll(q('criterion-comment'))
      const toggles = () => wrapper.findAll(q('criterion-toggle'))
      expect(comments()).toHaveLength(4)
      expect(toggles()).toHaveLength(4)
      comments().forEach((c) => expect(c.classes()).toContain('is-collapsed'))
      toggles().forEach((t) => {
        expect(t.attributes('aria-expanded')).toBe('false')
        expect(t.text()).toContain('看評語')
      })
      // 評語是純文字，且收合時仍在 DOM
      expect(comments()[0]!.text()).toBe('評語甲<u>底線</u>')
      expect(comments()[0]!.find('u').exists()).toBe(false)

      await toggles()[1]!.trigger('click')
      expect(comments()[1]!.classes()).not.toContain('is-collapsed')
      expect(toggles()[1]!.attributes('aria-expanded')).toBe('true')
      expect(toggles()[1]!.text()).toContain('收合')
      // 其他卡片不受影響
      for (const i of [0, 2, 3]) {
        expect(comments()[i]!.classes(), `卡片 ${i}`).toContain('is-collapsed')
        expect(toggles()[i]!.attributes('aria-expanded')).toBe('false')
      }

      await toggles()[1]!.trigger('click')
      expect(comments()[1]!.classes()).toContain('is-collapsed')
      expect(toggles()[1]!.attributes('aria-expanded')).toBe('false')
      expect(toggles()[1]!.text()).toContain('看評語')
    })

    it('規準與評語不經 renderSafeMarkdown', async () => {
      await mountReport()
      expect(wrapper.find(q('report-criteria')).find('.md-sentinel').exists()).toBe(false)
    })

    it('規準為空陣列時段落仍在，沒有卡片，不拋錯', async () => {
      const detail = makeDetail()
      detail.report!.criteria_scores = []
      await mountReport(detail)
      expect(wrapper.find(q('report-criteria')).exists()).toBe(true)
      expect(wrapper.findAll(q('criterion-card'))).toHaveLength(0)
    })
  })

  describe('優點、待改進、綜合建議、延伸提問', () => {
    it('優點與待改進各自顯示全部項目，且為純文字', async () => {
      const detail = makeDetail()
      detail.report!.strengths = ['優點<b>甲</b>', '優點乙']
      await mountReport(detail)
      const strengths = wrapper.find(q('report-strengths'))
      for (const t of ['優點<b>甲</b>', '優點乙']) expect(strengths.text()).toContain(t)
      expect(strengths.find('b').exists()).toBe(false)
      const improvements = wrapper.find(q('report-improvements'))
      for (const t of ['改進甲', '改進乙', '改進丙']) expect(improvements.text()).toContain(t)
      // 兩區互不混入對方的項目
      expect(strengths.text()).not.toContain('改進甲')
      expect(improvements.text()).not.toContain('優點乙')
    })

    it('項目依原順序顯示', async () => {
      await mountReport()
      const text = wrapper.find(q('report-improvements')).text()
      expect(text.indexOf('改進甲')).toBeLessThan(text.indexOf('改進乙'))
      expect(text.indexOf('改進乙')).toBeLessThan(text.indexOf('改進丙'))
    })

    it('AI 綜合建議顯示每一則具體建議', async () => {
      await mountReport()
      const section = wrapper.find(q('report-suggestions'))
      expect(section.text()).toContain('建議甲')
      expect(section.text()).toContain('建議乙')
      expect(section.find('.md-sentinel').exists()).toBe(false)
    })

    it('延伸提問只顯示題目文字，參考解答不在此區', async () => {
      await mountReport()
      const section = wrapper.find(q('report-extension'))
      expect(section.text()).toContain('延伸題目內容<em>強調</em>')
      expect(section.find('em').exists()).toBe(false)
      expect(section.text()).not.toContain('EXTANS')
      expect(section.find('.md-sentinel').exists()).toBe(false)
    })

    it('空陣列時不拋錯，區塊仍在', async () => {
      const detail = makeDetail()
      detail.report!.strengths = []
      detail.report!.improvements = []
      detail.report!.concrete_suggestions = []
      await mountReport(detail)
      for (const id of ['report-strengths', 'report-improvements', 'report-suggestions']) {
        expect(wrapper.find(q(id)).exists(), id).toBe(true)
      }
    })
  })

  describe('完整分析', () => {
    it('預設收合，內容仍在 DOM，依序為四個部分', async () => {
      await mountReport()
      const toggle = wrapper.find(q('full-toggle'))
      const body = wrapper.find(q('full-body'))
      expect(toggle.attributes('aria-expanded')).toBe('false')
      expect(toggle.text()).toContain('展開')
      expect(body.classes()).toContain('is-collapsed')

      const ids = ['full-solution', 'full-structure', 'full-strategies', 'full-extension-answer']
      const nodes = ids.map((id) => {
        const found = body.findAll(q(id))
        expect(found, id).toHaveLength(1)
        return found[0]!.element
      })
      for (let i = 1; i < nodes.length; i++) {
        expect(
          nodes[i - 1]!.compareDocumentPosition(nodes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
          `${ids[i]} 應在 ${ids[i - 1]} 之後`,
        ).toBeTruthy()
      }
    })

    it('四個部分的內容：解題分析與參考解答走 Markdown，結構分析與高分策略為文字', async () => {
      await mountReport()
      expect(wrapper.find(q('full-solution')).find('.md-sentinel').text()).toBe(
        'MD[SOLUTION 分（一）定義]',
      )
      expect(wrapper.find(q('full-extension-answer')).find('.md-sentinel').text()).toBe(
        'MD[EXTANS 參考解答]',
      )
      const structure = wrapper.find(q('full-structure'))
      expect(structure.text()).toContain('結構分析內容<s>刪除</s>')
      expect(structure.find('s').exists()).toBe(false)
      const strategies = wrapper.find(q('full-strategies'))
      expect(strategies.text()).toContain('策略甲')
      expect(strategies.text()).toContain('策略乙')
      expect(strategies.find('.md-sentinel').exists()).toBe(false)
      const full = wrapper.find(q('report-full')).text()
      for (const title of ['AI 解題分析', '結構分析', '高分策略', '延伸問題參考解答']) {
        expect(full).toContain(title)
      }
    })

    it('點標頭按鈕可展開，再點收合', async () => {
      await mountReport()
      await wrapper.find(q('full-toggle')).trigger('click')
      expect(wrapper.find(q('full-body')).classes()).not.toContain('is-collapsed')
      expect(wrapper.find(q('full-toggle')).attributes('aria-expanded')).toBe('true')
      expect(wrapper.find(q('full-toggle')).text()).toContain('收合')

      await wrapper.find(q('full-toggle')).trigger('click')
      expect(wrapper.find(q('full-body')).classes()).toContain('is-collapsed')
      expect(wrapper.find(q('full-toggle')).attributes('aria-expanded')).toBe('false')
      expect(wrapper.find(q('full-toggle')).text()).toContain('展開')
    })

    it('展開完整分析不影響評語與作答的收合狀態', async () => {
      await mountReport()
      await wrapper.find(q('full-toggle')).trigger('click')
      wrapper
        .findAll(q('criterion-comment'))
        .forEach((c) => expect(c.classes()).toContain('is-collapsed'))
    })
  })

  describe('換成另一筆作答', () => {
    it('detail.id 改變時，作答、評語、完整分析都回到收合狀態', async () => {
      const longAnswer = Array.from({ length: 8 }, (_, i) => `第${i + 1}行`).join('\n')
      await mountReport(makeDetail({ id: 5, answer_text: longAnswer }))

      await wrapper.find(q('answer-toggle')).trigger('click')
      await wrapper.findAll(q('criterion-toggle'))[1]!.trigger('click')
      await wrapper.find(q('full-toggle')).trigger('click')
      expect(wrapper.find(q('answer-text')).classes()).not.toContain('is-clamped')
      expect(wrapper.findAll(q('criterion-comment'))[1]!.classes()).not.toContain('is-collapsed')
      expect(wrapper.find(q('full-body')).classes()).not.toContain('is-collapsed')

      await wrapper.setProps({ detail: makeDetail({ id: 6, answer_text: longAnswer }) })

      expect(wrapper.find(q('answer-text')).classes()).toContain('is-clamped')
      expect(wrapper.find(q('answer-toggle')).attributes('aria-expanded')).toBe('false')
      const comments = wrapper.findAll(q('criterion-comment'))
      const toggles = wrapper.findAll(q('criterion-toggle'))
      expect(comments).toHaveLength(4)
      comments.forEach((c, i) => expect(c.classes(), `評語 ${i}`).toContain('is-collapsed'))
      toggles.forEach((t, i) => expect(t.attributes('aria-expanded'), `按鈕 ${i}`).toBe('false'))
      expect(wrapper.find(q('full-body')).classes()).toContain('is-collapsed')
      expect(wrapper.find(q('full-toggle')).attributes('aria-expanded')).toBe('false')
    })
  })

  describe('消毒接線（不變式）', () => {
    it('renderSafeMarkdown 只收到 question_text、solution_analysis、extension_answer', async () => {
      await mountReport()
      // 展開所有可展開處，確認互動後重新渲染也不會多送字串
      for (const t of wrapper.findAll(q('criterion-toggle'))) await t.trigger('click')
      await wrapper.find(q('full-toggle')).trigger('click')
      const inputs = [...new Set(render.mock.calls.map((c) => c[0]))].sort()
      expect(inputs).toEqual(
        ['EXTANS 參考解答', 'QTEXT 請論述新公共管理', 'SOLUTION 分（一）定義'].sort(),
      )
    })

    it('其餘所有字串都不會被當成 HTML 解析成元素', async () => {
      await mountReport()
      for (const tag of ['b', 'i', 'u', 's', 'em', 'img']) {
        const found = wrapper
          .findAll(tag)
          .filter((n) => !n.element.closest('.md-sentinel') && n.text() !== '')
        expect(found, `<${tag}>`).toHaveLength(0)
      }
      expect(wrapper.find('img').exists()).toBe(false)
    })
  })
})
