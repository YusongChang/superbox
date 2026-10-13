import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { shallowMount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import WatchHistoryTab from '~/components/student-area/WatchHistoryTab.vue'

// Mock useBackendApi：/play-record/list 回傳由各測試決定
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

// getNames 可由各測試覆寫 (預設為「未過期」)；beforeEach 會還原預設值
const DEFAULT_NAMES = { courseName: '高中英文 第一冊', lesson: '第1堂', is_expire: 0 }
const { mockGetNames } = vi.hoisted(() => ({ mockGetNames: vi.fn() }))
vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: mockGetNames,
    isSyncing: { value: false },
    getSubjectStringsByKeyword: () => []
  })
}))

const makeRecord = (id: number, courseSeq: number, videoName: string) => ({
  id,
  subject_string: `SUB-${String(courseSeq)}`,
  course_seq: courseSeq,
  video_name: videoName,
  course_name: '高中英文 第一冊',
  total_length: 100,
  now_length: 10,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z'
})

const RECORD_A = makeRecord(1, 1001, 'VID_A')
const RECORD_B = makeRecord(2, 1002, 'VID_B')

// shallowMount 預設不渲染 slot，這裡讓 Card 的 #content 能實際渲染出來 (class 由 Vue 自動穿透到根節點)
const CardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () => h('div', { class: 'card-stub' }, slots.content?.())
  }
})
// Button stub 保留 label 文字，class 由 Vue 自動穿透，讓 .continue-btn 選擇器可用
const ButtonStub = defineComponent({
  name: 'Button',
  props: { label: String, icon: String },
  setup(props) {
    return () => h('button', props.label)
  }
})

describe('WatchHistoryTab - 過期科目不顯示「繼續觀看」按鈕', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    mockGetNames.mockReset()
    mockGetNames.mockReturnValue(DEFAULT_NAMES)
    mockPost.mockReset()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrappers = []
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  /** 掛載並載入觀看紀錄 */
  const mountWith = async (records: Array<ReturnType<typeof makeRecord>>) => {
    mockPost.mockImplementation(() =>
      Promise.resolve({ data: { error_code: 0, data: records } }))
    const wrapper = shallowMount(WatchHistoryTab, {
      global: { stubs: { Card: CardStub, Button: ButtonStub } }
    })
    wrappers.push(wrapper)
    await flushPromises()
    expect(mockPost).toHaveBeenCalledWith('/play-record/list', expect.anything())
    return wrapper
  }

  /** 讓畫面依目前 getNames 的回傳值重新渲染 (mock 不是響應式的) */
  const rerender = async (wrapper: VueWrapper) => {
    wrapper.vm.$forceUpdate()
    await flushPromises()
  }

  it('未過期 (is_expire: 0)：「繼續觀看」按鈕存在，卡片沒有 is-expired', async () => {
    const wrapper = await mountWith([RECORD_A])

    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.continue-btn').exists()).toBe(true)
    expect(wrapper.find('.is-expired').exists()).toBe(false)
  })

  it('已過期 (is_expire: 1)：卡片仍渲染且帶有 is-expired，但沒有「繼續觀看」按鈕', async () => {
    mockGetNames.mockReturnValue({ ...DEFAULT_NAMES, is_expire: 1 })
    const wrapper = await mountWith([RECORD_A])

    // 確認卡片本身有渲染出來，避免「整張卡片不存在」造成的假通過
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.is-expired').exists()).toBe(true)
    expect(wrapper.find('.continue-btn').exists()).toBe(false)
  })

  it('getNames 回傳 null (快取查不到)：視同過期，卡片帶有 is-expired，沒有「繼續觀看」按鈕', async () => {
    // 載入時快取仍查得到 (否則該筆會在載入階段就被濾掉)，之後快取查不到
    const wrapper = await mountWith([RECORD_A])
    expect(wrapper.find('.continue-btn').exists()).toBe(true)

    mockGetNames.mockReturnValue(null)
    await rerender(wrapper)

    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.is-expired').exists()).toBe(true)
    expect(wrapper.find('.continue-btn').exists()).toBe(false)
  })

  it('同一份清單混合過期與未過期：只有未過期的那張卡片有「繼續觀看」按鈕', async () => {
    mockGetNames.mockImplementation((courseSeq: number) => ({
      ...DEFAULT_NAMES,
      is_expire: courseSeq === RECORD_A.course_seq ? 1 : 0
    }))
    const wrapper = await mountWith([RECORD_A, RECORD_B])

    const cards = wrapper.findAll('.card-stub')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.classes()).toContain('is-expired')
    expect(cards[0]!.find('.continue-btn').exists()).toBe(false)
    expect(cards[1]!.classes()).not.toContain('is-expired')
    expect(cards[1]!.find('.continue-btn').exists()).toBe(true)
    expect(wrapper.findAll('.continue-btn')).toHaveLength(1)
  })

  it('邊界：名稱資料沒有 is_expire 欄位 (undefined) 不算過期', async () => {
    mockGetNames.mockReturnValue({ courseName: '高中英文 第一冊', lesson: '第1堂' })
    const wrapper = await mountWith([RECORD_A])

    expect(wrapper.find('.is-expired').exists()).toBe(false)
    expect(wrapper.find('.continue-btn').exists()).toBe(true)
  })
})
