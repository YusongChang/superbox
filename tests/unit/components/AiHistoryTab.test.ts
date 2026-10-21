import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AiHistoryTab from '~/components/student-area/AiHistoryTab.vue'

const { api } = vi.hoisted(() => ({ api: { post: vi.fn(), get: vi.fn() } }))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))

vi.mock('~/utils/safeMarkdown', () => ({ renderSafeMarkdown: (c: string) => c }))

// 快取替身：影片名稱表、科目名稱表與關鍵字查詢都可在各測試中調整
const { cacheState } = vi.hoisted(() => ({
  cacheState: {
    videoNames: {} as Record<string, { courseName: string; lesson: string; is_expire: number }>,
    subjectNames: {} as Record<string, string>,
    subjectCodesByKeyword: [] as string[],
    videoConditionsByKeyword: [] as { video_name: string[]; course_seq: number }[],
    // 呼叫次數（用計數器而非 vi.fn，避免 restoreAllMocks 清掉實作）
    subjectNameMapCalls: 0,
    subjectNameCalls: 0,
  },
}))
vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: (courseSeq: number | string, videoName: string) =>
      cacheState.videoNames[`${courseSeq}_${videoName}`] ?? null,
    getSubjectName: (code: string) => {
      cacheState.subjectNameCalls++
      return cacheState.subjectNames[code] ?? null
    },
    getSubjectNameMap: () => {
      cacheState.subjectNameMapCalls++
      return new Map(Object.entries(cacheState.subjectNames))
    },
    getSubjectStringsByKeyword: () => cacheState.subjectCodesByKeyword,
    getCourseSearchConditionsByKeyword: () => cacheState.videoConditionsByKeyword,
    isSyncing: { value: false },
  }),
}))
vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({ getCourseName: () => '' }),
}))

const LIST = '/ai-talk/list'
const HISTORY = '/ai-talk/history'

const SUBJECT_CODE = 'A6B0A6C012D083E905B01' // 21 字元
const SUBJECT_CODE_2 = 'A6B0A6C012D083E905B02'
const VIDEO_KNOWN = { course_seq: 1001, video_name: 'VID_KNOWN' }
const VIDEO_UNKNOWN = { course_seq: 1002, video_name: 'VID_UNKNOWN' }

const subjectRow = (code = SUBJECT_CODE, extra: Record<string, unknown> = {}) => ({
  source: 1,
  video_name: code,
  course_seq: 0,
  last_question_time: '2026-02-01 09:00:00',
  question_count: 3,
  last_question: '科目最後提問',
  ...extra,
})
const videoRow = (
  base: { course_seq: number; video_name: string } = VIDEO_KNOWN,
  extra: Record<string, unknown> = {},
) => ({
  source: 0,
  ...base,
  last_question_time: '2026-01-01 08:30:00',
  question_count: 2,
  last_question: '影片最後提問',
  ...extra,
})

const listOk = (list: unknown[]) => ({
  data: {
    error_code: 0,
    data: { list },
    pagination: { total: list.length, current_page: 1, per_page: 20 },
  },
})
const historyOk = () => ({
  data: {
    error_code: 0,
    data: [{ role_text: 'student', role: 0, context: '歷史問題' }],
    pagination: { total: 1, current_page: 1, per_page: 100 },
  },
})

const listCalls = () => api.post.mock.calls.filter((c) => c[0] === LIST)
const historyCalls = () => api.post.mock.calls.filter((c) => c[0] === HISTORY)

const CardStub = defineComponent({
  name: 'Card',
  setup: (_, { slots }) => () => h('div', { class: 'card-stub' }, slots.content?.()),
})
const ButtonStub = defineComponent({
  name: 'Button',
  props: { label: String },
  setup: (props) => () => h('button', props.label),
})
const DialogStub = defineComponent({
  name: 'Dialog',
  props: { visible: Boolean, header: String },
  setup: (props, { slots }) => () =>
    props.visible ? h('div', { class: 'dialog-stub' }, slots.default?.()) : null,
})
// 依 Column 的 #body 插槽逐列渲染，才看得到表格裡的文字
const DataTableStub = defineComponent({
  name: 'DataTable',
  props: { value: { type: Array, default: () => [] } },
  setup: (props, { slots }) => () => {
    const columns = (slots.default?.() ?? []) as { children?: { body?: (p: unknown) => unknown } }[]
    return h(
      'table',
      (props.value as unknown[]).map((row) =>
        h(
          'tr',
          { class: 'tr-stub' },
          columns.map((col) => h('td', col.children?.body?.({ data: row }) as never)),
        ),
      ),
    )
  },
})
const ColumnStub = defineComponent({ name: 'Column', setup: () => () => null })
const DateRangeFilterStub = defineComponent({ name: 'DateRangeFilter', setup: () => () => h('div') })

