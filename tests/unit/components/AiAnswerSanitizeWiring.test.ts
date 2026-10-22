import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CourseOutline from '~/components/player/CourseOutline.vue'
import AiAssistantPanel from '~/components/player/AiAssistantPanel.vue'
import AiHistoryTab from '~/components/student-area/AiHistoryTab.vue'
import { useAuthStore } from '~/stores/auth'
import { useAiConversationStore } from '~/stores/aiConversation'

// 接線測試：happy-dom 下 DOMPurify 無法真正消毒，所以把 renderSafeMarkdown 換成哨兵，
// 只驗證「AI 回答一定經過它、使用者文字一定不經過它」。真正的消毒另在 safeMarkdown.test.ts 測
const { render } = vi.hoisted(() => ({
  render: vi.fn((c: string) => `<p data-safe="1">${c.length}</p>`),
}))
vi.mock('~/utils/safeMarkdown', () => ({ renderSafeMarkdown: render }))

const { api } = vi.hoisted(() => ({ api: { post: vi.fn(), get: vi.fn() } }))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: vi.fn() }) }
})
vi.mock('primevue/useconfirm', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useConfirm: () => ({ require: vi.fn(), close: vi.fn() }) }
})
vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: () => ({ courseName: '會計學', lesson: '第1堂', is_expire: 0 }),
    getSubjectNameMap: () => new Map<string, string>(),
    isSyncing: { value: false },
    getCourseSearchConditionsByKeyword: () => [],
  }),
}))
vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({ getCourseName: () => '' }),
}))

const PAYLOAD =
  '**粗體**<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>[點我](javascript:alert(1))'
const USER_TEXT = '<b>x</b>'
const SAFE = `<p data-safe="1">${PAYLOAD.length}</p>`

const q = (id: string) => `[data-testid="${id}"]`
const calledWith = (text: string) => render.mock.calls.some((call) => call[0] === text)

const ProgressSpinnerStub = defineComponent({
  name: 'ProgressSpinner',
  setup: () => () => h('div'),
})

