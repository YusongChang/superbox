import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import EssayReport from '~/components/essay/EssayReport.vue'
import type { EssaySubmissionDetail } from '~/types/essay'

// 接線測試：happy-dom 下 DOMPurify 無法真正消毒，所以把 renderSafeMarkdown 換成哨兵，
// 只驗證「只有題目、解題分析、參考解答經過它，其餘字串一律以文字插值顯示」
const { render } = vi.hoisted(() => ({
  render: vi.fn((c: string) => `<p class="md-sentinel">MD[${c}]</p>`),
}))
vi.mock('~/utils/safeMarkdown', () => ({ renderSafeMarkdown: render }))

const q = (id: string) => `[data-testid="${id}"]`

const SECTION_IDS = [
  'report-basic',
  'report-answer',
  'report-score',
  'report-criteria',
  'report-solution',
  'report-analysis',
  'report-advice',
  'report-extension',
  'report-footer',
] as const

const DISCLAIMER =
  '本網站的AI申論批閱工具旨在為您的學習提供一個啟發性的參考方向，幫助您審視答題思路，快速掌握作答優勢與不足之處。AI可能會有不盡完美之處，僅能有效輔助您進行自我評估與調整。若需更權威的見解，請向專業老師求證以獲得更全面的解答。'

// 學生作答與 AI 欄位都帶 HTML，用來確認它們只會被當成文字
const ANSWER = '第一段<b>粗體作答</b>\n第二段<img src=x onerror="window.__xss=1">'
const SCORE_REASON = '給分原因<i>斜體原因</i>'

const makeDetail = (overrides: Partial<EssaySubmissionDetail> = {}): EssaySubmissionDetail => ({
  id: 5,
  created_at: '2026-10-24 09:00:00',
  subject_name: '行政學',
  exam_title: '115年 高考(三級) 行政學｜模擬試題｜2026-10-23',
  question_no: '第二題',
  status: 'done',
  total_score: 23,
  max_score: 25,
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
    ],
    score_reason: SCORE_REASON,
    solution_analysis: 'SOLUTION 分（一）定義',
    structure_analysis: '結構分析內容<s>刪除</s>',
    strengths: ['優點甲', '優點乙'],
    improvements: ['改進甲', '改進乙', '改進丙'],
    high_score_strategies: ['策略甲'],
    concrete_suggestions: ['建議甲', '建議乙'],
    extension_question: '延伸題目內容<em>強調</em>',
    extension_answer: 'EXTANS 參考解答',
  },
  ...overrides,
})