describe('AiHistoryTab 混合列表（影片與科目問答）', () => {
  let wrapper: VueWrapper

  const mountTab = async (list: unknown[] = []) => {
    api.post.mockImplementation(async (url: string) => (url === LIST ? listOk(list) : historyOk()))
    setActivePinia(createPinia())
    wrapper = mount(AiHistoryTab, {
      global: {
        stubs: {
          Card: CardStub,
          Button: ButtonStub,
          Dialog: DialogStub,
          DataTable: DataTableStub,
          Column: ColumnStub,
          DateRangeFilter: DateRangeFilterStub,
          Paginator: true,
          ProgressSpinner: true,
          Tag: true,
        },
      },
    })
    await flushPromises()
  }

  /** 第 index 列（表格列與手機卡片合併）呈現的文字 */
  const rowText = (index: number) =>
    [wrapper.findAll('.tr-stub')[index]?.text() ?? '', wrapper.findAll('.card-stub')[index]?.text() ?? ''].join(' ')

  /** 按下第 index 列的詳情按鈕（桌面表格中的按鈕） */
  const openDetail = async (index: number) => {
    await wrapper.findAll('.tr-stub')[index]!.find('.view-btn').trigger('click')
    await flushPromises()
  }

  beforeEach(() => {
    api.post.mockReset()
    cacheState.videoNames = {
      '1001_VID_KNOWN': { courseName: '會計學班', lesson: '第一堂 借貸原理', is_expire: 0 },
    }
    cacheState.subjectNames = { [SUBJECT_CODE]: '會計學;王老師' }
    cacheState.subjectCodesByKeyword = []
    cacheState.videoConditionsByKeyword = []
    cacheState.subjectNameMapCalls = 0
    cacheState.subjectNameCalls = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  describe('列表請求', () => {
    it("POST /ai-talk/list 帶 source: 'all'，並保留分頁欄位", async () => {
      await mountTab([])

      expect(listCalls()).toHaveLength(1)
      expect(listCalls()[0]![1]).toMatchObject({ source: 'all', page: 1, per_page: 20 })
    })

    it('日期篩選後再送出的列表請求仍帶 source: all，並含日期', async () => {
      await mountTab([])
      wrapper.findComponent({ name: 'DateRangeFilter' }).vm.$emit(
        'filter',
        new Date(2026, 0, 5),
        new Date(2026, 0, 20),
        '',
      )
      await flushPromises()

      expect(listCalls()).toHaveLength(2)
      expect(listCalls()[1]![1]).toMatchObject({
        source: 'all',
        start_date: '2026-01-05',
        end_date: '2026-01-20',
      })
    })
  })

  describe('列表呈現', () => {
    it('混合列：科目列標示「科目」、影片列標示「影片」', async () => {
      await mountTab([subjectRow(), videoRow()])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(2)
      expect(rowText(0)).toContain('科目')
      expect(rowText(0)).not.toContain('影片')
      expect(rowText(1)).toContain('影片')
      expect(rowText(1)).not.toContain('科目')
    })

    it('影片列顯示快取中的課堂名稱，科目列顯示科目名稱與最後提問', async () => {
      await mountTab([subjectRow(), videoRow()])

      expect(rowText(0)).toContain('會計學')
      expect(rowText(0)).toContain('科目最後提問')
      expect(rowText(1)).toContain('第一堂 借貸原理')
      expect(rowText(1)).toContain('影片最後提問')
    })

    it('快取查不到的影片列被丟棄，科目列不會被丟棄', async () => {
      await mountTab([videoRow(VIDEO_UNKNOWN), subjectRow(), videoRow()])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(2)
      expect(wrapper.text()).not.toContain('VID_UNKNOWN')
      expect(rowText(0)).toContain('科目')
      expect(rowText(1)).toContain('影片')
    })

    it('即使快取完全沒有該科目的名稱（也沒有任何影片），科目列仍保留', async () => {
      cacheState.videoNames = {}
      cacheState.subjectNames = {}
      await mountTab([subjectRow(), videoRow()])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(1)
      expect(rowText(0)).toContain('科目')
    })

    it('科目名稱查得到時顯示科目名稱；查不到時退回顯示原始代碼', async () => {
      await mountTab([subjectRow(SUBJECT_CODE), subjectRow(SUBJECT_CODE_2)])

      expect(rowText(0)).toContain('會計學')
      expect(rowText(0)).not.toContain(SUBJECT_CODE)
      expect(rowText(1)).toContain(SUBJECT_CODE_2)
    })

    it('同一頁多列科目：每次列表請求只取一次科目名稱表，且不再逐列呼叫 getSubjectName', async () => {
      await mountTab([
        subjectRow(SUBJECT_CODE),
        subjectRow(SUBJECT_CODE),
        subjectRow(SUBJECT_CODE_2),
        videoRow(),
      ])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(4)
      expect(cacheState.subjectNameMapCalls).toBe(1)
      expect(cacheState.subjectNameCalls).toBe(0)
      expect(rowText(0)).toContain('會計學')
      expect(rowText(1)).toContain('會計學')
      expect(rowText(2)).toContain(SUBJECT_CODE_2)
    })

    it('再送一次列表請求（日期篩選）：名稱表每次請求最多取一次', async () => {
      await mountTab([subjectRow(), subjectRow(SUBJECT_CODE_2)])
      wrapper.findComponent({ name: 'DateRangeFilter' }).vm.$emit('filter', null, null, '')
      await flushPromises()

      expect(listCalls()).toHaveLength(2)
      expect(cacheState.subjectNameMapCalls).toBe(2)
      expect(cacheState.subjectNameCalls).toBe(0)
    })

    it('回應只有影片列（沒有 source 1 的列）：不取科目名稱表', async () => {
      await mountTab([videoRow(), videoRow(VIDEO_UNKNOWN)])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(1)
      expect(cacheState.subjectNameMapCalls).toBe(0)
      expect(cacheState.subjectNameCalls).toBe(0)
    })

    it('回應為空或列沒有 source 欄位（舊版後端）：不取科目名稱表', async () => {
      await mountTab([])
      expect(cacheState.subjectNameMapCalls).toBe(0)

      wrapper.unmount()
      const { source: _s, ...legacy } = videoRow()
      await mountTab([legacy])
      expect(cacheState.subjectNameMapCalls).toBe(0)
    })

    it('第一次只有影片列、第二次才有科目列：名稱表只在第二次請求取一次', async () => {
      await mountTab([videoRow()])
      expect(cacheState.subjectNameMapCalls).toBe(0)

      api.post.mockImplementation(async (url: string) =>
        url === LIST ? listOk([subjectRow(), videoRow()]) : historyOk(),
      )
      wrapper.findComponent({ name: 'DateRangeFilter' }).vm.$emit('filter', null, null, '')
      await flushPromises()

      expect(listCalls()).toHaveLength(2)
      expect(cacheState.subjectNameMapCalls).toBe(1)
    })

    it('名稱表沒有該代碼時顯示原始代碼；有的列仍顯示名稱', async () => {
      cacheState.subjectNames = { [SUBJECT_CODE]: '會計學;王老師' }
      await mountTab([subjectRow(SUBJECT_CODE_2), subjectRow(SUBJECT_CODE)])

      expect(rowText(0)).toContain(SUBJECT_CODE_2)
      expect(rowText(1)).toContain('會計學')
      expect(rowText(1)).not.toContain(SUBJECT_CODE)
    })

    it('沒有 source 欄位的列（舊版後端）視為影片：標示「影片」，快取查不到時同樣丟棄', async () => {
      const { source: _a, ...legacyKnown } = videoRow()
      const { source: _b, ...legacyUnknown } = videoRow(VIDEO_UNKNOWN)
      await mountTab([legacyUnknown, legacyKnown])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(1)
      expect(rowText(0)).toContain('影片')
      expect(rowText(0)).not.toContain('科目')
      expect(rowText(0)).toContain('第一堂 借貸原理')
    })

    it('全部是被丟棄的影片列時顯示空狀態', async () => {
      await mountTab([videoRow(VIDEO_UNKNOWN)])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(0)
      expect(wrapper.text()).toContain('此日期範圍內沒有AI問答紀錄')
    })

    it('同一個代碼的科目列與影片列不會互相混淆（各自顯示自己的標籤）', async () => {
      cacheState.videoNames = { [`0_${SUBJECT_CODE}`]: { courseName: 'X', lesson: '同名影片', is_expire: 0 } }
      await mountTab([subjectRow(SUBJECT_CODE), videoRow({ course_seq: 0, video_name: SUBJECT_CODE })])

      expect(wrapper.findAll('.tr-stub')).toHaveLength(2)
      expect(rowText(0)).toContain('科目')
      expect(rowText(1)).toContain('影片')
    })
  })

  describe('詳情請求', () => {
    it('科目列：POST /ai-talk/history，payload 為 { video_name: 代碼, course_seq: 0, source: 1, page, per_page }', async () => {
      await mountTab([subjectRow()])
      await openDetail(0)

      expect(historyCalls()).toHaveLength(1)
      expect(historyCalls()[0]![1]).toEqual({
        video_name: SUBJECT_CODE,
        course_seq: 0,
        source: 1,
        page: 1,
        per_page: 100,
      })
    })

    it('影片列：沿用既有 payload（video_name、course_seq）並加上 source: 0', async () => {
      await mountTab([videoRow()])
      await openDetail(0)

      expect(historyCalls()).toHaveLength(1)
      expect(historyCalls()[0]![1]).toEqual({
        video_name: 'VID_KNOWN',
        course_seq: 1001,
        source: 0,
        page: 1,
        per_page: 100,
      })
    })

    it('沒有 source 欄位的列開啟詳情時也當成影片（source: 0）', async () => {
      const { source: _s, ...legacy } = videoRow()
      await mountTab([legacy])
      await openDetail(0)

      expect(historyCalls()[0]![1]).toMatchObject({ video_name: 'VID_KNOWN', course_seq: 1001, source: 0 })
    })

    it('混合列表中各列開啟詳情，各自送出自己的 payload', async () => {
      await mountTab([subjectRow(), videoRow()])
      await openDetail(1)
      await openDetail(0)

      expect(historyCalls().map((c) => c[1])).toEqual([
        { video_name: 'VID_KNOWN', course_seq: 1001, source: 0, page: 1, per_page: 100 },
        { video_name: SUBJECT_CODE, course_seq: 0, source: 1, page: 1, per_page: 100 },
      ])
    })

    it('詳情回應的對話顯示在對話框內', async () => {
      await mountTab([subjectRow()])
      await openDetail(0)

      expect(wrapper.find('.dialog-stub').text()).toContain('歷史問題')
    })
  })

  describe('關鍵字搜尋', () => {
    const search = async (keyword: string) => {
      wrapper.findComponent({ name: 'DateRangeFilter' }).vm.$emit('filter', null, null, keyword)
      await flushPromises()
    }

    it('關鍵字命中科目時，search_condition 加上 { video_name: 科目代碼們, course_seq: 0 }，並保留影片條件', async () => {
      await mountTab([])
      cacheState.videoConditionsByKeyword = [{ video_name: ['VID_KNOWN'], course_seq: 1001 }]
      cacheState.subjectCodesByKeyword = [SUBJECT_CODE, SUBJECT_CODE_2]
      await search('會計')

      const payload = listCalls()[1]![1] as { search_condition?: unknown[]; source?: string }
      expect(payload.source).toBe('all')
      expect(payload.search_condition).toContainEqual({ video_name: ['VID_KNOWN'], course_seq: 1001 })
      expect(payload.search_condition).toContainEqual({
        video_name: [SUBJECT_CODE, SUBJECT_CODE_2],
        course_seq: 0,
      })
      expect(payload.search_condition).toHaveLength(2)
    })

    it('只有科目命中、沒有影片條件時，search_condition 仍帶科目條件', async () => {
      await mountTab([])
      cacheState.subjectCodesByKeyword = [SUBJECT_CODE]
      await search('會計')

      const payload = listCalls()[1]![1] as { search_condition?: unknown[] }
      expect(payload.search_condition).toEqual([{ video_name: [SUBJECT_CODE], course_seq: 0 }])
    })

    it('科目沒有命中時不加科目條件（只有影片條件）', async () => {
      await mountTab([])
      cacheState.videoConditionsByKeyword = [{ video_name: ['VID_KNOWN'], course_seq: 1001 }]
      await search('借貸')

      const payload = listCalls()[1]![1] as { search_condition?: unknown[] }
      expect(payload.search_condition).toEqual([{ video_name: ['VID_KNOWN'], course_seq: 1001 }])
    })

    it('影片與科目都沒有命中時不送 search_condition', async () => {
      await mountTab([])
      await search('查無此字')

      expect(listCalls()[1]![1]).not.toHaveProperty('search_condition')
    })

    it('沒有關鍵字時不送 search_condition', async () => {
      await mountTab([])
      cacheState.subjectCodesByKeyword = [SUBJECT_CODE]
      await search('')

      expect(listCalls()[1]![1]).not.toHaveProperty('search_condition')
    })
  })
})