describe('AI 回答消毒接線（renderSafeMarkdown 以哨兵取代）', () => {
  let wrapper: VueWrapper

  beforeEach(() => {
    localStorage.clear()
    render.mockClear()
    api.post.mockReset()
    api.get.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  describe('AiAssistantPanel', () => {
    const mountPanel = async (pinia: Pinia = createPinia()) => {
      setActivePinia(pinia)
      useAuthStore(pinia).user = { studentpid: 's001' } as never
      wrapper = mount(AiAssistantPanel, {
        props: { videoName: 'V1', courseSeq: '100', subjectName: '會計學', videoFiles: ['V1'] },
        attachTo: document.body,
        global: {
          plugins: [pinia],
          stubs: { ProgressSpinner: ProgressSpinnerStub, ConfirmDialog: true },
        },
      })
      await flushPromises()
    }

    const expectSentinel = (bubble: ReturnType<VueWrapper['find']>) => {
      expect(bubble.find('.markdown-body').element.innerHTML).toBe(SAFE)
      expect(calledWith(PAYLOAD)).toBe(true)
    }

    it('即時回答：氣泡內容恰為渲染器的輸出，且以原始答案呼叫；使用者氣泡不經過渲染器', async () => {
      api.post.mockResolvedValue({
        data: {
          session_id: 'S1',
          subject: 'V1',
          answer: PAYLOAD,
          segments: [{ course_id: 'V1', start_seconds: 10 }],
        },
      })
      await mountPanel()
      await wrapper.find(q('ai-input')).setValue(USER_TEXT)
      await wrapper.find(q('ai-send')).trigger('click')
      await flushPromises()

      // 有可用的 segments，不應退回本堂課問答
      expect(api.post.mock.calls.some((c) => c[0] === '/ai-talk/ask')).toBe(false)
      const bubbles = wrapper.findAll(q('ai-message'))
      expect(bubbles).toHaveLength(3)
      expectSentinel(bubbles[2]!)
      expect(bubbles[1]!.classes()).toContain('is-user')
      expect(bubbles[1]!.find('b').exists()).toBe(false)
      expect(bubbles[1]!.text()).toContain(USER_TEXT)
      expect(calledWith(USER_TEXT)).toBe(false)
    })

    it('從 aiConversation store 還原的回答：經過渲染器；還原的使用者訊息不經過', async () => {
      const pinia = createPinia()
      setActivePinia(pinia)
      useAuthStore(pinia).user = { studentpid: 's001' } as never
      useAiConversationStore().save('V1', 'S001', 'S-saved', [
        { role: 'user', content: USER_TEXT },
        { role: 'assistant', content: PAYLOAD },
      ])
      await mountPanel(pinia)

      const bubbles = wrapper.findAll(q('ai-message'))
      expect(bubbles).toHaveLength(3)
      expectSentinel(bubbles[2]!)
      expect(bubbles[1]!.text()).toContain(USER_TEXT)
      expect(bubbles[1]!.find('b').exists()).toBe(false)
      expect(calledWith(USER_TEXT)).toBe(false)
    })

    it('歷史問答檢視：AI 項目經過渲染器；學生項目維持純文字', async () => {
      api.post.mockResolvedValue({
        data: {
          error_code: 0,
          data: [
            { role_text: 'student', role: 0, context: USER_TEXT },
            { role_text: 'ai', role: 1, context: PAYLOAD },
          ],
        },
      })
      await mountPanel()
      await wrapper.find(q('ai-history-toggle')).trigger('click')
      await flushPromises()

      const items = wrapper.findAll(q('ai-history-item'))
      expect(items).toHaveLength(2)
      expectSentinel(items[1]!)
      expect(items[0]!.find('b').exists()).toBe(false)
      expect(items[0]!.text()).toContain(USER_TEXT)
      expect(calledWith(USER_TEXT)).toBe(false)
    })
  })

  describe('AiHistoryTab', () => {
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

    it('詳情對話框：AI 訊息經過渲染器，學生訊息維持純文字', async () => {
      setActivePinia(createPinia())
      api.post.mockImplementation(async (url: string) => {
        if (url === '/ai-talk/list') {
          return {
            data: {
              error_code: 0,
              data: {
                list: [
                  {
                    course_seq: 1001,
                    video_name: 'VID_01',
                    course_name: '會計學',
                    last_question: '最後一題',
                    last_question_time: '2026-01-01 08:30:00',
                    question_count: 2,
                  },
                ],
              },
              pagination: { total: 1, current_page: 1, per_page: 20 },
            },
          }
        }
        return {
          data: {
            error_code: 0,
            data: [
              { role_text: 'student', role: 0, context: USER_TEXT },
              { role_text: 'ai', role: 1, context: PAYLOAD },
            ],
            pagination: { total: 2, current_page: 1, per_page: 100 },
          },
        }
      })
      wrapper = mount(AiHistoryTab, {
        global: {
          stubs: {
            Card: CardStub,
            Button: ButtonStub,
            Dialog: DialogStub,
            DataTable: true,
            Column: true,
            Paginator: true,
            DateRangeFilter: true,
            ProgressSpinner: true,
            Tag: true,
          },
        },
      })
      await flushPromises()
      await wrapper.find('.view-btn').trigger('click')
      await flushPromises()

      const bubbles = wrapper.findAll('.chat-bubble')
      expect(bubbles).toHaveLength(2)
      expect(bubbles[1]!.find('.bubble-content').element.innerHTML).toBe(SAFE)
      expect(calledWith(PAYLOAD)).toBe(true)
      expect(bubbles[0]!.find('b').exists()).toBe(false)
      expect(bubbles[0]!.find('.bubble-content').text()).toBe(USER_TEXT)
      expect(calledWith(USER_TEXT)).toBe(false)
    })
  })

  describe('CourseOutline', () => {
    const mountOutline = async () => {
      wrapper = await mountSuspended(CourseOutline, { props: { videoName: 'A' } })
      await flushPromises()
    }

    it('大綱內容恰為渲染器的輸出，且以後端回傳的原始大綱文字呼叫', async () => {
      api.get.mockResolvedValue({ data: PAYLOAD })
      await mountOutline()

      expect(api.get.mock.calls[0]![0]).toBe('/summary/A')
      expect(wrapper.find('.outline-text').element.innerHTML).toBe(SAFE)
      expect(calledWith(PAYLOAD)).toBe(true)
    })

    it('空大綱：不呼叫渲染器，也不產生大綱內容', async () => {
      api.get.mockResolvedValue({ data: '' })
      await mountOutline()

      expect(render).not.toHaveBeenCalled()
      expect(wrapper.find('.outline-text').exists()).toBe(false)
    })
  })
})
