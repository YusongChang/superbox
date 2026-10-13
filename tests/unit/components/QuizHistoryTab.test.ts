import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { shallowMount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import QuizHistoryTab from '~/components/student-area/QuizHistoryTab.vue'
import { useAuthStore } from '~/stores/auth'

const STUDENT_ID = 'S0001'

// Mock useBackendApi：測驗列表 (GET exam-records) 與測驗詳情 (GET exam/results) 由各測試決定
const mockGet = vi.fn()
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ get: mockGet, post: mockPost })
}))

// Mock PrimeVue useToast
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: vi.fn() }) }
})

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

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({ getCourseName: () => '' })
}))

const RECORD = {
  id: 501,
  course_seq: 1001,
  video_name: 'VID_QUIZ_01',
  course_name: '高中英文 第一冊',
  score: 80,
  created_at: '2026-01-01T08:30:00Z'
}

const DETAIL = {
  subject_string: 'SUB-001',
  course_seq: 1001,
  video_name: 'VID_QUIZ_01',
  course_name: '高中英文 第一冊',
  score: 80,
  data: [
    {
      question_id: 1,
      Question: '1 + 1 = ?',
      Student_answer: 'A',
      Options: [
        { id: 'A', text: '2', is_answer: true },
        { id: 'B', text: '3', is_answer: false }
      ]
    }
  ]
}

// 讓 Card 的 #content 能實際渲染出來 (class 由 Vue 自動穿透到根節點)
const CardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () => h('div', { class: 'card-stub' }, slots.content?.())
  }
})
// Button stub 保留 label 文字，class 與 onClick 由 Vue 自動穿透，讓選擇器與 trigger('click') 可用
const ButtonStub = defineComponent({
  name: 'Button',
  props: { label: String, icon: String },
  setup(props) {
    return () => h('button', props.label)
  }
})
// Dialog stub：只在 visible 為 true 時才把預設 slot 渲染出來，模擬「點詳情之後才出現」
const DialogStub = defineComponent({
  name: 'Dialog',
  props: { visible: Boolean, header: String },
  setup(props, { slots }) {
    return () => (props.visible ? h('div', { class: 'dialog-stub' }, slots.default?.()) : null)
  }
})

describe('QuizHistoryTab - 過期科目不顯示詳情視窗中的「前往課程」按鈕', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().user = { studentpid: STUDENT_ID } as never
    mockGetNames.mockReset()
    mockGetNames.mockReturnValue(DEFAULT_NAMES)
    mockGet.mockReset()
    mockPost.mockReset()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrappers = []

    mockGet.mockImplementation((url: string) => {
      if (url === `/exam/students/${STUDENT_ID}/exam-records`) {
        return Promise.resolve({ data: [RECORD] })
      }
      if (url === `/exam/results/${STUDENT_ID}/${RECORD.id}`) {
        return Promise.resolve({ data: DETAIL })
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  /** 掛載並載入測驗列表 (手機版卡片：Card 內有「查看詳情」按鈕) */
  const mountList = async () => {
    const wrapper = shallowMount(QuizHistoryTab, {
      global: { stubs: { Card: CardStub, Button: ButtonStub, Dialog: DialogStub } }
    })
    wrappers.push(wrapper)
    await flushPromises()
    expect(mockGet).toHaveBeenCalledWith(`/exam/students/${STUDENT_ID}/exam-records`)
    return wrapper
  }

  /** 點擊列表中的「查看詳情」，並等待詳情載入完成、Dialog 內容渲染 */
  const openDetail = async (wrapper: VueWrapper) => {
    await wrapper.find('.view-btn').trigger('click')
    await flushPromises()
    expect(mockGet).toHaveBeenCalledWith(`/exam/results/${STUDENT_ID}/${RECORD.id}`)
    // 詳情內容已渲染，避免因為 Dialog 沒開而假通過
    expect(wrapper.find('.dialog-header-info').exists()).toBe(true)
  }

  it('未過期 (is_expire: 0)：詳情視窗中「前往課程」按鈕存在，卡片沒有 is-expired', async () => {
    const wrapper = await mountList()
    expect(wrapper.find('.is-expired').exists()).toBe(false)
    // 尚未開啟詳情前，視窗內容不存在
    expect(wrapper.find('.goto-course-btn').exists()).toBe(false)

    await openDetail(wrapper)

    expect(wrapper.find('.goto-course-btn').exists()).toBe(true)
    // Button stub 會渲染 label，與過期案例互為對照
    expect(wrapper.find('.dialog-header-info').text()).toContain('前往課程')
  })

  it('已過期 (is_expire: 1)：「查看詳情」仍在且能開啟視窗，但視窗中沒有「前往課程」按鈕', async () => {
    mockGetNames.mockReturnValue({ ...DEFAULT_NAMES, is_expire: 1 })
    const wrapper = await mountList()

    expect(wrapper.find('.is-expired').exists()).toBe(true)
    expect(wrapper.find('.view-btn').exists()).toBe(true)

    await openDetail(wrapper)

    // 詳情內容 (得分) 照常顯示，只有「前往課程」不見
    expect(wrapper.find('.dialog-header-info').text()).toContain('80')
    expect(wrapper.find('.question-block').exists()).toBe(true)
    expect(wrapper.find('.goto-course-btn').exists()).toBe(false)
    // 不只是 class 不存在：標頭中也不可出現「前往課程」文字 (舊的 :disabled 寫法仍會渲染 label)
    expect(wrapper.find('.dialog-header-info').text()).not.toContain('前往課程')
    expect(wrapper.find('.view-btn').exists()).toBe(true)
  })

  it('getNames 回傳 null (快取查不到)：視同過期，視窗中沒有「前往課程」按鈕，「查看詳情」仍在', async () => {
    // 載入列表時快取仍查得到 (否則該筆會在載入階段就被濾掉)，開啟詳情之前快取才查不到
    const wrapper = await mountList()
    expect(wrapper.find('.view-btn').exists()).toBe(true)

    mockGetNames.mockReturnValue(null)
    await openDetail(wrapper)

    expect(wrapper.find('.goto-course-btn').exists()).toBe(false)
    expect(wrapper.find('.dialog-header-info').text()).not.toContain('前往課程')
    expect(wrapper.find('.view-btn').exists()).toBe(true)
  })

  it('已過期的紀錄：列表中的每筆都保有 view-btn (查看詳情)', async () => {
    mockGetNames.mockReturnValue({ ...DEFAULT_NAMES, is_expire: 1 })
    const second = { ...RECORD, id: 502, video_name: 'VID_QUIZ_02' }
    mockGet.mockImplementation((url: string) =>
      url === `/exam/students/${STUDENT_ID}/exam-records`
        ? Promise.resolve({ data: [RECORD, second] })
        : Promise.reject(new Error(`unexpected GET ${url}`)))
    const wrapper = await mountList()

    expect(wrapper.findAll('.card-stub')).toHaveLength(2)
    expect(wrapper.findAll('.view-btn')).toHaveLength(2)
    expect(wrapper.findAll('.card-stub.is-expired')).toHaveLength(2)
  })
})