describe('EssayReport', () => {
  let wrapper: VueWrapper

  const mountReport = (detail: EssaySubmissionDetail = makeDetail()) => {
    wrapper = mount(EssayReport, { props: { detail }, attachTo: document.body })
    return wrapper
  }

  beforeEach(() => {
    render.mockClear()
  })

  afterEach(() => {
    wrapper?.unmount()
    document.body.innerHTML = ''
  })

  describe('段落結構', () => {
    it('九個 data-testid 段落都存在，且依序排列', () => {
      mountReport()
      const els = SECTION_IDS.map((id) => {
        const found = wrapper.findAll(q(id))
        expect(found, id).toHaveLength(1)
        return found[0]!.element
      })
      for (let i = 1; i < els.length; i++) {
        const follows = els[i - 1]!.compareDocumentPosition(els[i]!) & Node.DOCUMENT_POSITION_FOLLOWING
        expect(follows, `${SECTION_IDS[i]} 應在 ${SECTION_IDS[i - 1]} 之後`).toBeTruthy()
      }
    })

    it('各段落的標題文字', () => {
      mountReport()
      const titles: Record<(typeof SECTION_IDS)[number], string> = {
        'report-basic': '基本資訊',
        'report-answer': '學生作答',
        'report-score': 'AI 批改結果',
        'report-criteria': '各規準得分',
        'report-solution': 'AI解題分析',
        'report-analysis': '學生作答分析',
        'report-advice': '最佳化AI建議',
        'report-extension': '延伸問題',
        'report-footer': '',
      }
      for (const id of SECTION_IDS) {
        expect(wrapper.find(q(id)).text(), id).toContain(titles[id])
      }
    })
  })

  describe('基本資訊', () => {
    it('顯示科目、試卷、題號，以及經 renderSafeMarkdown 的題目內容', () => {
      mountReport()
      const basic = wrapper.find(q('report-basic'))
      expect(basic.text()).toContain('行政學')
      expect(basic.text()).toContain('115年 高考(三級) 行政學｜模擬試題｜2026-10-23')
      expect(basic.text()).toContain('第二題')
      expect(basic.text()).toContain('題目內容')
      expect(basic.find('.md-sentinel').exists()).toBe(true)
      expect(basic.find('.md-sentinel').text()).toBe('MD[QTEXT 請論述新公共管理]')
      expect(render).toHaveBeenCalledWith('QTEXT 請論述新公共管理')
    })
  })

  describe('學生作答', () => {
    it('作答以純文字顯示：HTML 不會變成元素，也不經 renderSafeMarkdown', () => {
      mountReport()
      const section = wrapper.find(q('report-answer'))
      expect(section.text()).toContain('第一段<b>粗體作答</b>')
      expect(section.find('b').exists()).toBe(false)
      expect(section.find('img').exists()).toBe(false)
      expect(section.find('.md-sentinel').exists()).toBe(false)
      expect(render.mock.calls.some((c) => c[0] === ANSWER)).toBe(false)
    })

    it('作答中的換行字元原樣保留在文字節點（版面由 pre-wrap 處理）', () => {
      mountReport()
      const html = wrapper.find(q('report-answer')).element.textContent ?? ''
      expect(html).toContain('第二段')
      expect(html).toContain('粗體作答</b>\n第二段')
    })
  })

  describe('AI 批改結果', () => {
    it('顯示「total / max」分數與給分原因，給分原因以文字顯示', () => {
      mountReport()
      const section = wrapper.find(q('report-score'))
      expect(section.text()).toContain('23 / 25')
      expect(section.text()).toContain(SCORE_REASON)
      expect(section.find('i').exists()).toBe(false)
      expect(section.find('.md-sentinel').exists()).toBe(false)
      expect(render.mock.calls.some((c) => c[0] === SCORE_REASON)).toBe(false)
    })

    it('滿分與零分邊界照實顯示', () => {
      mountReport(makeDetail({ total_score: 0, max_score: 25 }))
      expect(wrapper.find(q('report-score')).text()).toContain('0 / 25')
      wrapper.unmount()
      mountReport(makeDetail({ total_score: 25, max_score: 25 }))
      expect(wrapper.find(q('report-score')).text()).toContain('25 / 25')
    })
  })

  describe('各規準得分', () => {
    it('表格欄位為「規準」「說明」「得分」「評語」', () => {
      mountReport()
      const heads = wrapper.findAll(`${q('report-criteria')} th`).map((th) => th.text())
      expect(heads).toEqual(['規準', '說明', '得分', '評語'])
    })

    it('每個規準一列，得分顯示「score / max_points」', () => {
      mountReport()
      const rows = wrapper.findAll(`${q('report-criteria')} tbody tr`)
      expect(rows).toHaveLength(2)
      expect(rows[0]!.text()).toContain('8 / 15')
      expect(rows[0]!.text()).toContain('規準說明甲')
      expect(rows[0]!.text()).toContain('評語甲<u>底線</u>')
      expect(rows[1]!.text()).toContain('10 / 10')
      expect(rows[1]!.text()).toContain('規準說明乙')
      expect(rows[1]!.text()).toContain('評語乙')
    })

    it('規準說明與評語以文字顯示，不經 renderSafeMarkdown', () => {
      mountReport()
      const section = wrapper.find(q('report-criteria'))
      expect(section.find('u').exists()).toBe(false)
      expect(section.find('.md-sentinel').exists()).toBe(false)
    })

    it('規準為空陣列時仍渲染表頭與段落，不拋錯', () => {
      const detail = makeDetail()
      detail.report!.criteria_scores = []
      mountReport(detail)
      expect(wrapper.find(q('report-criteria')).exists()).toBe(true)
      expect(wrapper.findAll(`${q('report-criteria')} tbody tr`)).toHaveLength(0)
    })
  })

  describe('AI解題分析', () => {
    it('solution_analysis 經 renderSafeMarkdown，輸出放在該段落內', () => {
      mountReport()
      const section = wrapper.find(q('report-solution'))
      expect(render).toHaveBeenCalledWith('SOLUTION 分（一）定義')
      expect(section.find('.md-sentinel').text()).toBe('MD[SOLUTION 分（一）定義]')
    })
  })

  describe('學生作答分析', () => {
    it('結構分析為文字，優點與需要改進各為清單', () => {
      mountReport()
      const section = wrapper.find(q('report-analysis'))
      expect(section.text()).toContain('結構分析')
      expect(section.text()).toContain('結構分析內容<s>刪除</s>')
      expect(section.find('s').exists()).toBe(false)
      expect(section.text()).toContain('優點')
      expect(section.text()).toContain('需要改進')
      const items = section.findAll('li').map((li) => li.text())
      expect(items).toEqual(['優點甲', '優點乙', '改進甲', '改進乙', '改進丙'])
      expect(section.find('.md-sentinel').exists()).toBe(false)
    })
  })

  describe('最佳化AI建議', () => {
    it('高分策略與具體建議各為清單，不經 renderSafeMarkdown', () => {
      mountReport()
      const section = wrapper.find(q('report-advice'))
      expect(section.text()).toContain('高分策略')
      expect(section.text()).toContain('具體建議')
      const items = section.findAll('li').map((li) => li.text())
      expect(items).toEqual(['策略甲', '建議甲', '建議乙'])
      expect(section.find('.md-sentinel').exists()).toBe(false)
    })
  })

  describe('延伸問題', () => {
    it('延伸題目為文字，參考解答經 renderSafeMarkdown', () => {
      mountReport()
      const section = wrapper.find(q('report-extension'))
      expect(section.text()).toContain('延伸題目')
      expect(section.text()).toContain('延伸題目內容<em>強調</em>')
      expect(section.find('em').exists()).toBe(false)
      expect(section.text()).toContain('參考解答')
      const sentinels = section.findAll('.md-sentinel')
      expect(sentinels).toHaveLength(1)
      expect(sentinels[0]!.text()).toBe('MD[EXTANS 參考解答]')
    })
  })

  describe('頁尾', () => {
    it('含免責文字與「報告生成時間：{graded_at}」', () => {
      mountReport()
      const footer = wrapper.find(q('report-footer'))
      expect(footer.text()).toContain(DISCLAIMER)
      expect(footer.text()).toContain('報告生成時間')
      expect(footer.text()).toContain('2026-10-24 09:03:21')
    })
  })

  describe('消毒接線（不變式）', () => {
    it('renderSafeMarkdown 只收到 question_text、solution_analysis、extension_answer 三個字串', () => {
      mountReport()
      const inputs = render.mock.calls.map((c) => c[0]).sort()
      expect(inputs).toEqual(
        ['EXTANS 參考解答', 'QTEXT 請論述新公共管理', 'SOLUTION 分（一）定義'].sort(),
      )
    })

    it('其餘所有字串都不會被當成 HTML 解析成元素', () => {
      mountReport()
      for (const tag of ['b', 'i', 'u', 's', 'em', 'img']) {
        const found = wrapper
          .findAll(tag)
          .filter((el) => !el.element.closest('.md-sentinel'))
        expect(found, `<${tag}>`).toHaveLength(0)
      }
    })
  })
})
