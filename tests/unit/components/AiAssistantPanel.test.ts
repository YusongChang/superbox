import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import AiAssistantPanel from '~/components/player/AiAssistantPanel.vue'
import { useUiStore } from '~/stores/ui'
import { useAiConversationStore } from '~/stores/aiConversation'
import { useAuthStore } from '~/stores/auth'
import type { StoredAiMessage } from '~/types'
import { API_TIMEOUT } from '~/utils/apiPolicy'

// === 依賴的模擬 ===
const { api, confirmRequire, confirmClose } = vi.hoisted(() => ({
  api: { post: vi.fn(), get: vi.fn() },
  confirmRequire: vi.fn(),
  confirmClose: vi.fn(),
}))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))

// 面板可能沿用 useToast；測試不安裝 ToastService，換成空實作
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: vi.fn() }) }
})

// 切換課堂前的確認：換成可檢查的 require
vi.mock('primevue/useconfirm', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useConfirm: () => ({ require: confirmRequire, close: confirmClose }) }
})

const ProgressSpinnerStub = defineComponent({
  name: 'ProgressSpinner',
  setup: () => () => h('div', { 'data-testid': 'spinner-stub' }),
})

// === 測試工具 ===
interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

const deferred = <T = unknown>(): Deferred<T> => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const ASK = '/qa/askSubject'
const HISTORY = '/ai-talk/history'
const GREETING = '你好！我是你的 AI 助教。有任何關於課程內容的問題都可以問我喔！'

// 成功回應是上游原樣的物件：欄位在最上層，沒有 error_code 也沒有 data 包裝。
// 預設帶一筆有效的 segment：segments 不是非空陣列會觸發改問本堂課，一般答案不該觸發
const askOk = (answer?: string, sessionId?: string) => ({
  data: {
    ...(sessionId ? { session_id: sessionId, is_new_session: true } : {}),
    subject: 'V1',
    answer,
    segments: [
      { course_id: 'V1', lesson: '12', title: '標題', start_seconds: 10, start_hms: '0:00:10' },
    ],
  },
})

interface Segment {
  course_id?: unknown
  lesson?: string
  title?: string
  start_seconds?: unknown
  start_hms?: string
}

const seg = (course_id: unknown, start_seconds: unknown, extra: Partial<Segment> = {}): Segment => ({
  course_id,
  lesson: '12',
  title: '標題',
  start_seconds,
  start_hms: '0:00:10',
  ...extra,
})

// 只列出回答內文有引用的出處：預設答案引用第 12 堂（seg 預設的 lesson）
const CITE_12 = '（出處：第12堂）'

const askWithSegments = (
  segments: Segment[],
  answer = `帶引用的答案${CITE_12}`,
  sessionId = 'S1',
) => ({
  data: { session_id: sessionId, subject: 'V1', answer, segments },
})

const historyOk = (data: unknown) => ({ data: { error_code: 0, data } })

interface HistoryItem {
  role_text?: string
  role?: number
  context?: string
}

const student = (context: string): HistoryItem => ({ role_text: 'student', role: 0, context })

const q = (id: string) => `[data-testid="${id}"]`

describe('AiAssistantPanel', () => {
  let wrapper: VueWrapper

  /** 讓指定路徑的每一次請求都停住，回傳的陣列依序收集各次請求，由測試自行放行 */
  const holdRequests = (path: string) => {
    const pending: Array<Deferred<unknown>> = []
    const base = api.post.getMockImplementation()!
    api.post.mockImplementation((url: string, ...rest: unknown[]) => {
      if (url !== path) return base(url, ...rest)
      const d = deferred<unknown>()
      pending.push(d)
      return d.promise
    })
    return pending
  }

  /**
   * 掛載面板。user：未指定時，全新的 Pinia 會設成已登入的 's001'（擁有者 'S001'），
   * 沿用既有 Pinia 時不動登入狀態；傳字串設成該學號，傳 null 表示未登入
   */
  const mountPanel = async (
    props: Record<string, unknown> = {},
    existingPinia?: Pinia,
    user?: string | null,
  ) => {
    const pinia = existingPinia ?? createPinia()
    setActivePinia(pinia)
    if (user !== undefined) {
      useAuthStore(pinia).user = (user === null ? null : { studentpid: user }) as never
    } else if (!existingPinia) {
      useAuthStore(pinia).user = { studentpid: 's001' } as never
    }
    wrapper = mount(AiAssistantPanel, {
      props: {
        videoName: 'V1',
        courseSeq: '100',
        subjectName: '會計學 王老師',
        videoFiles: ['V1', 'V2'],
        ...props,
      },
      attachTo: document.body,
      global: {
        plugins: [pinia],
        stubs: { ProgressSpinner: ProgressSpinnerStub, ConfirmDialog: true },
      },
    })
    await flushPromises()
    return { w: wrapper, ui: useUiStore(), pinia }
  }

  const click = async (id: string) => {
    await wrapper.find(q(id)).trigger('click')
    await flushPromises()
  }

  const type = (text: string) => wrapper.find(q('ai-input')).setValue(text)

  /** 輸入文字並按「發送」 */
  const send = async (text: string) => {
    await type(text)
    await click('ai-send')
  }

  /** 直接對輸入框派送 keydown，才能控制 isComposing 與 keyCode */
  const pressKey = async (init: KeyboardEventInit) => {
    const input = wrapper.find(q('ai-input')).element
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
    await flushPromises()
  }

  const messages = () => wrapper.findAll(q('ai-message'))
  const messageTexts = () => messages().map((m) => m.text())
  const historyItems = () => wrapper.findAll(q('ai-history-item'))
  const historyTexts = () => historyItems().map((item) => item.text())
  const thinking = () => wrapper.find(q('ai-thinking'))
  const inputEl = () => wrapper.find(q('ai-input')).element as HTMLInputElement
  const sendEl = () => wrapper.find(q('ai-send')).element as HTMLButtonElement

  /** 歷史檢視是否顯示在畫面上（兼容 v-if 與 v-show） */
  const historyShown = () => {
    const el = wrapper.find(q('ai-history'))
    return el.exists() && el.isVisible()
  }

  const askCalls = () => api.post.mock.calls.filter((call) => call[0] === ASK)
  const historyCalls = () => api.post.mock.calls.filter((call) => call[0] === HISTORY)

  beforeEach(() => {
    localStorage.clear()
    api.post.mockReset()
    api.get.mockReset()
    confirmRequire.mockReset()
    confirmClose.mockReset()
    api.post.mockImplementation(async (url: string) => {
      if (url === ASK) return askOk('預設答案')
      if (url === HISTORY) return historyOk([])
      throw new Error(`unexpected POST ${url}`)
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  describe('結構與初始狀態', () => {
    it('初始只有一則 ai-message：is-assistant 的問候語；掛載時不送出任何請求', async () => {
      await mountPanel()
      expect(messages()).toHaveLength(1)
      expect(messages()[0]!.classes()).toContain('is-assistant')
      expect(messages()[0]!.classes()).not.toContain('is-user')
      expect(messages()[0]!.text()).toContain(GREETING)
      expect(api.post).not.toHaveBeenCalled()
    })

    it('根元素 section.ai-panel；標題列有「AI 助教」、科目標籤、新對話、歷史、關閉', async () => {
      await mountPanel()
      const panel = wrapper.find(q('ai-panel'))
      expect(panel.exists()).toBe(true)
      expect(panel.element.tagName).toBe('SECTION')
      expect(panel.classes()).toContain('ai-panel')
      expect(panel.text()).toContain('AI 助教')
      expect(wrapper.find(q('ai-subject-tag')).text()).toBe('會計學 王老師')

      const newChat = wrapper.find(q('ai-new-chat'))
      expect(newChat.element.tagName).toBe('BUTTON')
      expect(newChat.attributes('type')).toBe('button')
      expect(newChat.text()).toBe('＋ 新對話')

      const history = wrapper.find(q('ai-history-toggle'))
      expect(history.element.tagName).toBe('BUTTON')
      expect(history.attributes('type')).toBe('button')
      expect(history.attributes('aria-label')).toBe('歷史問答')
      expect(history.find('i.pi.pi-history').exists()).toBe(true)
      expect(history.attributes('aria-pressed')).not.toBe('true')

      const close = wrapper.find(q('ai-close'))
      expect(close.element.tagName).toBe('BUTTON')
      expect(close.attributes('type')).toBe('button')
      expect(close.attributes('aria-label')).toBe('關閉')
    })

    it('輸入列：原生 input[type=text] 與「發送」按鈕', async () => {
      await mountPanel()
      const input = wrapper.find(q('ai-input'))
      expect(input.element.tagName).toBe('INPUT')
      expect(input.attributes('type')).toBe('text')
      expect(input.attributes('placeholder')).toBe('請輸入您的問題...')
      const sendButton = wrapper.find(q('ai-send'))
      expect(sendButton.element.tagName).toBe('BUTTON')
      expect(sendButton.attributes('type')).toBe('button')
      expect(sendButton.text()).toBe('發送')
      expect(inputEl().readOnly).toBe(false)
      expect(sendEl().disabled).toBe(false)
      expect(thinking().exists()).toBe(false)
    })

    it('ai-subject-tag 跟著 subjectName 更新，但不會重設對話', async () => {
      await mountPanel()
      await send('問題一')
      expect(messages()).toHaveLength(3)

      await wrapper.setProps({ subjectName: '民法 李老師' })

      expect(wrapper.find(q('ai-subject-tag')).text()).toBe('民法 李老師')
      expect(messages()).toHaveLength(3)
    })
  })

  describe('發問', () => {
    it('輸入「問題一」點 ai-send：post 被呼叫一次，參數為 /ai-talk/ask、完整 body 與 timeout', async () => {
      await mountPanel()
      await send('問題一')

      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.post).toHaveBeenCalledWith(
        ASK,
        { subject: 'V1', question: '問題一', SessionId: null },
        { timeout: API_TIMEOUT.ai },
      )
    })

    it('送出的問題去掉前後空白（沿用現行行為）', async () => {
      await mountPanel()
      await send('  問題一  ')

      expect(askCalls()).toHaveLength(1)
      expect(askCalls()[0]![1]).toMatchObject({ question: '問題一' })
    })

    it('body 的鍵恰好是 subject、question、SessionId，沒有 course、video_name、course_seq、session_id', async () => {
      await mountPanel()
      await send('問題一')

      const body = askCalls()[0]![1] as Record<string, unknown>
      expect(Object.keys(body).sort()).toEqual(['SessionId', 'question', 'subject'])
    })

    it('subject 取 videoName 的前 21 個字元（27 字元的名稱）', async () => {
      await mountPanel({ videoName: 'A6B0A6C012D083E905B01A12000' })
      await send('問題一')

      expect(askCalls()[0]![1]).toEqual({
        subject: 'A6B0A6C012D083E905B01',
        question: '問題一',
        SessionId: null,
      })
    })

    it.each([
      ['剛好 21 字元', 'A6B0A6C012D083E905B01', 'A6B0A6C012D083E905B01'],
      ['不足 21 字元', 'V1', 'V1'],
    ])('subject 邊界：videoName %s 時原樣送出', async (_name, videoName, expected) => {
      await mountPanel({ videoName })
      await send('問題一')

      expect((askCalls()[0]![1] as { subject: string }).subject).toBe(expected)
    })

    it('第二次發問的 SessionId 是第一次回應的 session_id；第一次為 null', async () => {
      api.post.mockResolvedValueOnce(askOk('回答一', 's-1'))
      api.post.mockResolvedValueOnce(askOk('回答二', 's-1'))
      await mountPanel()
      await send('問題一')
      await send('問題二')

      expect(askCalls().map((call) => (call[1] as { SessionId: unknown }).SessionId)).toEqual([
        null,
        's-1',
      ])
      expect(messageTexts().join('\n')).toContain('回答一')
      expect(messageTexts().join('\n')).toContain('回答二')
    })

    it('body 帶非 0 的 error_code（75）：顯示失敗文字、不顯示 answer，且不存 session_id', async () => {
      api.post.mockResolvedValueOnce({
        data: { error_code: 75, message: '取得科⽬問答失敗', session_id: 's-bad', answer: '不該顯示' },
      })
      await mountPanel()
      await send('問題一')

      expect(messages()).toHaveLength(3)
      expect(messages()[2]!.text()).toContain('抱歉，請稍後再嘗試發問。')
      expect(wrapper.text()).not.toContain('不該顯示')
      expect(wrapper.text()).not.toContain('取得科⽬問答失敗')

      await send('問題二')
      expect(askCalls()[1]![1]).toMatchObject({ SessionId: null })
    })

    it('error_code 為 0 的 body 視為成功', async () => {
      api.post.mockResolvedValueOnce({
        data: { error_code: 0, answer: '照常顯示', session_id: 's-0', segments: [seg('V1', 5)] },
      })
      await mountPanel()
      await send('問題一')

      expect(messages()[2]!.text()).toContain('照常顯示')
      await send('問題二')
      expect(askCalls()[1]![1]).toMatchObject({ SessionId: 's-0' })
    })

    it('成功回應（頂層 answer、沒有 error_code）：出現 is-user「問題一」與 is-assistant「答案」', async () => {
      api.post.mockResolvedValue(askOk('答案', 'S1'))
      await mountPanel()
      await send('問題一')

      const list = messages()
      expect(list).toHaveLength(3)
      expect(list[1]!.classes()).toContain('is-user')
      expect(list[1]!.classes()).not.toContain('is-assistant')
      expect(list[1]!.text()).toContain('問題一')
      expect(list[2]!.classes()).toContain('is-assistant')
      expect(list[2]!.classes()).not.toContain('is-user')
      expect(list[2]!.text()).toContain('答案')
      expect(thinking().exists()).toBe(false)
    })

    it('第二次發問帶上上一次回應的 session_id「S1」', async () => {
      api.post.mockResolvedValue(askOk('答案', 'S1'))
      await mountPanel()
      await send('問題一')
      await send('問題二')

      expect(api.post).toHaveBeenCalledTimes(2)
      expect(api.post).toHaveBeenNthCalledWith(
        2,
        ASK,
        { subject: 'V1', question: '問題二', SessionId: 'S1' },
        { timeout: API_TIMEOUT.ai },
      )
    })

    it('後來的回應沒有 session_id 時，沿用先前存下的 session_id', async () => {
      api.post.mockResolvedValueOnce(askOk('答案一', 'S1'))
      api.post.mockResolvedValueOnce(askOk('答案二'))
      api.post.mockResolvedValueOnce(askOk('答案三'))
      await mountPanel()
      await send('問題一')
      await send('問題二')
      await send('問題三')

      expect(askCalls().map((call) => (call[1] as { SessionId: unknown }).SessionId)).toEqual([
        null,
        'S1',
        'S1',
      ])
    })

    it.each([
      ['空字串', ''],
      ['缺少 answer', undefined],
    ])('沒有 error_code 但 answer %s：顯示「抱歉，我無法回答這個問題。」並仍存下 session_id', async (_name, answer) => {
      api.post.mockResolvedValueOnce(askOk(answer, 'S9'))
      await mountPanel()
      await send('問題一')

      expect(messages()).toHaveLength(3)
      expect(messages()[2]!.classes()).toContain('is-assistant')
      expect(messages()[2]!.text()).toContain('抱歉，我無法回答這個問題。')

      await send('問題二')
      expect(askCalls()[1]![1]).toMatchObject({ SessionId: 'S9' })
    })

    it.each(['', '   ', '　', ' \t '])('只輸入空白（%j）：點 ai-send 與按 Enter 都不送出', async (blank) => {
      await mountPanel()
      await type(blank)
      await click('ai-send')
      await pressKey({ key: 'Enter', keyCode: 13 })

      expect(api.post).not.toHaveBeenCalled()
      expect(messages()).toHaveLength(1)
    })

    it('AI 回覆以 markdown 轉成 HTML（含 gfm 與換行）；學生訊息保持純文字', async () => {
      api.post.mockResolvedValueOnce(askOk('**重點**\n第二行 ~~刪除~~', 'S1'))
      await mountPanel()
      await send('<b>粗體</b>')

      const user = messages()[1]!
      expect(user.classes()).toContain('is-user')
      expect(user.find('b').exists()).toBe(false)
      expect(user.text()).toContain('<b>粗體</b>')

      const ai = messages()[2]!
      expect(ai.find('strong').exists()).toBe(true)
      expect(ai.find('strong').text()).toBe('重點')
      expect(ai.find('br').exists()).toBe(true)
      expect(ai.find('del').exists()).toBe(true)
    })
  })

  describe('答案出處', () => {
    const sources = () => wrapper.findAll(q('ai-source'))
    const emitted = () => wrapper.emitted('play-source') ?? []

    it('有效的 segments 依序成為該則回答的出處按鈕，下有「出處」標題；文字含堂次、時間與標題', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments([
          seg('V1', 73, { lesson: '12', start_hms: '1:13:22', title: '折舊方法' }),
          seg('V2', 5, { lesson: '3', start_hms: '0:00:05', title: '存貨' }),
        ], '答案（出處：第12堂 1:13:22；第3堂 0:00:05）'),
      )
      await mountPanel()
      await send('問題一')

      const answer = messages()[2]!
      expect(answer.find('.ai-sources__title').text()).toBe('出處')
      const list = sources()
      expect(list).toHaveLength(2)
      expect(list[0]!.element.tagName).toBe('BUTTON')
      expect(answer.findAll(q('ai-source'))).toHaveLength(2)
      expect(list[0]!.text()).toContain('第 12 堂')
      expect(list[0]!.text()).toContain('1:13:22')
      expect(list[0]!.text()).toContain('折舊方法')
      expect(list[1]!.text()).toContain('第 3 堂')
      expect(list[1]!.text()).toContain('0:00:05')
      expect(list[1]!.text()).toContain('存貨')
    })

    it('lesson 不是純數字（如「補充」）的出處永遠不算被引用：即使內文提到也不顯示', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments([seg('V1', 1, { lesson: '補充' })], '答案（出處：補充，第12堂 0:00:10）'),
      )
      await mountPanel()
      await send('問題一')

      expect(sources()).toHaveLength(0)
    })

    it('只顯示內文引用到的出處：三段只引用其中一段，只有那一個 ai-source', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments(
          [
            seg('V1', 583.2, { lesson: '01', start_hms: '0:09:43', title: '被引用的一段' }),
            seg('V1', 1613, { lesson: '01', start_hms: '0:26:53', title: '沒被引用甲' }),
            seg('V2', 7281, { lesson: '21', start_hms: '2:01:21', title: '沒被引用乙' }),
          ],
          '行政法是討論人民與國家之間所產生的法律關係。\n\n（出處：行政法-第01堂，約 09:43 起）',
        ),
      )
      await mountPanel()
      await send('問題一')

      expect(sources()).toHaveLength(1)
      expect(sources()[0]!.text()).toContain('被引用的一段')
      expect(wrapper.text()).not.toContain('沒被引用甲')
      expect(wrapper.text()).not.toContain('沒被引用乙')
    })

    it('內文沒有任何引用：不論 segments 有幾段，都沒有 ai-source 也沒有「出處」標題', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments([seg('V1', 5), seg('V2', 6)], '這個回答沒有引用任何片段'),
      )
      await mountPanel()
      await send('問題一')

      expect(messages()).toHaveLength(3)
      expect(sources()).toHaveLength(0)
      expect(messages()[2]!.find('.ai-sources').exists()).toBe(false)
    })

    it('內文引用的堂次或時間對不上任何 segment：沒有出處區塊', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments([seg('V1', 10)], '答案（出處：第12堂，約 05:00 起；第99堂）'),
      )
      await mountPanel()
      await send('問題一')

      expect(sources()).toHaveLength(0)
      expect(messages()[2]!.find('.ai-sources').exists()).toBe(false)
    })

    it('沒有 segments、空陣列、或缺少該欄位：沒有 ai-source 也沒有「出處」標題', async () => {
      // 沒有 segments 會先試本堂課問答；這個測試只看出處，讓本堂課問答失敗、回到原始答案
      api.post.mockResolvedValueOnce({ data: { session_id: 'S1', answer: '答案甲', segments: [] } })
      api.post.mockRejectedValueOnce(new Error('lesson down'))
      api.post.mockResolvedValueOnce({ data: { answer: '答案乙' } })
      api.post.mockRejectedValueOnce(new Error('lesson down'))
      await mountPanel()
      await send('問題一')
      await send('問題二')

      expect(messages()).toHaveLength(5)
      expect(sources()).toHaveLength(0)
      expect(wrapper.find('.ai-sources').exists()).toBe(false)
    })

    it.each([
      ['course_id 為空字串', seg('', 5)],
      ['course_id 缺少', seg(undefined, 5)],
      ['course_id 不是字串', seg(123, 5)],
      ['start_seconds 為負數', seg('V1', -1)],
      ['start_seconds 為 NaN', seg('V1', Number.NaN)],
      ['start_seconds 為 Infinity', seg('V1', Number.POSITIVE_INFINITY)],
      ['start_seconds 為字串', seg('V1', '5')],
      ['start_seconds 缺少', seg('V1', undefined)],
    ])('無效的 segment（%s）被略過，有效的仍保留', async (_name, bad) => {
      api.post.mockResolvedValueOnce(askWithSegments([bad, seg('V2', 7, { title: '有效的一段' })]))
      await mountPanel()
      await send('問題一')

      expect(sources()).toHaveLength(1)
      expect(sources()[0]!.text()).toContain('有效的一段')
    })

    it('start_seconds 為 0 是有效邊界', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V1', 0)]))
      await mountPanel()
      await send('問題一')

      expect(sources()).toHaveLength(1)
    })

    it('全部 segments 都無效：沒有出處區塊', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('', 1), seg('V1', -5)]))
      await mountPanel()
      await send('問題一')

      expect(sources()).toHaveLength(0)
      expect(wrapper.find('.ai-sources').exists()).toBe(false)
    })

    it('出處只掛在該則回答上：後一則沒有 segments 的回答沒有出處', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V1', 1, { title: '甲段' })]))
      // 第二個回答沒有 segments 會先試本堂課問答；讓它失敗、回到原始答案
      api.post.mockResolvedValueOnce({ data: { answer: '第二個答案' } })
      api.post.mockRejectedValueOnce(new Error('lesson down'))
      await mountPanel()
      await send('問題一')
      await send('問題二')

      const list = messages()
      expect(list).toHaveLength(5)
      expect(list[4]!.text()).toContain('第二個答案')
      expect(list[2]!.findAll(q('ai-source'))).toHaveLength(1)
      expect(list[4]!.findAll(q('ai-source'))).toHaveLength(0)
      expect(list[0]!.findAll(q('ai-source'))).toHaveLength(0)
    })

    it('問候語、失敗訊息、空答案沒有出處', async () => {
      api.post.mockResolvedValueOnce({
        data: { error_code: 75, segments: [seg('V1', 1)], answer: 'x' },
      })
      api.post.mockResolvedValueOnce({ data: { answer: '', segments: [seg('V1', 1)] } })
      await mountPanel()
      expect(sources()).toHaveLength(0)
      await send('問題一')
      await send('問題二')

      expect(messages()).toHaveLength(5)
      expect(messages()[2]!.text()).toContain('抱歉，請稍後再嘗試發問。')
      expect(messages()[4]!.text()).toContain('抱歉，我無法回答這個問題。')
      expect(sources()).toHaveLength(0)
    })

    it('歷史檢視的項目沒有出處', async () => {
      api.post.mockImplementation(async () =>
        historyOk([student('問'), { role: 1, context: '答', segments: [seg('V1', 1)] }]),
      )
      await mountPanel()
      await click('ai-history-toggle')

      expect(historyItems()).toHaveLength(2)
      expect(historyItems().flatMap((item) => item.findAll(q('ai-source')))).toHaveLength(0)
    })

    it('course_id 不在 videoFiles：按鈕 disabled、title 為「這段不在你的課程中」、顯示「（不在你的課程中）」，點擊無作用', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('X9', 5)]))
      await mountPanel()
      await send('問題一')

      const btn = sources()[0]!
      expect(btn.attributes('disabled')).toBeDefined()
      expect(btn.attributes('title')).toBe('這段不在你的課程中')
      expect(btn.text()).toContain('（不在你的課程中）')

      await btn.trigger('click')
      await flushPromises()
      expect(confirmRequire).not.toHaveBeenCalled()
      expect(emitted()).toHaveLength(0)
    })

    it('在 videoFiles 內的出處不是 disabled，也沒有「不在你的課程中」', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V2', 5)]))
      await mountPanel()
      await send('問題一')

      expect(sources()[0]!.attributes('disabled')).toBeUndefined()
      expect(sources()[0]!.text()).not.toContain('不在你的課程中')
      expect(sources()[0]!.attributes('title')).not.toBe('這段不在你的課程中')
    })

    it('videoFiles 事後改變會更新 disabled 狀態', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V2', 5)]))
      await mountPanel()
      await send('問題一')
      expect(sources()[0]!.attributes('disabled')).toBeUndefined()

      await wrapper.setProps({ videoFiles: ['V1'] })

      expect(sources()[0]!.attributes('disabled')).toBeDefined()
    })

    it('點目前課堂（course_id 等於 videoName）的出處：立刻 emit play-source(course_id, start_seconds)，不呼叫 confirm', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V1', 4402)]))
      await mountPanel()
      await send('問題一')

      await wrapper.find(q('ai-source')).trigger('click')
      await flushPromises()

      expect(emitted()).toHaveLength(1)
      expect(emitted()[0]).toEqual(['V1', 4402])
      expect(confirmRequire).not.toHaveBeenCalled()
    })

    it('start_seconds 為 0 的目前課堂出處也會 emit', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V1', 0)]))
      await mountPanel()
      await send('問題一')

      await wrapper.find(q('ai-source')).trigger('click')

      expect(emitted()).toEqual([['V1', 0]])
    })

    it('點其他課堂的出處：confirm.require 恰好一次，參數正確，確認前不 emit', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments([seg('V2', 73, { lesson: '12', start_hms: '1:13:22' })]),
      )
      await mountPanel()
      await send('問題一')

      await wrapper.find(q('ai-source')).trigger('click')
      await flushPromises()

      expect(confirmRequire).toHaveBeenCalledTimes(1)
      const opts = confirmRequire.mock.calls[0]![0] as Record<string, unknown>
      expect(opts.group).toBe('ai-source')
      expect(opts.header).toBe('切換課堂')
      expect(opts.acceptLabel).toBe('切換')
      expect(opts.rejectLabel).toBe('取消')
      expect(String(opts.message)).toContain('12')
      expect(String(opts.message)).toContain('1:13:22')
      expect(typeof opts.accept).toBe('function')
      expect(emitted()).toHaveLength(0)
    })

    it('呼叫 accept：emit 一次 play-source(course_id, start_seconds)', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V2', 73)]))
      await mountPanel()
      await send('問題一')
      await wrapper.find(q('ai-source')).trigger('click')
      const opts = confirmRequire.mock.calls[0]![0] as { accept: () => void }

      opts.accept()
      await flushPromises()

      expect(emitted()).toHaveLength(1)
      expect(emitted()[0]).toEqual(['V2', 73])
    })

    it('取消（不呼叫 accept）：require 之後不 emit；選項中只有 accept 會 emit', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V2', 73)]))
      await mountPanel()
      await send('問題一')
      await wrapper.find(q('ai-source')).trigger('click')
      await flushPromises()
      expect(emitted()).toHaveLength(0)

      const opts = confirmRequire.mock.calls[0]![0] as Record<string, unknown>
      for (const [key, value] of Object.entries(opts)) {
        if (typeof value === 'function' && key !== 'accept') (value as () => void)()
      }
      await flushPromises()
      expect(emitted()).toHaveLength(0)

      ;(opts.accept as () => void)()
      expect(emitted()).toEqual([['V2', 73]])
    })

    it('點出處不送任何請求，也不改變 SessionId：下一個問題仍帶上一次的 session', async () => {
      api.post.mockResolvedValueOnce(askWithSegments([seg('V1', 5), seg('V2', 6)], `答案${CITE_12}`, 'S-keep'))
      api.post.mockResolvedValueOnce(askOk('第二個答案'))
      await mountPanel()
      await send('問題一')
      const callsBefore = api.post.mock.calls.length

      await sources()[0]!.trigger('click')
      await sources()[1]!.trigger('click')
      ;(confirmRequire.mock.calls[0]![0] as { accept: () => void }).accept()
      await flushPromises()

      expect(api.post.mock.calls.length).toBe(callsBefore)
      expect(api.get).not.toHaveBeenCalled()

      await send('問題二')
      expect(askCalls()).toHaveLength(2)
      expect(askCalls()[1]![1]).toMatchObject({ question: '問題二', SessionId: 'S-keep' })
    })
  })

  describe('輸入法（Enter 送出條件）', () => {
    it('在 ai-input 觸發 keydown Enter：isComposing 為真不送出，isComposing 為假才送出', async () => {
      await mountPanel()
      await type('問題一')

      await pressKey({ key: 'Enter', isComposing: true })
      expect(api.post).not.toHaveBeenCalled()
      expect(messages()).toHaveLength(1)
      expect(inputEl().value).toBe('問題一')

      await pressKey({ key: 'Enter', isComposing: false, keyCode: 13 })
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.post).toHaveBeenCalledWith(
        ASK,
        { subject: 'V1', question: '問題一', SessionId: null },
        { timeout: API_TIMEOUT.ai },
      )
    })

    it('keyCode 為 229 的 Enter（macOS Safari 確認選字）即使 isComposing 為假也不送出', async () => {
      await mountPanel()
      await type('問題一')

      await pressKey({ key: 'Enter', isComposing: false, keyCode: 229 })

      expect(api.post).not.toHaveBeenCalled()
      expect(messages()).toHaveLength(1)
      expect(inputEl().value).toBe('問題一')
    })

    it('選字結束後再按一次 Enter 才送出（isComposing 與 keyCode 229 先後各一次）', async () => {
      await mountPanel()
      await type('問題一')

      await pressKey({ key: 'Enter', isComposing: true, keyCode: 229 })
      await pressKey({ key: 'Enter', isComposing: false, keyCode: 229 })
      expect(api.post).not.toHaveBeenCalled()

      await pressKey({ key: 'Enter', isComposing: false, keyCode: 13 })
      expect(api.post).toHaveBeenCalledTimes(1)
    })

    it('非 Enter 的按鍵不送出', async () => {
      await mountPanel()
      await type('問題一')

      await pressKey({ key: 'a', keyCode: 65 })
      await pressKey({ key: 'Tab', keyCode: 9 })
      await pressKey({ key: 'Escape', keyCode: 27 })

      expect(api.post).not.toHaveBeenCalled()
    })
  })

  describe('發問中狀態', () => {
    it('ai-thinking 存在、ai-input 是 readonly 而非 disabled、ai-send 停用，再按 Enter 不會送第二次；回應後兩者都解除', async () => {
      const asks = holdRequests(ASK)
      await mountPanel()
      await send('問題一')

      expect(api.post).toHaveBeenCalledTimes(1)
      expect(thinking().exists()).toBe(true)
      expect(thinking().text()).toBe('AI 助教思考中...')
      // 輸入框用 readonly 而不是 disabled：disabled 會讓焦點掉到 body，等待回覆時按空白鍵或方向鍵
      // 會觸發播放器快捷鍵，回覆後還要再點一次輸入框
      expect(wrapper.find(q('ai-input')).attributes('readonly')).toBeDefined()
      expect(wrapper.find(q('ai-input')).attributes('disabled')).toBeUndefined()
      expect(wrapper.find(q('ai-send')).attributes('disabled')).toBeDefined()

      // 以原生事件填入內容再按 Enter，確認防護不是只靠輸入框的屬性
      inputEl().value = '問題二'
      inputEl().dispatchEvent(new Event('input', { bubbles: true }))
      await pressKey({ key: 'Enter', isComposing: false, keyCode: 13 })
      expect(api.post).toHaveBeenCalledTimes(1)

      asks[0]!.resolve(askOk('答案一', 'S1'))
      await flushPromises()

      expect(thinking().exists()).toBe(false)
      expect(wrapper.find(q('ai-input')).attributes('readonly')).toBeUndefined()
      expect(wrapper.find(q('ai-input')).attributes('disabled')).toBeUndefined()
      expect(wrapper.find(q('ai-send')).attributes('disabled')).toBeUndefined()
      expect(api.post).toHaveBeenCalledTimes(1)
    })

    describe('送出後的焦點（任務 1.7）', () => {
      // 先對按鈕呼叫 focus()，是為了重現真實瀏覽器點「發送」（或以 Tab 移到「發送」按 Enter）時
      // 焦點在按鈕上的情況（happy-dom 的 click 不會移動焦點）
      it('點「發送」（按鈕先取得焦點）：發問中焦點在 ai-input，回應完成後仍在 ai-input', async () => {
        const asks = holdRequests(ASK)
        await mountPanel()
        await type('問題一')
        sendEl().focus()
        expect(document.activeElement).toBe(sendEl())

        await click('ai-send')

        expect(asks).toHaveLength(1)
        expect(thinking().exists()).toBe(true)
        expect(sendEl().disabled).toBe(true)
        expect(document.activeElement).toBe(inputEl())

        asks[0]!.resolve(askOk('答案', 'S1'))
        await flushPromises()

        expect(thinking().exists()).toBe(false)
        expect(sendEl().disabled).toBe(false)
        expect(document.activeElement).toBe(inputEl())
      })

      it('點「發送」：焦點在點擊事件中同步交回 ai-input（第一個 await 之前，不等下一輪畫面更新）', async () => {
        const asks = holdRequests(ASK)
        await mountPanel()
        await type('問題一')
        sendEl().focus()

        // trigger 同步派送 click，下面的斷言在讓出事件迴圈之前執行：
        // iOS 只接受使用者手勢內同步呼叫的 focus()，所以不能等 nextTick 或請求之後才聚焦
        const clicked = wrapper.find(q('ai-send')).trigger('click')
        expect(document.activeElement).toBe(inputEl())

        await clicked
        await flushPromises()
        expect(asks).toHaveLength(1)
        expect(document.activeElement).toBe(inputEl())
      })

      it('點「發送」後回應失敗：焦點同樣仍在 ai-input', async () => {
        const asks = holdRequests(ASK)
        await mountPanel()
        await type('問題一')
        sendEl().focus()

        await click('ai-send')
        expect(document.activeElement).toBe(inputEl())

        asks[0]!.reject(new Error('逾時'))
        await flushPromises()

        expect(messageTexts().join('\n')).toContain('抱歉，請稍後再嘗試發問。')
        expect(document.activeElement).toBe(inputEl())
      })

      it('在 ai-input 按 Enter 送出：焦點本來就在 ai-input，發問中與回應完成後都還在', async () => {
        const asks = holdRequests(ASK)
        await mountPanel()
        await type('問題一')
        inputEl().focus()

        await pressKey({ key: 'Enter', isComposing: false, keyCode: 13 })

        expect(asks).toHaveLength(1)
        expect(thinking().exists()).toBe(true)
        expect(document.activeElement).toBe(inputEl())

        asks[0]!.resolve(askOk('答案', 'S1'))
        await flushPromises()

        expect(document.activeElement).toBe(inputEl())
      })
    })

    it.each([
      ['error_code 為 75', () => Promise.resolve({ data: { error_code: 75, message: '後端內部訊息' } })],
      ['post 拒絕', () => Promise.reject(new Error('後端內部訊息'))],
    ])('發問失敗（%s）：出現「抱歉，請稍後再嘗試發問。」，且不顯示後端訊息', async (_name, respond) => {
      api.post.mockImplementation(respond)
      await mountPanel()
      await send('問題一')

      expect(messages()).toHaveLength(3)
      expect(messages()[2]!.classes()).toContain('is-assistant')
      expect(messages()[2]!.text()).toContain('抱歉，請稍後再嘗試發問。')
      expect(wrapper.text()).not.toContain('後端內部訊息')
      expect(thinking().exists()).toBe(false)
      expect(sendEl().disabled).toBe(false)
      expect(inputEl().readOnly).toBe(false)
    })

    it('發問失敗後可以再發問，且沒有存下 session_id', async () => {
      api.post.mockRejectedValueOnce(new Error('network down'))
      await mountPanel()
      await send('問題一')
      await send('問題二')

      expect(askCalls()).toHaveLength(2)
      expect(askCalls()[1]![1]).toMatchObject({ question: '問題二', SessionId: null })
      expect(messageTexts().join('\n')).toContain('預設答案')
    })
  })

  describe('新對話與重設', () => {
    it('點 ai-new-chat：回到只有問候語，輸入清空，下一次發問的 session_id 為 null', async () => {
      api.post.mockResolvedValue(askOk('答案', 'S1'))
      await mountPanel()
      await send('問題一')
      await type('寫到一半的問題')
      expect(messages()).toHaveLength(3)

      await click('ai-new-chat')

      expect(messages()).toHaveLength(1)
      expect(messages()[0]!.classes()).toContain('is-assistant')
      expect(messages()[0]!.text()).toContain(GREETING)
      expect(inputEl().value).toBe('')

      await send('問題二')
      expect(api.post).toHaveBeenLastCalledWith(
        ASK,
        { subject: 'V1', question: '問題二', SessionId: null },
        { timeout: API_TIMEOUT.ai },
      )
    })

    it('第二個問題帶 SessionId 後點 ai-new-chat：下一次發問的 SessionId 又是 null', async () => {
      api.post.mockResolvedValue(askOk('回答', 's-1'))
      await mountPanel()
      await send('問題一')
      await send('問題二')
      expect(askCalls()[1]![1]).toMatchObject({ SessionId: 's-1' })

      await click('ai-new-chat')
      await send('問題三')

      expect(askCalls()[2]![1]).toMatchObject({ question: '問題三', SessionId: null })
    })

    it('videoName 改變：訊息回到只有問候語、輸入清空、SessionId 為 null，下一次發問用新的 subject', async () => {
      api.post.mockResolvedValue(askOk('答案', 'S1'))
      await mountPanel()
      await send('問題一')
      await type('沒送出的字')

      await wrapper.setProps({ videoName: 'V2' })
      await flushPromises()

      expect(messages()).toHaveLength(1)
      expect(messages()[0]!.text()).toContain(GREETING)
      expect(inputEl().value).toBe('')

      await send('問題二')
      expect(api.post).toHaveBeenLastCalledWith(
        ASK,
        { subject: 'V2', question: '問題二', SessionId: null },
        { timeout: API_TIMEOUT.ai },
      )
    })

    it('videoName 設成相同的值不會重設對話', async () => {
      api.post.mockResolvedValue(askOk('答案', 'S1'))
      await mountPanel()
      await send('問題一')

      await wrapper.setProps({ videoName: 'V1' })
      await flushPromises()

      expect(messages()).toHaveLength(3)
    })

    it('videoName 改成前 21 字元不同的另一個科目（27 字元編碼）：只剩問候語、輸入清空、SessionId 為 null', async () => {
      api.post.mockResolvedValue(askOk('答案', 'S1'))
      await mountPanel({ videoName: 'A6B0A6C012D083E905B01A12000' })
      await send('問題一')
      await type('沒送出的字')

      await wrapper.setProps({ videoName: 'A6B0A6C012D083E905B02A12000' })
      await flushPromises()

      expect(messages()).toHaveLength(1)
      expect(messages()[0]!.text()).toContain(GREETING)
      expect(inputEl().value).toBe('')

      await send('問題二')
      expect(askCalls().at(-1)![1]).toEqual({
        subject: 'A6B0A6C012D083E905B02',
        question: '問題二',
        SessionId: null,
      })
    })

    describe('同一科目內換課堂（前 21 字元相同）', () => {
      const LESSON_A = 'A6B0A6C012D083E905B01A12000'
      const LESSON_B = 'A6B0A6C012D083E905B01A13000'
      const SUBJECT = 'A6B0A6C012D083E905B01'

      it('訊息（含答案與出處按鈕）都保留，下一個問題帶上一次的 session_id 與同樣的 subject', async () => {
        api.post.mockResolvedValueOnce(
          askWithSegments([seg(LESSON_A, 5, { title: '舊課堂出處' })], `答案一${CITE_12}`, 'S-same'),
        )
        api.post.mockResolvedValueOnce(askOk('答案二'))
        await mountPanel({ videoName: LESSON_A, videoFiles: [LESSON_A, LESSON_B] })
        await send('問題一')
        const before = messageTexts()
        expect(before).toHaveLength(3)

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()

        expect(messageTexts()).toEqual(before)
        expect(messageTexts()[2]).toContain('答案一')
        expect(wrapper.findAll(q('ai-source'))).toHaveLength(1)

        await send('問題二')
        expect(askCalls()).toHaveLength(2)
        expect(askCalls()[1]![1]).toEqual({
          subject: SUBJECT,
          question: '問題二',
          SessionId: 'S-same',
        })
      })

      it('沒送出的輸入文字不受影響（只有換科目才清空）', async () => {
        await mountPanel({ videoName: LESSON_A, videoFiles: [LESSON_A, LESSON_B] })
        await type('寫到一半')

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()

        expect(inputEl().value).toBe('寫到一半')
      })

      it('歷史檢視開著時換課堂：歷史檢視關閉，回到對話區', async () => {
        await mountPanel({ videoName: LESSON_A, videoFiles: [LESSON_A, LESSON_B] })
        await click('ai-history-toggle')
        expect(historyShown()).toBe(true)

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()

        expect(wrapper.find(q('ai-history')).exists()).toBe(false)
        expect(wrapper.find(q('ai-chat')).exists()).toBe(true)
        expect(wrapper.find(q('ai-chat')).isVisible()).toBe(true)
        expect(wrapper.find(q('ai-history-toggle')).attributes('aria-pressed')).not.toBe('true')
      })

      it('發問後（回應暫停）換課堂，回應之後才回來：仍顯示答案並存下 session_id', async () => {
        const asks = holdRequests(ASK)
        await mountPanel({ videoName: LESSON_A, videoFiles: [LESSON_A, LESSON_B] })
        await send('問題一')
        expect(thinking().exists()).toBe(true)

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()
        asks[0]!.resolve(askOk('換課堂前送出的答案', 'S-pending'))
        await flushPromises()

        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain('換課堂前送出的答案')
        expect(thinking().exists()).toBe(false)
        expect(sendEl().disabled).toBe(false)

        api.post.mockImplementation(async () => askOk('下一個答案'))
        await send('問題二')
        expect(askCalls().at(-1)![1]).toMatchObject({ subject: SUBJECT, SessionId: 'S-pending' })
      })

      it('換課堂後，新課堂（course_id 等於新的 videoName）的出處立刻 emit play-source，不呼叫 confirm', async () => {
        api.post.mockResolvedValueOnce(askWithSegments([seg(LESSON_B, 321)]))
        await mountPanel({ videoName: LESSON_A, videoFiles: [LESSON_A, LESSON_B] })
        await send('問題一')

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()
        await wrapper.find(q('ai-source')).trigger('click')
        await flushPromises()

        expect(wrapper.emitted('play-source')).toEqual([[LESSON_B, 321]])
        expect(confirmRequire).not.toHaveBeenCalled()
      })

      it('換課堂後，舊課堂的出處變成需要確認，不直接 emit', async () => {
        api.post.mockResolvedValueOnce(askWithSegments([seg(LESSON_A, 12)]))
        await mountPanel({ videoName: LESSON_A, videoFiles: [LESSON_A, LESSON_B] })
        await send('問題一')

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()
        await wrapper.find(q('ai-source')).trigger('click')
        await flushPromises()

        expect(confirmRequire).toHaveBeenCalledTimes(1)
        expect(wrapper.emitted('play-source') ?? []).toHaveLength(0)
      })
    })

    it.each([
      ['同一科目換課堂', 'A6B0A6C012D083E905B01A13000'],
      ['換到不同科目', 'V2'],
    ])('videoName 改變（%s）：呼叫 confirm.close，關掉開著的切換課堂確認', async (_name, next) => {
      await mountPanel({ videoName: 'A6B0A6C012D083E905B01A12000' })
      expect(confirmClose).not.toHaveBeenCalled()

      await wrapper.setProps({ videoName: next })
      await flushPromises()

      expect(confirmClose).toHaveBeenCalled()
    })

    it('videoName 設成相同的值不呼叫 confirm.close', async () => {
      await mountPanel()

      await wrapper.setProps({ videoName: 'V1' })
      await flushPromises()

      expect(confirmClose).not.toHaveBeenCalled()
    })

    it.each([
      ['videoName 改變', () => wrapper.setProps({ videoName: 'V2' })],
      ['點 ai-new-chat', () => wrapper.find(q('ai-new-chat')).trigger('click')],
    ])('發問後（回應暫停）%s，再讓回應完成：畫面只有問候語、沒有 ai-thinking，舊的 session_id 不會被存下', async (_name, reset) => {
      const asks = holdRequests(ASK)
      await mountPanel()
      await send('問題一')
      expect(thinking().exists()).toBe(true)

      await reset()
      await flushPromises()

      // 重設當下就解除發問中狀態
      expect(messages()).toHaveLength(1)
      expect(thinking().exists()).toBe(false)
      expect(sendEl().disabled).toBe(false)
      expect(inputEl().readOnly).toBe(false)

      asks[0]!.resolve(askOk('舊課堂的答案', 'S-old'))
      await flushPromises()

      expect(messages()).toHaveLength(1)
      expect(wrapper.text()).not.toContain('舊課堂的答案')
      expect(thinking().exists()).toBe(false)

      // 舊的 session_id 沒有被帶進新的對話
      api.post.mockImplementation(async () => askOk('新答案'))
      await send('問題二')
      expect(api.post).toHaveBeenLastCalledWith(
        ASK,
        expect.objectContaining({ question: '問題二', SessionId: null }),
        { timeout: API_TIMEOUT.ai },
      )
    })

    it.each([
      ['videoName 改變', () => wrapper.setProps({ videoName: 'V2' })],
      ['點 ai-new-chat', () => wrapper.find(q('ai-new-chat')).trigger('click')],
    ])('發問後（回應暫停）%s，舊請求才失敗：錯誤訊息不會推進新的對話', async (_name, reset) => {
      const asks = holdRequests(ASK)
      await mountPanel()
      await send('問題一')

      await reset()
      await flushPromises()
      asks[0]!.reject(new Error('舊請求逾時'))
      await flushPromises()

      expect(messages()).toHaveLength(1)
      expect(wrapper.text()).not.toContain('抱歉，請稍後再嘗試發問。')
      expect(thinking().exists()).toBe(false)
    })

    it('重設後立刻發新問題：舊請求完成時不會解除新請求的發問中狀態，也不會加入訊息或覆蓋 session_id', async () => {
      const asks = holdRequests(ASK)
      await mountPanel()
      await send('問題一')
      await click('ai-new-chat')
      await send('問題二')
      expect(asks).toHaveLength(2)
      expect(thinking().exists()).toBe(true)

      asks[0]!.resolve(askOk('舊答案', 'S-old'))
      await flushPromises()

      expect(thinking().exists()).toBe(true)
      expect(sendEl().disabled).toBe(true)
      expect(wrapper.text()).not.toContain('舊答案')
      expect(messages()).toHaveLength(2)

      asks[1]!.resolve(askOk('新答案', 'S-new'))
      await flushPromises()

      expect(thinking().exists()).toBe(false)
      expect(messages()).toHaveLength(3)
      expect(messages()[2]!.text()).toContain('新答案')

      api.post.mockImplementation(async () => askOk('第三個答案'))
      await send('問題三')
      expect(api.post).toHaveBeenLastCalledWith(
        ASK,
        expect.objectContaining({ question: '問題三', SessionId: 'S-new' }),
        { timeout: API_TIMEOUT.ai },
      )
    })

    it.each([
      ['歷史檢視中', true],
      ['離開歷史檢視之後', false],
    ])('發問期間開啟、離開歷史檢視不算重設：AI 回覆在%s才回來，仍加入對話並存下 session_id', async (_name, answerInHistory) => {
      const asks = holdRequests(ASK)
      await mountPanel()
      await send('問題一')
      await click('ai-history-toggle')

      if (answerInHistory) {
        asks[0]!.resolve(askOk('答案', 'S1'))
        await flushPromises()
        await click('ai-history-back')
      } else {
        await click('ai-history-back')
        asks[0]!.resolve(askOk('答案', 'S1'))
        await flushPromises()
      }

      expect(messages()).toHaveLength(3)
      expect(messages()[2]!.text()).toContain('答案')
      expect(thinking().exists()).toBe(false)
      expect(sendEl().disabled).toBe(false)

      api.post.mockImplementation(async () => askOk('第二個答案'))
      await send('問題二')
      expect(askCalls().at(-1)![1]).toMatchObject({ question: '問題二', SessionId: 'S1' })
    })
  })

  describe('對話保存與還原（依科目）', () => {
    const SUBJECT = 'A6B0A6C012D083E905B01'
    const LESSON_A = 'A6B0A6C012D083E905B01A12000'
    const LESSON_B = 'A6B0A6C012D083E905B01A13000'
    const OTHER_LESSON = 'A6B0A6C012D083E905B02A12000'
    const OTHER_SUBJECT = 'A6B0A6C012D083E905B02'
    const FILES = [LESSON_A, LESSON_B]

    const storedSource = {
      videoFile: LESSON_B,
      lesson: '5',
      title: '存檔的出處',
      seconds: 90,
      timeText: '0:01:30',
    }

    const storedConversation = (): StoredAiMessage[] => [
      { role: 'user', content: '舊問題' },
      { role: 'assistant', content: '舊答案', sources: [storedSource] },
      { role: 'user', content: '舊問題二' },
      { role: 'assistant', content: '舊答案二' },
    ]

    /** 先把對話放進 store，再掛載面板（模擬從 localStorage 還原後進入頁面） */
    const seedAndMount = async (
      subject: string,
      sessionId: string | null,
      stored: StoredAiMessage[],
      props: Record<string, unknown> = {},
    ) => {
      const pinia = createPinia()
      setActivePinia(pinia)
      useAuthStore(pinia).user = { studentpid: 's001' } as never
      useAiConversationStore().save(subject, 'S001', sessionId, stored)
      return mountPanel({ videoFiles: FILES, ...props }, pinia)
    }

    it('掛載時 store 有同科目對話：先顯示問候語，再依序顯示儲存的使用者與助教氣泡', async () => {
      await seedAndMount(SUBJECT, 'S-saved', storedConversation(), { videoName: LESSON_A })

      const list = messages()
      expect(list).toHaveLength(5)
      expect(list[0]!.classes()).toContain('is-assistant')
      expect(list[0]!.text()).toContain(GREETING)
      expect(list[1]!.classes()).toContain('is-user')
      expect(list[1]!.text()).toContain('舊問題')
      expect(list[2]!.classes()).toContain('is-assistant')
      expect(list[2]!.text()).toContain('舊答案')
      expect(list[3]!.classes()).toContain('is-user')
      expect(list[3]!.text()).toContain('舊問題二')
      expect(list[4]!.classes()).toContain('is-assistant')
      expect(list[4]!.text()).toContain('舊答案二')
    })

    it('還原的助教訊息以 ai-source 按鈕顯示出處；沒有出處的訊息沒有', async () => {
      await seedAndMount(SUBJECT, 'S-saved', storedConversation(), { videoName: LESSON_A })

      const withSource = messages()[2]!.findAll(q('ai-source'))
      expect(withSource).toHaveLength(1)
      expect(withSource[0]!.element.tagName).toBe('BUTTON')
      expect(withSource[0]!.text()).toContain('第 5 堂')
      expect(withSource[0]!.text()).toContain('0:01:30')
      expect(withSource[0]!.text()).toContain('存檔的出處')
      expect(messages()[4]!.findAll(q('ai-source'))).toHaveLength(0)
      expect(wrapper.findAll(q('ai-source'))).toHaveLength(1)
    })

    it('還原後的下一個問題帶上儲存的 SessionId，且 subject 為科目代碼', async () => {
      await seedAndMount(SUBJECT, 'S-saved', storedConversation(), { videoName: LESSON_A })
      await send('新問題')

      expect(askCalls()).toHaveLength(1)
      expect(askCalls()[0]![1]).toEqual({
        subject: SUBJECT,
        question: '新問題',
        SessionId: 'S-saved',
      })
      expect(messages()).toHaveLength(7)
    })

    it('掛載不會送出任何請求，也不會覆蓋 store 裡的對話', async () => {
      const { pinia } = await seedAndMount(SUBJECT, 'S-saved', storedConversation(), {
        videoName: LESSON_A,
      })
      const store = useAiConversationStore(pinia)

      expect(api.post).not.toHaveBeenCalled()
      expect(store.subject).toBe(SUBJECT)
      expect(store.sessionId).toBe('S-saved')
      expect(store.messages).toEqual(storedConversation())
    })

    it('store 是另一個科目的對話：只有問候語，下一個問題的 SessionId 為 null', async () => {
      await seedAndMount(OTHER_SUBJECT, 'S-other', storedConversation(), {
        videoName: LESSON_A,
      })

      expect(messages()).toHaveLength(1)
      expect(messages()[0]!.text()).toContain(GREETING)
      expect(wrapper.text()).not.toContain('舊答案')

      await send('新問題')
      expect(askCalls()[0]![1]).toEqual({ subject: SUBJECT, question: '新問題', SessionId: null })
    })

    it('store 是空的：只有問候語，下一個問題的 SessionId 為 null，掛載後 store 仍是空的', async () => {
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      const store = useAiConversationStore(pinia)

      expect(messages()).toHaveLength(1)
      expect(store.messages).toEqual([])
      expect(store.sessionId).toBeNull()

      await send('新問題')
      expect(askCalls()[0]![1]).toMatchObject({ SessionId: null })
    })

    it('store 是同科目但沒有任何訊息：只有問候語，SessionId 為 null', async () => {
      await seedAndMount(SUBJECT, null, [], { videoName: LESSON_A })

      expect(messages()).toHaveLength(1)
      await send('新問題')
      expect(askCalls()[0]![1]).toMatchObject({ SessionId: null })
    })

    it('問答後 store 存下 user 與 assistant 訊息（含出處）、session_id 與科目代碼；問候語不存', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments(
          [seg(LESSON_B, 73, { lesson: '12', title: '折舊方法', start_hms: '1:13:22' })],
          `答案甲${CITE_12}`,
          's-1',
        ),
      )
      const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
      const store = useAiConversationStore(pinia)

      await send('問題甲')

      expect(store.subject).toBe(SUBJECT)
      expect(store.sessionId).toBe('s-1')
      expect(store.messages).toEqual([
        { role: 'user', content: '問題甲' },
        {
          role: 'assistant',
          content: `答案甲${CITE_12}`,
          sources: [
            {
              videoFile: LESSON_B,
              lesson: '12',
              title: '折舊方法',
              seconds: 73,
              timeText: '1:13:22',
            },
          ],
        },
      ])
      expect(store.messages.some((m) => m.content.includes(GREETING))).toBe(false)
    })

    it('沒有出處的回答存成 { role, content }，不帶 sources', async () => {
      api.post.mockResolvedValueOnce(askOk('單純答案', 's-2'))
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      const store = useAiConversationStore(pinia)

      await send('問題')

      expect(store.messages).toEqual([
        { role: 'user', content: '問題' },
        { role: 'assistant', content: '單純答案' },
      ])
      expect(store.sessionId).toBe('s-2')
    })

    it('失敗訊息也是對話的一部分，會存進 store', async () => {
      api.post.mockRejectedValueOnce(new Error('network down'))
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      const store = useAiConversationStore(pinia)

      await send('問題')

      expect(store.subject).toBe(SUBJECT)
      expect(store.messages).toEqual([
        { role: 'user', content: '問題' },
        { role: 'assistant', content: '抱歉，請稍後再嘗試發問。' },
      ])
    })

    it('點 ai-new-chat：同一科目的 messages 變成 []、sessionId 變成 null', async () => {
      api.post.mockResolvedValue(askOk('答案', 's-1'))
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      const store = useAiConversationStore(pinia)
      await send('問題')
      expect(store.messages).toHaveLength(2)

      await click('ai-new-chat')

      expect(store.subject).toBe(SUBJECT)
      expect(store.messages).toEqual([])
      expect(store.sessionId).toBeNull()
    })

    it('還原的對話按 ai-new-chat 後：store 清空，重新掛載只有問候語', async () => {
      const { pinia } = await seedAndMount(SUBJECT, 'S-saved', storedConversation(), {
        videoName: LESSON_A,
      })
      await click('ai-new-chat')
      const store = useAiConversationStore(pinia)
      expect(store.messages).toEqual([])
      expect(store.sessionId).toBeNull()

      wrapper.unmount()
      await mountPanel({ videoName: LESSON_A }, pinia)

      expect(messages()).toHaveLength(1)
      await send('新問題')
      expect(askCalls().at(-1)![1]).toMatchObject({ SessionId: null })
    })

    it('換科目：store 的 subject 變成新科目代碼，messages 為 []、sessionId 為 null', async () => {
      api.post.mockResolvedValue(askOk('答案', 's-1'))
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      const store = useAiConversationStore(pinia)
      await send('問題')
      expect(store.messages).toHaveLength(2)

      await wrapper.setProps({ videoName: OTHER_LESSON })
      await flushPromises()

      expect(store.subject).toBe(OTHER_SUBJECT)
      expect(store.messages).toEqual([])
      expect(store.sessionId).toBeNull()
      expect(messages()).toHaveLength(1)
    })

    it('換科目後再發問：新對話存在新科目底下', async () => {
      api.post.mockResolvedValue(askOk('答案', 's-1'))
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      const store = useAiConversationStore(pinia)
      await send('問題一')

      await wrapper.setProps({ videoName: OTHER_LESSON })
      await flushPromises()
      api.post.mockResolvedValue(askOk('新科目答案', 's-new'))
      await send('問題二')

      expect(store.subject).toBe(OTHER_SUBJECT)
      expect(store.sessionId).toBe('s-new')
      expect(store.messages).toEqual([
        { role: 'user', content: '問題二' },
        { role: 'assistant', content: '新科目答案' },
      ])
    })

    it('同科目換課堂：store 保留 messages 與 session', async () => {
      api.post.mockResolvedValue(askOk('答案', 's-1'))
      const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
      const store = useAiConversationStore(pinia)
      await send('問題')
      const before = JSON.parse(JSON.stringify(store.messages))

      await wrapper.setProps({ videoName: LESSON_B })
      await flushPromises()

      expect(store.subject).toBe(SUBJECT)
      expect(store.sessionId).toBe('s-1')
      expect(store.messages).toEqual(before)
      expect(store.messages).toHaveLength(2)
    })

    it('離開再回來（unmount 後以同一 store 重新掛載）：對話與 SessionId 都回來', async () => {
      api.post.mockResolvedValueOnce(
        askWithSegments([seg(LESSON_B, 12, { title: '回來的出處' })], `答案甲${CITE_12}`, 's-1'),
      )
      const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
      await send('問題甲')
      expect(messages()).toHaveLength(3)

      wrapper.unmount()
      await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)

      expect(messages()).toHaveLength(3)
      expect(messages()[0]!.text()).toContain(GREETING)
      expect(messages()[1]!.classes()).toContain('is-user')
      expect(messages()[1]!.text()).toContain('問題甲')
      expect(messages()[2]!.classes()).toContain('is-assistant')
      expect(messages()[2]!.text()).toContain('答案甲')
      expect(messages()[2]!.findAll(q('ai-source'))).toHaveLength(1)

      api.post.mockResolvedValueOnce(askOk('答案乙'))
      await send('問題乙')
      expect(askCalls().at(-1)![1]).toEqual({
        subject: SUBJECT,
        question: '問題乙',
        SessionId: 's-1',
      })
    })

    it('離開再回來後仍可繼續累積：第二輪問答接在還原的訊息後面並存回 store', async () => {
      api.post.mockResolvedValueOnce(askOk('答案甲', 's-1'))
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      await send('問題甲')
      wrapper.unmount()

      await mountPanel({ videoName: LESSON_A }, pinia)
      api.post.mockResolvedValueOnce(askOk('答案乙', 's-1'))
      await send('問題乙')

      expect(useAiConversationStore(pinia).messages.map((m) => m.content)).toEqual([
        '問題甲',
        '答案甲',
        '問題乙',
        '答案乙',
      ])
    })

    it('以另一科目的課堂重新掛載：不顯示舊對話、SessionId 為 null', async () => {
      api.post.mockResolvedValueOnce(askOk('答案甲', 's-1'))
      const { pinia } = await mountPanel({ videoName: LESSON_A })
      await send('問題甲')
      wrapper.unmount()

      await mountPanel({ videoName: OTHER_LESSON }, pinia)

      expect(messages()).toHaveLength(1)
      await send('問題乙')
      expect(askCalls().at(-1)![1]).toEqual({
        subject: OTHER_SUBJECT,
        question: '問題乙',
        SessionId: null,
      })
    })

    it('存下的擁有者是登入學號去空白並轉大寫（" s001 " 變成 "S001"）', async () => {
      api.post.mockResolvedValueOnce(askOk('答案', 's-1'))
      const { pinia } = await mountPanel({ videoName: LESSON_A }, undefined, ' s001 ')

      await send('問題')

      expect(useAiConversationStore(pinia).owner).toBe('S001')
      expect(useAiConversationStore(pinia).messages).toHaveLength(2)
    })

    describe('擁有者與時效', () => {
      const HOUR = 60 * 60 * 1000

      /** 以指定擁有者與存檔時間放進 store，再掛載（面板登入者為 s001） */
      const seedOwnerAndMount = async (owner: string, savedAt: number) => {
        const pinia = createPinia()
        setActivePinia(pinia)
        useAuthStore(pinia).user = { studentpid: 's001' } as never
        useAiConversationStore().save(SUBJECT, owner, 'S-saved', storedConversation(), savedAt)
        return mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)
      }

      it('同一位學生、23 小時內存下的對話：還原', async () => {
        await seedOwnerAndMount('S001', Date.now() - 23 * HOUR)

        expect(messages()).toHaveLength(5)
        await send('新問題')
        expect(askCalls()[0]![1]).toMatchObject({ SessionId: 'S-saved' })
      })

      it('超過 24 小時的對話：只有問候語，SessionId 為 null', async () => {
        await seedOwnerAndMount('S001', Date.now() - 25 * HOUR)

        expect(messages()).toHaveLength(1)
        expect(wrapper.text()).not.toContain('舊答案')
        await send('新問題')
        expect(askCalls()[0]![1]).toMatchObject({ SessionId: null })
      })

      it('另一位學生存下的對話：只有問候語、SessionId 為 null，且 store 被清空', async () => {
        const { pinia } = await seedOwnerAndMount('S002', Date.now())
        const store = useAiConversationStore(pinia)

        expect(messages()).toHaveLength(1)
        expect(wrapper.text()).not.toContain('舊答案')
        expect(store.messages).toEqual([])
        expect(store.sessionId).toBeNull()
        expect(store.subject).toBe('')

        await send('新問題')
        expect(askCalls()[0]![1]).toEqual({ subject: SUBJECT, question: '新問題', SessionId: null })
      })

      it('未登入：不還原既有對話，發問後也不把新問答存進 store', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        useAiConversationStore().save(SUBJECT, 'S001', 'S-saved', storedConversation())
        await mountPanel({ videoName: LESSON_A }, pinia, null)
        const store = useAiConversationStore(pinia)

        expect(messages()).toHaveLength(1)
        await send('新問題')

        expect(askCalls()[0]![1]).toMatchObject({ SessionId: null })
        expect(messages()).toHaveLength(3)
        expect(store.messages.map((m) => m.content)).not.toContain('新問題')
      })

      it('未登入且 store 為空：發問後 store 仍是空的', async () => {
        const { pinia } = await mountPanel({ videoName: LESSON_A }, undefined, null)

        await send('新問題')

        expect(messages()).toHaveLength(3)
        expect(useAiConversationStore(pinia).messages).toEqual([])
        expect(useAiConversationStore(pinia).subject).toBe('')
      })

      it('等待回覆時登入的學生換人：這則回覆不存，store 不會以新學生的名義寫入舊對話', async () => {
        const asks = holdRequests(ASK)
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        const store = useAiConversationStore(pinia)
        await send('舊學生的問題')

        useAuthStore(pinia).user = { studentpid: 's002' } as never
        asks[0]!.resolve(askOk('舊學生的答案', 's-old'))
        await flushPromises()

        // 送出問題當下可能已存過一次（擁有者 S001）；換人後到的回覆不得再寫入
        expect(store.messages.map((m) => m.content)).not.toContain('舊學生的答案')
        expect(store.sessionId).not.toBe('s-old')
        expect(store.owner).not.toBe('S002')
        expect(store.conversationFor(SUBJECT, 'S002')).toBeNull()
      })

      it('換人後回覆才到、store 原本有舊學生的對話：不被覆寫成新學生名下的舊對話', async () => {
        const asks = holdRequests(ASK)
        const { pinia } = await seedAndMount(SUBJECT, 'S-saved', storedConversation(), {
          videoName: LESSON_A,
        })
        const store = useAiConversationStore(pinia)
        await send('問題')

        useAuthStore(pinia).user = { studentpid: 's002' } as never
        asks[0]!.resolve(askOk('晚到的答案', 's-old'))
        await flushPromises()

        expect(store.conversationFor(SUBJECT, 'S002')).toBeNull()
        expect(store.messages.map((m) => m.content)).not.toContain('晚到的答案')
      })
    })

    describe('面板卸載後才回來的回覆', () => {
      it('發問、卸載、回覆到達：問題、答案與新的 session id 仍存進 store，重新掛載就看得到', async () => {
        const asks = holdRequests(ASK)
        const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        await send('卸載前的問題')
        expect(asks).toHaveLength(1)

        wrapper.unmount()
        asks[0]!.resolve(askOk('卸載後才到的答案', 's-late'))
        await flushPromises()

        const store = useAiConversationStore(pinia)
        expect(store.subject).toBe(SUBJECT)
        expect(store.owner).toBe('S001')
        expect(store.sessionId).toBe('s-late')
        expect(store.messages).toEqual([
          { role: 'user', content: '卸載前的問題' },
          { role: 'assistant', content: '卸載後才到的答案' },
        ])

        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)
        expect(messages()).toHaveLength(3)
        expect(messages()[1]!.text()).toContain('卸載前的問題')
        expect(messages()[2]!.text()).toContain('卸載後才到的答案')
        api.post.mockResolvedValueOnce(askOk('下一個'))
        await send('下一題')
        expect(askCalls().at(-1)![1]).toMatchObject({ SessionId: 's-late' })
      })
    })

    describe('只有最後掛載的面板會存檔', () => {
      it('舊面板的回覆在新面板（同科目、同一 Pinia）掛載後才到：store 不會被寫成舊的 [問題, 答案] 與舊 session', async () => {
        const asks = holdRequests(ASK)
        const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        const store = useAiConversationStore(pinia)
        await send('q1')
        wrapper.unmount()

        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)
        asks[0]!.resolve(askOk('a1', 's-old'))
        await flushPromises()

        expect(store.messages.map((m) => m.content)).not.toContain('a1')
        expect(store.sessionId).not.toBe('s-old')
        expect(wrapper.text()).not.toContain('a1')
      })

      it('舊面板的回覆在另一科目的新面板問答之後才到：store 仍是新科目的對話', async () => {
        const asks = holdRequests(ASK)
        const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        const store = useAiConversationStore(pinia)
        await send('問題A')
        wrapper.unmount()

        await mountPanel({ videoName: OTHER_LESSON, videoFiles: FILES }, pinia)
        await send('問題B')
        expect(asks).toHaveLength(2)
        asks[1]!.resolve(askOk('答案B', 's-b'))
        await flushPromises()
        expect(store.subject).toBe(OTHER_SUBJECT)

        asks[0]!.resolve(askOk('答案A', 's-a'))
        await flushPromises()

        expect(store.subject).toBe(OTHER_SUBJECT)
        expect(store.sessionId).toBe('s-b')
        expect(store.messages).toEqual([
          { role: 'user', content: '問題B' },
          { role: 'assistant', content: '答案B' },
        ])
      })
    })

    describe('換到別的科目重新掛載會清掉舊科目', () => {
      it('A 有存檔 → 掛載 B（不發問）→ 卸載 → 掛載 A：只有問候語，SessionId 為 null', async () => {
        const { pinia } = await seedAndMount(SUBJECT, 'S-saved', storedConversation(), {
          videoName: OTHER_LESSON,
        })
        expect(messages()).toHaveLength(1)
        wrapper.unmount()

        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)

        expect(messages()).toHaveLength(1)
        expect(wrapper.text()).not.toContain('舊答案')
        await send('新問題')
        expect(askCalls()[0]![1]).toEqual({ subject: SUBJECT, question: '新問題', SessionId: null })
      })
    })

    describe('還原不更新 savedAt', () => {
      it('以 save(..., T) 放入後掛載還原：savedAt 仍是 T；之後問答才更新', async () => {
        const T = Date.now() - 60 * 60 * 1000
        const pinia = createPinia()
        setActivePinia(pinia)
        useAuthStore(pinia).user = { studentpid: 's001' } as never
        const store = useAiConversationStore(pinia)
        store.save(SUBJECT, 'S001', 'S-saved', storedConversation(), T)

        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)

        expect(messages()).toHaveLength(5)
        expect(store.savedAt).toBe(T)

        await send('新問題')
        expect(store.savedAt).toBeGreaterThan(T)
      })
    })

    describe('擁有者稍後才確定', () => {
      it('掛載時未登入（owner 為空）：只有問候語；之後登入同一位學生就還原，後續問答存在 S001 名下', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        const store = useAiConversationStore(pinia)
        store.save(SUBJECT, 'S001', 'S-saved', storedConversation())
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia, null)
        expect(messages()).toHaveLength(1)
        expect(store.owner).toBe('S001')

        useAuthStore(pinia).user = { studentpid: 's001' } as never
        await flushPromises()

        expect(messages()).toHaveLength(5)
        expect(messages()[2]!.text()).toContain('舊答案')

        await send('新問題')
        expect(askCalls()[0]![1]).toMatchObject({ SessionId: 'S-saved' })
        expect(store.owner).toBe('S001')
        expect(store.messages.map((m) => m.content)).toContain('新問題')
      })
    })

    describe('videoName 為空字串時不能發問', () => {
      it('ai-send 停用，點擊與按 Enter 都不送出', async () => {
        await mountPanel({ videoName: '', videoFiles: FILES })
        await type('問題')

        expect(sendEl().disabled).toBe(true)
        await wrapper.find(q('ai-send')).trigger('click')
        await pressKey({ key: 'Enter', isComposing: false, keyCode: 13 })
        await flushPromises()

        expect(api.post).not.toHaveBeenCalled()
        expect(messages()).toHaveLength(1)
      })

      it('videoName 有值之後 ai-send 恢復可用', async () => {
        await mountPanel({ videoName: '', videoFiles: FILES })
        await wrapper.setProps({ videoName: LESSON_A })
        await flushPromises()

        expect(sendEl().disabled).toBe(false)
      })
    })

    describe('X → 空字串 → X', () => {
      it('同一份對話：來回之後 store 仍有 X 的訊息，面板也顯示', async () => {
        const { pinia } = await seedAndMount(SUBJECT, 'S-saved', storedConversation(), {
          videoName: LESSON_A,
        })
        const store = useAiConversationStore(pinia)

        await wrapper.setProps({ videoName: '' })
        await flushPromises()
        await wrapper.setProps({ videoName: LESSON_A })
        await flushPromises()

        expect(store.subject).toBe(SUBJECT)
        expect(store.messages).toEqual(storedConversation())
        expect(messages()).toHaveLength(5)
        expect(messages()[2]!.text()).toContain('舊答案')
      })

      it('本次面板內問答過的對話：來回之後 store 仍有訊息，面板也顯示', async () => {
        api.post.mockResolvedValue(askOk('答案甲', 's-1'))
        const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        const store = useAiConversationStore(pinia)
        await send('問題甲')

        await wrapper.setProps({ videoName: '' })
        await flushPromises()
        await wrapper.setProps({ videoName: LESSON_A })
        await flushPromises()

        expect(store.messages.map((m) => m.content)).toEqual(['問題甲', '答案甲'])
        expect(store.sessionId).toBe('s-1')
        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain('答案甲')
      })
    })

    describe('videoName 先是空字串（影片資料尚未載入）', () => {
      it('空字串時不還原也不清除；之後同科目的代碼出現才還原，store 沒有被清掉', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        useAuthStore(pinia).user = { studentpid: 's001' } as never
        const store = useAiConversationStore(pinia)
        store.save(SUBJECT, 'S001', 'S-saved', storedConversation())
        await mountPanel({ videoName: '', videoFiles: FILES }, pinia)

        expect(messages()).toHaveLength(1)
        expect(store.subject).toBe(SUBJECT)
        expect(store.messages).toEqual(storedConversation())
        expect(store.sessionId).toBe('S-saved')

        await wrapper.setProps({ videoName: LESSON_A })
        await flushPromises()

        expect(messages()).toHaveLength(5)
        expect(messages()[2]!.text()).toContain('舊答案')
        expect(store.subject).toBe(SUBJECT)
        expect(store.sessionId).toBe('S-saved')
        expect(store.messages).toEqual(storedConversation())

        await send('新問題')
        expect(askCalls()[0]![1]).toEqual({
          subject: SUBJECT,
          question: '新問題',
          SessionId: 'S-saved',
        })
      })

      it('空字串之後變成另一科目的代碼：不還原原科目的對話，只有問候語', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        useAuthStore(pinia).user = { studentpid: 's001' } as never
        useAiConversationStore(pinia).save(SUBJECT, 'S001', 'S-saved', storedConversation())
        await mountPanel({ videoName: '', videoFiles: FILES }, pinia)

        await wrapper.setProps({ videoName: OTHER_LESSON })
        await flushPromises()

        expect(messages()).toHaveLength(1)
        expect(wrapper.text()).not.toContain('舊答案')
        await send('新問題')
        expect(askCalls()[0]![1]).toEqual({
          subject: OTHER_SUBJECT,
          question: '新問題',
          SessionId: null,
        })
      })
    })

    describe('store 內容損毀', () => {
      const corrupt = (messagesValue: unknown[]) => {
        const pinia = createPinia()
        setActivePinia(pinia)
        useAuthStore(pinia).user = { studentpid: 's001' } as never
        useAiConversationStore(pinia).$patch({
          subject: SUBJECT,
          owner: 'S001',
          sessionId: 'S-saved',
          savedAt: Date.now(),
          messages: messagesValue as never,
        })
        return pinia
      }

      it('messages 含 null、content 不是字串、sources 格式不對：不拋錯，有效的訊息照常顯示', async () => {
        const pinia = corrupt([
          null,
          { role: 'user', content: '有效的問題' },
          { role: 'assistant', content: 12345 },
          { role: 'assistant', content: '有效的答案', sources: 'bad' },
          { role: 'assistant', content: '有壞出處的答案', sources: [null, { title: 1 }, 'x'] },
          'string',
        ])

        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)

        const texts = messageTexts().join('\n')
        expect(texts).toContain(GREETING)
        expect(texts).toContain('有效的問題')
        expect(texts).toContain('有效的答案')
        expect(texts).toContain('有壞出處的答案')
        expect(texts).not.toContain('12345')
        expect(wrapper.findAll(q('ai-source'))).toHaveLength(0)
      })

      it('損毀之後仍可發問並存進 store', async () => {
        const pinia = corrupt([null, { role: 'user', content: '有效的問題' }, { content: 5 }])
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)
        api.post.mockResolvedValueOnce(askOk('新答案', 's-new'))

        await send('新問題')

        const store = useAiConversationStore(pinia)
        expect(store.sessionId).toBe('s-new')
        expect(store.owner).toBe('S001')
        expect(store.messages.map((m) => m.content)).toEqual(
          expect.arrayContaining(['新問題', '新答案']),
        )
        expect(messageTexts().join('\n')).toContain('新答案')
      })
    })
  })

  describe('關閉', () => {
    it('點 ai-close：uiStore.isAiPanelOpen 為假，對話不會被清掉', async () => {
      const { ui } = await mountPanel()
      ui.openAiPanel()
      await send('問題一')
      expect(ui.isAiPanelOpen).toBe(true)

      await click('ai-close')

      expect(ui.isAiPanelOpen).toBe(false)
      expect(messages()).toHaveLength(3)
    })

    it('點 ai-close：呼叫 confirm.close 一次，關掉開著的切換課堂確認', async () => {
      await mountPanel()
      expect(confirmClose).not.toHaveBeenCalled()

      await click('ai-close')

      expect(confirmClose).toHaveBeenCalledTimes(1)
    })

    describe('焦點交還給頂部列的 AI助教 按鈕', () => {
      /** 在 document.body 放一顆頂部列按鈕的替身；面板只負責在關閉後把焦點交給它 */
      const addTopbarAi = (style?: string) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.setAttribute('data-testid', 'topbar-ai')
        if (style) button.setAttribute('style', style)
        document.body.appendChild(button)
        return button
      }

      /** 按 ai-close 並等兩個 nextTick（焦點在關閉之後的 nextTick 才交還） */
      const closeAndSettle = async () => {
        await wrapper.find(q('ai-close')).trigger('click')
        await nextTick()
        await nextTick()
      }

      // 對按鈕的 focus 方法加 spy；spy 預設會呼叫原本的 focus，所以 activeElement 的斷言照常成立。
      // 在 afterEach 還原，案例失敗時也不會留下替身
      let focusSpy: ReturnType<typeof vi.spyOn> | undefined

      afterEach(() => {
        focusSpy?.mockRestore()
        focusSpy = undefined
      })

      it('點 ai-close：isAiPanelOpen 為假，document.activeElement 是頂部列的 topbar-ai 按鈕，且以 preventScroll 取得焦點', async () => {
        const topbarAi = addTopbarAi()
        focusSpy = vi.spyOn(topbarAi, 'focus')
        try {
          const { ui } = await mountPanel()
          ui.openAiPanel()

          await closeAndSettle()

          expect(ui.isAiPanelOpen).toBe(false)
          expect(document.activeElement).toBe(topbarAi)
          // 看課頁的頂部列不固定，窄螢幕開啟面板時按鈕在畫面外：預設的 focus() 會把頁面瞬間捲回頂端
          expect(focusSpy).toHaveBeenCalledTimes(1)
          expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
        } finally {
          topbarAi.remove()
        }
      })

      it('頁面上沒有 topbar-ai 按鈕時點 ai-close 不拋錯，面板照常關閉', async () => {
        const { ui } = await mountPanel()
        ui.openAiPanel()
        expect(document.querySelector('[data-testid="topbar-ai"]')).toBeNull()
        // 事件處理中拋出的錯誤會交給應用程式的 errorHandler
        const onError = vi.fn()
        wrapper.vm.$.appContext.config.errorHandler = onError

        await closeAndSettle()

        expect(onError).not.toHaveBeenCalled()
        expect(ui.isAiPanelOpen).toBe(false)
      })

      it('topbar-ai 按鈕是 display: none 時略過（防禦性分支），不把焦點交給看不見的按鈕', async () => {
        const hiddenTopbarAi = addTopbarAi('display: none')
        try {
          const { ui } = await mountPanel()
          ui.openAiPanel()

          await closeAndSettle()

          expect(ui.isAiPanelOpen).toBe(false)
          expect(document.activeElement).not.toBe(hiddenTopbarAi)
        } finally {
          hiddenTopbarAi.remove()
        }
      })
    })
  })

  describe('捲動', () => {
    const SCROLL_HEIGHT = 777

    beforeEach(() => {
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get: () => SCROLL_HEIGHT,
      })
    })

    afterEach(() => {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollHeight
    })

    /** 對話區：實際捲動的容器 */
    const chat = () => wrapper.find('[data-testid="ai-chat"]').element as HTMLElement

    it('新訊息加入後（學生的提問與 AI 的回覆）都捲到 ai-chat 的底部', async () => {
      const asks = holdRequests(ASK)
      await mountPanel()
      chat().scrollTop = 0
      expect(chat().scrollTop).toBe(0)

      await send('問題一')
      expect(chat().scrollTop).toBe(SCROLL_HEIGHT)

      chat().scrollTop = 0
      asks[0]!.resolve(askOk('答案', 'S1'))
      await flushPromises()
      expect(messages()).toHaveLength(3)
      expect(chat().scrollTop).toBe(SCROLL_HEIGHT)
    })

    it('uiStore.isAiPanelOpen 由假變真時 ai-chat 捲到底部（面板隱藏期間收到的回覆，重新開啟就看得到）', async () => {
      const { ui } = await mountPanel()
      expect(ui.isAiPanelOpen).toBe(false)
      chat().scrollTop = 0

      ui.openAiPanel()
      await flushPromises()

      expect(chat().scrollTop).toBe(SCROLL_HEIGHT)
    })
  })

  describe('歷史檢視', () => {
    const HISTORY_PAYLOAD = { video_name: 'V1', course_seq: 0, source: 1, page: 1, per_page: 100 }

    it('點 ai-history-toggle：post 以 /ai-talk/history 與固定 payload 呼叫，載入中有 ai-history-loading', async () => {
      holdRequests(HISTORY)
      await mountPanel()
      await click('ai-history-toggle')

      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.post).toHaveBeenCalledWith(HISTORY, HISTORY_PAYLOAD)
      expect(historyShown()).toBe(true)
      expect(wrapper.find(q('ai-history-loading')).exists()).toBe(true)
      expect(wrapper.find(q('ai-history-loading')).isVisible()).toBe(true)
      expect(wrapper.find(q('ai-history-empty')).exists()).toBe(false)
      expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)
      expect(wrapper.find(q('ai-history-toggle')).attributes('aria-pressed')).toBe('true')
      expect(wrapper.find(q('ai-history-back')).text()).toBe('返回對話')
    })

    it('videoName 超過 21 字元時 video_name 只取前 21 字元（科目代碼）', async () => {
      const lesson = 'A6B0A6C012D083E905B01A12000' // 27 字元
      expect(lesson).toHaveLength(27)
      await mountPanel({ videoName: lesson })
      await click('ai-history-toggle')

      expect(historyCalls()).toHaveLength(1)
      expect(historyCalls()[0]![1]).toEqual({
        video_name: lesson.slice(0, 21),
        course_seq: 0,
        source: 1,
        page: 1,
        per_page: 100,
      })
      expect((historyCalls()[0]![1] as { video_name: string }).video_name).toHaveLength(21)
    })

    it('videoName 為空字串：進入歷史檢視不送出 /ai-talk/history，立即顯示空狀態', async () => {
      await mountPanel({ videoName: '' })
      await click('ai-history-toggle')

      expect(historyCalls()).toHaveLength(0)
      expect(api.post).not.toHaveBeenCalled()
      expect(historyShown()).toBe(true)
      expect(wrapper.find(q('ai-history-empty')).exists()).toBe(true)
      expect(wrapper.find(q('ai-history-empty')).text()).toBe('本科目還沒有科目問答紀錄')
      expect(wrapper.find(q('ai-history-loading')).exists()).toBe(false)
      expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)
      expect(historyItems()).toHaveLength(0)
    })

    it('videoName 為空字串：重複進入歷史檢視也都不送請求，返回對話正常', async () => {
      await mountPanel({ videoName: '' })
      await click('ai-history-toggle')
      await click('ai-history-back')
      expect(historyShown()).toBe(false)
      await click('ai-history-toggle')

      expect(historyCalls()).toHaveLength(0)
      expect(wrapper.find(q('ai-history-empty')).exists()).toBe(true)
    })

    it.each(['100', '123_9', '0', 'abc', ''])(
      'courseSeq prop 為 %j 時不影響 payload：course_seq 固定為 0、source 固定為 1',
      async (courseSeq) => {
        await mountPanel({ courseSeq })
        await click('ai-history-toggle')

        expect(historyCalls()).toHaveLength(1)
        expect(historyCalls()[0]![1]).toEqual(HISTORY_PAYLOAD)
      },
    )

    describe('解析與呈現', () => {
      const items: HistoryItem[] = [
        student('學生問題 A'),
        { role: 0, context: '學生問題 B' },
        { role_text: 'ai', role: 1, context: '**AI 答案**' },
      ]

      it.each([
        ['陣列', (list: HistoryItem[]) => list],
        ['{ list }', (list: HistoryItem[]) => ({ list })],
        [
          '{ list, pagination }',
          (list: HistoryItem[]) => ({
            list,
            pagination: { current_page: 1, per_page: 100, total: list.length, last_page: 1 },
          }),
        ],
      ])('回應 data 為 %s：顯示 ai-history-item，role_text 為 student 與 role 為 0 都是 is-user', async (_name, wrap) => {
        api.post.mockImplementation(async () => historyOk(wrap(items)))
        await mountPanel()
        await click('ai-history-toggle')

        const list = historyItems()
        expect(list).toHaveLength(3)
        expect(list[0]!.classes()).toContain('is-user')
        expect(list[0]!.text()).toContain('學生問題 A')
        expect(list[1]!.classes()).toContain('is-user')
        expect(list[1]!.text()).toContain('學生問題 B')
        expect(list[2]!.classes()).toContain('is-assistant')
        expect(list[2]!.classes()).not.toContain('is-user')
        // AI 內容以 markdown 呈現
        expect(list[2]!.find('strong').exists()).toBe(true)
        expect(list[2]!.find('strong').text()).toBe('AI 答案')
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(false)
        expect(wrapper.find(q('ai-history-empty')).exists()).toBe(false)
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)
      })

      it('role_text 與 role 都不是學生的項目為 is-assistant；沒有 context 的項目內容為空', async () => {
        api.post.mockImplementation(async () =>
          historyOk([{ context: '沒有角色欄位' }, { role: 1 }, { role_text: 'student' }]),
        )
        await mountPanel()
        await click('ai-history-toggle')

        const list = historyItems()
        expect(list).toHaveLength(3)
        expect(list[0]!.classes()).toContain('is-assistant')
        expect(list[0]!.text()).toContain('沒有角色欄位')
        expect(list[1]!.classes()).toContain('is-assistant')
        expect(list[2]!.classes()).toContain('is-user')
        expect(list[2]!.text()).not.toContain('undefined')
        expect(list[2]!.text()).not.toContain('null')
      })

      it('學生項目的內容以純文字顯示：context 為 <b>粗體</b> 時沒有 b 元素，文字含字面的標籤', async () => {
        api.post.mockImplementation(async () =>
          historyOk([student('<b>粗體</b>'), { role_text: 'ai', role: 1, context: '**AI 答案**' }]),
        )
        await mountPanel()
        await click('ai-history-toggle')

        const item = historyItems()[0]!
        expect(item.classes()).toContain('is-user')
        expect(item.find('b').exists()).toBe(false)
        expect(item.text()).toContain('<b>粗體</b>')
      })

      it.each([
        ['空陣列', []],
        ['{ list: [] }', { list: [] }],
        ['沒有 list 的物件', {}],
      ])('回應 data 為 %s：顯示 ai-history-empty「本科目還沒有科目問答紀錄」', async (_name, data) => {
        api.post.mockImplementation(async () => historyOk(data))
        await mountPanel()
        await click('ai-history-toggle')

        expect(wrapper.find(q('ai-history-empty')).exists()).toBe(true)
        expect(wrapper.find(q('ai-history-empty')).text()).toBe('本科目還沒有科目問答紀錄')
        expect(historyItems()).toHaveLength(0)
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(false)
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)
      })

      it('載入完成後 ai-history-loading 消失', async () => {
        const hist = holdRequests(HISTORY)
        await mountPanel()
        await click('ai-history-toggle')
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(true)

        hist[0]!.resolve(historyOk([student('問題')]))
        await flushPromises()

        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(false)
        expect(historyItems()).toHaveLength(1)
      })
    })

    describe('失敗與重試', () => {
      it.each([
        ['error_code 為 1', () => Promise.resolve({ data: { error_code: 1, message: '後端內部訊息' } })],
        ['post 拒絕', () => Promise.reject(new Error('後端內部訊息'))],
      ])('%s：顯示 ai-history-error「讀取失敗，請稍後再試」與重試按鈕，沒有項目也沒有 loading', async (_name, respond) => {
        api.post.mockImplementation(respond)
        await mountPanel()
        await click('ai-history-toggle')

        expect(wrapper.find(q('ai-history-error')).exists()).toBe(true)
        expect(wrapper.find(q('ai-history-error')).text()).toContain('讀取失敗，請稍後再試')
        expect(wrapper.find(q('ai-history-error')).text()).not.toContain('後端內部訊息')
        const retry = wrapper.find(q('ai-history-retry'))
        expect(retry.exists()).toBe(true)
        expect(retry.element.tagName).toBe('BUTTON')
        expect(retry.attributes('type')).toBe('button')
        expect(retry.text()).toBe('重試')
        expect(historyItems()).toHaveLength(0)
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(false)
        expect(wrapper.find(q('ai-history-empty')).exists()).toBe(false)
      })

      it('點 ai-history-retry：再送一次相同的請求，成功後顯示項目並移除錯誤', async () => {
        api.post.mockRejectedValueOnce(new Error('network down'))
        api.post.mockResolvedValueOnce(historyOk([student('重試後的問題')]))
        await mountPanel()
        await click('ai-history-toggle')
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(true)
        expect(historyCalls()).toHaveLength(1)

        await click('ai-history-retry')

        expect(historyCalls()).toHaveLength(2)
        expect(historyCalls()[1]).toEqual([HISTORY, HISTORY_PAYLOAD])
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)
        expect(historyTexts()).toHaveLength(1)
        expect(historyTexts()[0]).toContain('重試後的問題')
      })

      it('重試期間顯示 ai-history-loading，不再顯示錯誤；重試仍失敗則回到錯誤狀態', async () => {
        api.post.mockRejectedValueOnce(new Error('first'))
        await mountPanel()
        await click('ai-history-toggle')
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(true)

        const hist = holdRequests(HISTORY)
        await click('ai-history-retry')
        expect(hist).toHaveLength(1)
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(true)
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)

        hist[0]!.reject(new Error('second'))
        await flushPromises()
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(false)
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(true)
      })
    })

    describe('檢視切換', () => {
      it('歷史檢視時對話區與輸入列以 v-show 隱藏（不卸載），改顯示 ai-history', async () => {
        api.post.mockResolvedValueOnce(askOk('答案', 'S1'))
        await mountPanel()
        await send('問題一')

        await click('ai-history-toggle')

        expect(historyShown()).toBe(true)
        expect(messages()).toHaveLength(3)
        expect(messages()[0]!.isVisible()).toBe(false)
        expect(wrapper.find(q('ai-input')).exists()).toBe(true)
        expect(wrapper.find(q('ai-input')).isVisible()).toBe(false)
        expect(wrapper.find(q('ai-send')).exists()).toBe(true)
        expect(wrapper.find(q('ai-send')).isVisible()).toBe(false)
      })

      it('點 ai-history-back：對話內容與進入歷史前完全相同，輸入列回來，session_id 不受影響', async () => {
        api.post.mockResolvedValue(askOk('答案', 'S1'))
        await mountPanel()
        await send('問題一')
        const before = messages().map((m) => [m.text(), [...m.classes()].sort().join(' ')])

        await click('ai-history-toggle')
        await type('在歷史檢視中留下的草稿')
        await click('ai-history-back')

        expect(historyShown()).toBe(false)
        expect(messages().map((m) => [m.text(), [...m.classes()].sort().join(' ')])).toEqual(before)
        expect(messages()[0]!.isVisible()).toBe(true)
        expect(wrapper.find(q('ai-input')).isVisible()).toBe(true)
        expect(wrapper.find(q('ai-history-toggle')).attributes('aria-pressed')).not.toBe('true')

        await send('問題二')
        expect(askCalls()[1]![1]).toMatchObject({ SessionId: 'S1' })
      })

      it('再按一次 ai-history-toggle 也回到對話', async () => {
        await mountPanel()
        await click('ai-history-toggle')
        expect(historyShown()).toBe(true)
        expect(wrapper.find(q('ai-history-toggle')).attributes('aria-pressed')).toBe('true')

        await click('ai-history-toggle')

        expect(historyShown()).toBe(false)
        expect(messages()[0]!.isVisible()).toBe(true)
        expect(wrapper.find(q('ai-history-toggle')).attributes('aria-pressed')).not.toBe('true')
      })

      it('每次進入歷史檢視都重新送出請求', async () => {
        await mountPanel()
        await click('ai-history-toggle')
        await click('ai-history-back')
        await click('ai-history-toggle')
        await click('ai-history-toggle')
        await click('ai-history-toggle')

        expect(historyCalls()).toHaveLength(3)
        for (const call of historyCalls()) {
          expect(call).toEqual([HISTORY, HISTORY_PAYLOAD])
        }
      })

      it('videoName 改變時離開歷史檢視並重設對話', async () => {
        api.post.mockImplementation(async (url: string) =>
          url === HISTORY ? historyOk([student('V1 的紀錄')]) : askOk('答案', 'S1'),
        )
        await mountPanel()
        await send('問題一')
        await click('ai-history-toggle')
        expect(historyShown()).toBe(true)

        await wrapper.setProps({ videoName: 'V2' })
        await flushPromises()

        expect(historyShown()).toBe(false)
        expect(messages()).toHaveLength(1)
        expect(messages()[0]!.isVisible()).toBe(true)
        expect(wrapper.find(q('ai-input')).isVisible()).toBe(true)
      })

      it('在歷史檢視中點 ai-new-chat：離開歷史檢視，回到只有問候語的對話', async () => {
        api.post.mockImplementation(async (url: string) =>
          url === HISTORY ? historyOk([student('舊紀錄')]) : askOk('答案', 'S1'),
        )
        await mountPanel()
        await send('問題一')
        await click('ai-history-toggle')
        expect(historyShown()).toBe(true)

        await click('ai-new-chat')

        expect(historyShown()).toBe(false)
        expect(messages()).toHaveLength(1)
        expect(messages()[0]!.isVisible()).toBe(true)
      })
    })

    describe('過期回應', () => {
      it('進入歷史（回應暫停）→ 點 ai-history-back → 讓回應完成 → 再進入歷史：顯示的是第二次請求的結果', async () => {
        const hist = holdRequests(HISTORY)
        await mountPanel()
        await click('ai-history-toggle')
        expect(hist).toHaveLength(1)

        await click('ai-history-back')
        hist[0]!.resolve(historyOk([student('第一次請求的結果')]))
        await flushPromises()
        // 過期的回應不能把畫面拉回歷史檢視
        expect(historyShown()).toBe(false)
        expect(messages()[0]!.isVisible()).toBe(true)

        await click('ai-history-toggle')
        expect(hist).toHaveLength(2)
        expect(historyCalls()).toHaveLength(2)
        // 第二次請求還沒回來：不能顯示第一次的結果
        expect(historyItems()).toHaveLength(0)
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(true)

        hist[1]!.resolve(historyOk([student('第二次請求的結果')]))
        await flushPromises()

        expect(historyTexts()).toHaveLength(1)
        expect(historyTexts()[0]).toContain('第二次請求的結果')
        expect(wrapper.text()).not.toContain('第一次請求的結果')
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(false)
      })

      it('第一次請求的回應晚於第二次請求：畫面維持第二次的結果', async () => {
        const hist = holdRequests(HISTORY)
        await mountPanel()
        await click('ai-history-toggle')
        await click('ai-history-back')
        await click('ai-history-toggle')
        expect(hist).toHaveLength(2)

        hist[1]!.resolve(historyOk([student('第二次請求的結果')]))
        await flushPromises()
        hist[0]!.resolve(historyOk([student('第一次請求的結果')]))
        await flushPromises()

        expect(historyTexts()).toHaveLength(1)
        expect(historyTexts()[0]).toContain('第二次請求的結果')
        expect(wrapper.text()).not.toContain('第一次請求的結果')
      })

      it('離開歷史檢視後，舊請求才失敗：再次進入時不會直接顯示錯誤', async () => {
        const hist = holdRequests(HISTORY)
        await mountPanel()
        await click('ai-history-toggle')
        await click('ai-history-back')
        await click('ai-history-toggle')

        hist[0]!.reject(new Error('舊請求逾時'))
        await flushPromises()

        expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(true)
      })

      it('歷史請求進行中 videoName 改變：舊回應不改變畫面，再進入時以新課堂重新讀取並顯示新結果', async () => {
        const hist = holdRequests(HISTORY)
        await mountPanel({ videoName: 'V1' })
        await click('ai-history-toggle')
        expect(hist).toHaveLength(1)

        await wrapper.setProps({ videoName: 'V2' })
        await flushPromises()
        expect(historyShown()).toBe(false)

        hist[0]!.resolve(historyOk([student('V1 的紀錄')]))
        await flushPromises()
        expect(historyShown()).toBe(false)
        expect(messages()).toHaveLength(1)

        await click('ai-history-toggle')
        expect(hist).toHaveLength(2)
        expect(historyCalls()[1]).toEqual([
          HISTORY,
          { video_name: 'V2', course_seq: 0, source: 1, page: 1, per_page: 100 },
        ])
        hist[1]!.resolve(historyOk([student('V2 的紀錄')]))
        await flushPromises()

        expect(historyTexts()).toHaveLength(1)
        expect(historyTexts()[0]).toContain('V2 的紀錄')
        expect(wrapper.text()).not.toContain('V1 的紀錄')
      })

      it('歷史請求進行中點 ai-new-chat：離開歷史檢視，晚到的歷史回應不改變畫面', async () => {
        const hist = holdRequests(HISTORY)
        await mountPanel()
        await click('ai-history-toggle')

        await click('ai-new-chat')
        expect(historyShown()).toBe(false)

        hist[0]!.resolve(historyOk([student('晚到的紀錄')]))
        await flushPromises()

        expect(historyShown()).toBe(false)
        expect(messages()).toHaveLength(1)
        expect(messages()[0]!.isVisible()).toBe(true)
      })

      it('重試之後，先前的歷史回應不得改變畫面', async () => {
        const hist = holdRequests(HISTORY)
        await mountPanel()
        await click('ai-history-toggle') // 請求 1：之後變成過期
        await click('ai-history-back')
        await click('ai-history-toggle') // 請求 2：失敗
        expect(hist).toHaveLength(2)
        hist[1]!.reject(new Error('失敗'))
        await flushPromises()
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(true)

        await click('ai-history-retry') // 請求 3
        expect(hist).toHaveLength(3)
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(true)

        hist[0]!.resolve(historyOk([student('請求 1 的結果')]))
        await flushPromises()
        expect(historyItems()).toHaveLength(0)
        expect(wrapper.find(q('ai-history-loading')).exists()).toBe(true)
        expect(wrapper.find(q('ai-history-error')).exists()).toBe(false)

        hist[2]!.resolve(historyOk([student('請求 3 的結果')]))
        await flushPromises()
        expect(historyTexts()).toHaveLength(1)
        expect(historyTexts()[0]).toContain('請求 3 的結果')
        expect(wrapper.text()).not.toContain('請求 1 的結果')
      })
    })
  })

  describe('科目問答找不到資料時改問本堂課（fallback）', () => {
    const LESSON_ASK = '/ai-talk/ask'
    const NOT_FOUND = '目前在課程中找不到相關資料'
    const NOTE = '本科目找不到相關資料，以下依本堂課內容回答'
    const ASK_FAILED = '抱歉，請稍後再嘗試發問。'
    const LESSON_ANSWER = '本堂課的答案'
    const SUBJECT = 'A6B0A6C012D083E905B01'
    const LESSON_A = 'A6B0A6C012D083E905B01A12000'
    const LESSON_B = 'A6B0A6C012D083E905B01A13000'
    const FILES = [LESSON_A, LESSON_B]

    const lessonOk = (answer?: string, sessionId?: string) => ({
      data: {
        error_code: 0,
        data: { ...(answer === undefined ? {} : { answer }), session_id: sessionId },
      },
    })

    /**
     * 依路徑分流：askSubject 預設一律回「找不到」；/ai-talk/ask 預設回成功。
     * ask / lesson 傳函式可依呼叫次序（從 1 起算）決定回應，函式丟錯或回傳被拒絕的 Promise 即為失敗
     */
    const routeApi = (
      opts: {
        ask?: (n: number) => unknown
        lesson?: (n: number, body: Record<string, unknown>) => unknown
      } = {},
    ) => {
      let askN = 0
      let lessonN = 0
      api.post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
        if (url === ASK) {
          askN += 1
          return opts.ask ? opts.ask(askN) : askOk(NOT_FOUND, 'S-ask')
        }
        if (url === LESSON_ASK) {
          lessonN += 1
          return opts.lesson ? opts.lesson(lessonN, body) : lessonOk(LESSON_ANSWER, 'L1')
        }
        if (url === HISTORY) return historyOk([])
        throw new Error(`unexpected POST ${url}`)
      })
    }

    const lessonCalls = () => api.post.mock.calls.filter((call) => call[0] === LESSON_ASK)
    const lessonSessionIds = () =>
      lessonCalls().map((call) => (call[1] as { session_id: unknown }).session_id)
    const note = () => wrapper.find('.ai-fallback-note')

    describe('觸發條件與請求內容', () => {
      it('答案含「找不到相關資料」：POST /ai-talk/ask 一次，body 為 video_name 等四個欄位', async () => {
        routeApi()
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(1)
        expect(lessonCalls()[0]![0]).toBe(LESSON_ASK)
        expect(lessonCalls()[0]![1]).toEqual({
          video_name: 'V1',
          course_seq: '100',
          question: '問題一',
          session_id: null,
        })
      })

      it('video_name 是完整的 videoName（不是前 21 碼的科目代碼），course_seq 是 courseSeq', async () => {
        routeApi()
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES, courseSeq: '777' })
        await send('問題一')

        expect(lessonCalls()[0]![1]).toEqual({
          video_name: LESSON_A,
          course_seq: '777',
          question: '問題一',
          session_id: null,
        })
      })

      it('「找不到相關資料」夾在較長的答案中間也會觸發', async () => {
        routeApi({ ask: () => askOk(`抱歉，${NOT_FOUND}，請換個問法。`, 'S-ask') })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(1)
      })

      it('先呼叫 askSubject，再呼叫 /ai-talk/ask', async () => {
        routeApi()
        await mountPanel()
        await send('問題一')

        expect(api.post.mock.calls.map((call) => call[0])).toEqual([ASK, LESSON_ASK])
      })

      it.each([
        ['一般答案', askOk('這是科目裡的答案', 'S1')],
        ['空答案', askOk('', 'S1')],
        ['缺少 answer', askOk(undefined, 'S1')],
        ['error_code 不為 0', { data: { error_code: 75, answer: NOT_FOUND } }],
      ])('答案不觸發（%s）：不呼叫 /ai-talk/ask', async (_name, response) => {
        routeApi({ ask: () => response })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(0)
        expect(note().exists()).toBe(false)
      })

      const plainAnswer = (segments: unknown) => ({
        data: { session_id: 'S-ask', subject: 'V1', answer: '科目裡的答案', segments },
      })

      it.each([
        ['缺少 segments', undefined],
        ['segments 為 null', null],
        ['segments 為空陣列', []],
        ['segments 不是陣列（物件）', { course_id: 'V1', start_seconds: 5 }],
        ['segments 不是陣列（字串）', 'abc'],
      ])('答案沒有標記但%s：改問本堂課，顯示本堂課的答案與提示', async (_name, segments) => {
        routeApi({ ask: () => plainAnswer(segments) })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(1)
        expect(lessonCalls()[0]![1]).toEqual({
          video_name: 'V1',
          course_seq: '100',
          question: '問題一',
          session_id: null,
        })
        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain(LESSON_ANSWER)
        expect(messages()[2]!.text()).not.toContain('科目裡的答案')
        expect(note().text()).toBe(NOTE)
      })

      it.each([
        ['一筆', [seg('V1', 5)]],
        ['兩筆', [seg('V1', 5), seg('V2', 6)]],
      ])('答案沒有標記且有 %s segments：不呼叫 /ai-talk/ask，顯示原始答案', async (_name, segs) => {
        routeApi({ ask: () => plainAnswer(segs) })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(0)
        expect(note().exists()).toBe(false)
        expect(messages()[2]!.text()).toContain('科目裡的答案')
      })

      it('segments 有內容但全部無效（沒有 course_id）：以陣列長度計，不呼叫 /ai-talk/ask', async () => {
        routeApi({ ask: () => plainAnswer([seg(undefined, 5), seg('', 6)]) })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(0)
        expect(note().exists()).toBe(false)
        expect(messages()[2]!.text()).toContain('科目裡的答案')
      })

      it('答案沒有標記、segments 為空，且本堂課問答失敗：顯示原始答案，沒有提示也沒有失敗文字', async () => {
        routeApi({
          ask: () => plainAnswer([]),
          lesson: () => Promise.reject(new Error('逾時')),
        })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(1)
        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain('科目裡的答案')
        expect(note().exists()).toBe(false)
        expect(wrapper.text()).not.toContain(ASK_FAILED)
      })

      it('空答案且 segments 為空：仍只顯示「無法回答」，不呼叫 /ai-talk/ask', async () => {
        routeApi({ ask: () => ({ data: { answer: '', segments: [] } }) })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(0)
        expect(messages()[2]!.text()).toContain('抱歉，我無法回答這個問題。')
      })

      it('askSubject 請求本身失敗：不呼叫 /ai-talk/ask，照舊顯示發問失敗', async () => {
        routeApi({ ask: () => Promise.reject(new Error('down')) })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(0)
        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain(ASK_FAILED)
      })
    })

    describe('fallback 成功', () => {
      it('只加入一則助教訊息：顯示本堂課的答案與提示，沒有出處，也不顯示原本的「找不到」文字', async () => {
        routeApi({ ask: () => askWithSegments([seg('V1', 5)], `${NOT_FOUND}${CITE_12}`, 'S-ask') })
        await mountPanel()
        await send('問題一')

        expect(messages()).toHaveLength(3)
        const answer = messages()[2]!
        expect(answer.classes()).toContain('is-assistant')
        expect(answer.text()).toContain(LESSON_ANSWER)
        expect(wrapper.text()).not.toContain(NOT_FOUND)
        expect(answer.findAll(q('ai-source'))).toHaveLength(0)
        expect(answer.find('.ai-sources').exists()).toBe(false)
        expect(answer.text()).not.toContain('出處')
      })

      it('提示元素 .ai-fallback-note 在該則助教訊息內，文字恰為固定說明；整個面板只有一個', async () => {
        routeApi()
        await mountPanel()
        await send('問題一')

        expect(wrapper.findAll('.ai-fallback-note')).toHaveLength(1)
        expect(messages()[2]!.find('.ai-fallback-note').exists()).toBe(true)
        expect(note().text()).toBe(NOTE)
        expect(messages()[0]!.find('.ai-fallback-note').exists()).toBe(false)
        expect(messages()[1]!.find('.ai-fallback-note').exists()).toBe(false)
      })

      it('本堂課的答案以 markdown 轉成 HTML', async () => {
        routeApi({ lesson: () => lessonOk('**重點**\n第二行', 'L1') })
        await mountPanel()
        await send('問題一')

        expect(messages()[2]!.find('strong').text()).toBe('重點')
        expect(messages()[2]!.find('br').exists()).toBe(true)
      })

      it('發問中狀態在整段結束後解除，可以再發問', async () => {
        routeApi()
        await mountPanel()
        await send('問題一')

        expect(thinking().exists()).toBe(false)
        expect(sendEl().disabled).toBe(false)
        expect(inputEl().readOnly).toBe(false)
      })

      it('一般答案的訊息沒有提示；fallback 之後的一般答案也沒有', async () => {
        routeApi({ ask: (n) => (n === 1 ? askOk(NOT_FOUND, 'S-ask') : askOk('科目答案', 'S-ask')) })
        await mountPanel()
        await send('問題一')
        await send('問題二')

        expect(messages()).toHaveLength(5)
        expect(messages()[2]!.find('.ai-fallback-note').exists()).toBe(true)
        expect(messages()[4]!.find('.ai-fallback-note').exists()).toBe(false)
        expect(wrapper.findAll('.ai-fallback-note')).toHaveLength(1)
      })

      it('askSubject 的 session 不受影響：fallback 之後的下一題仍帶 askSubject 的 SessionId', async () => {
        routeApi()
        await mountPanel()
        await send('問題一')
        await send('問題二')

        expect(askCalls().map((call) => (call[1] as { SessionId: unknown }).SessionId)).toEqual([
          null,
          'S-ask',
        ])
      })
    })

    describe('fallback 失敗：維持原本 askSubject 的答案', () => {
      it.each([
        ['請求被拒絕', () => Promise.reject(new Error('逾時'))],
        ['error_code 不為 0', () => ({ data: { error_code: 5, message: '內部訊息' } })],
        ['答案是空字串', () => lessonOk('', 'L1')],
        ['答案是空白', () => lessonOk('   ', 'L1')],
        ['缺少 answer', () => lessonOk(undefined, 'L1')],
        ['缺少 data', () => ({ data: { error_code: 0 } })],
        ['答案又含「找不到相關資料」', () => lessonOk('本堂課也找不到相關資料', 'L1')],
      ])('%s：只加入一則原始答案，沒有提示，也不是通用失敗文字', async (_name, lesson) => {
        routeApi({ lesson })
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()).toHaveLength(1)
        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.classes()).toContain('is-assistant')
        expect(messages()[2]!.text()).toContain(NOT_FOUND)
        expect(note().exists()).toBe(false)
        expect(wrapper.text()).not.toContain(ASK_FAILED)
        expect(wrapper.text()).not.toContain('內部訊息')
        expect(thinking().exists()).toBe(false)
        expect(sendEl().disabled).toBe(false)
        expect(inputEl().readOnly).toBe(false)
      })

      it('失敗後可以再發問（失敗的請求沒有 session_id 可存，下一次仍送 null）', async () => {
        routeApi({
          lesson: (n) =>
            n === 1 ? Promise.reject(new Error('逾時')) : lessonOk(LESSON_ANSWER, 'L2'),
        })
        await mountPanel()
        await send('問題一')
        await send('問題二')

        expect(lessonSessionIds()).toEqual([null, null])
        expect(messages()).toHaveLength(5)
        expect(messages()[4]!.text()).toContain(LESSON_ANSWER)
      })

      it('失敗時存進 store 的是原始答案，不帶 lessonFallback', async () => {
        routeApi({ lesson: () => Promise.reject(new Error('逾時')) })
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')

        const stored = useAiConversationStore(pinia).messages
        expect(stored).toEqual([
          { role: 'user', content: '問題一' },
          { role: 'assistant', content: NOT_FOUND },
        ])
        expect(stored[1]).not.toHaveProperty('lessonFallback')
      })
    })

    describe('單堂問答的 session_id', () => {
      it('第一次 fallback 送 null；同一 videoName 的第二次 fallback 送第一次回傳的 session_id', async () => {
        routeApi({ lesson: (n) => lessonOk(LESSON_ANSWER, `L${n}`) })
        await mountPanel()
        await send('問題一')
        await send('問題二')
        await send('問題三')

        expect(lessonSessionIds()).toEqual([null, 'L1', 'L2'])
      })

      it('回應沒有 session_id 時，沿用先前存下的', async () => {
        routeApi({ lesson: (n) => lessonOk(LESSON_ANSWER, n === 1 ? 'L1' : undefined) })
        await mountPanel()
        await send('問題一')
        await send('問題二')
        await send('問題三')

        expect(lessonSessionIds()).toEqual([null, 'L1', 'L1'])
      })

      it('同科目換課堂（videoName 改變、前 21 碼相同）：下一次 fallback 送 null 與新的 video_name', async () => {
        routeApi({ lesson: (n) => lessonOk(LESSON_ANSWER, `L${n}`) })
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        await send('問題一')
        await send('問題二')
        expect(lessonSessionIds()).toEqual([null, 'L1'])

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()
        await send('問題三')

        expect(lessonSessionIds()).toEqual([null, 'L1', null])
        expect(lessonCalls()[2]![1]).toMatchObject({ video_name: LESSON_B })
        // askSubject 仍沿用同一個科目對話
        expect(askCalls().at(-1)![1]).toMatchObject({ subject: SUBJECT, SessionId: 'S-ask' })
      })

      it('換回原本的課堂也不會找回舊的單堂 session_id', async () => {
        routeApi({ lesson: (n) => lessonOk(LESSON_ANSWER, `L${n}`) })
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        await send('問題一')
        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()
        await send('問題二')
        await wrapper.setProps({ videoName: LESSON_A })
        await flushPromises()
        await send('問題三')

        expect(lessonSessionIds()).toEqual([null, null, null])
      })

      it('點「新對話」之後送 null', async () => {
        routeApi({ lesson: (n) => lessonOk(LESSON_ANSWER, `L${n}`) })
        await mountPanel()
        await send('問題一')
        await send('問題二')
        expect(lessonSessionIds()).toEqual([null, 'L1'])

        await click('ai-new-chat')
        await send('問題三')

        expect(lessonSessionIds()).toEqual([null, 'L1', null])
      })

      it('換科目之後送 null', async () => {
        routeApi({ lesson: (n) => lessonOk(LESSON_ANSWER, `L${n}`) })
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        await send('問題一')

        await wrapper.setProps({ videoName: 'A6B0A6C012D083E905B02A12000' })
        await flushPromises()
        await send('問題二')

        expect(lessonSessionIds()).toEqual([null, null])
      })
    })

    describe('過期的回應', () => {
      it('/ai-talk/ask 等待中點「新對話」：之後的成功回應不加入訊息、不顯示提示', async () => {
        routeApi()
        const lessons = holdRequests(LESSON_ASK)
        await mountPanel()
        await send('問題一')
        expect(lessons).toHaveLength(1)

        await click('ai-new-chat')
        expect(messages()).toHaveLength(1)

        lessons[0]!.resolve(lessonOk(LESSON_ANSWER, 'L-old'))
        await flushPromises()

        expect(messages()).toHaveLength(1)
        expect(wrapper.text()).not.toContain(LESSON_ANSWER)
        expect(note().exists()).toBe(false)
        expect(thinking().exists()).toBe(false)
      })

      it('/ai-talk/ask 等待中點「新對話」：之後失敗的回應也不加入訊息（連原始答案都不加）', async () => {
        routeApi()
        const lessons = holdRequests(LESSON_ASK)
        await mountPanel()
        await send('問題一')

        await click('ai-new-chat')
        lessons[0]!.reject(new Error('逾時'))
        await flushPromises()

        expect(messages()).toHaveLength(1)
        expect(wrapper.text()).not.toContain(NOT_FOUND)
        expect(wrapper.text()).not.toContain(ASK_FAILED)
      })

      it('過期的回應不會寫進 store，也不會污染新對話的 session_id', async () => {
        routeApi()
        const lessons = holdRequests(LESSON_ASK)
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')
        await click('ai-new-chat')

        lessons[0]!.resolve(lessonOk(LESSON_ANSWER, 'L-old'))
        await flushPromises()

        expect(useAiConversationStore(pinia).messages).toEqual([])

        // 新對話的 fallback 不得帶舊請求回傳的 session_id
        routeApi({ lesson: () => lessonOk(LESSON_ANSWER, 'L-new') })
        await send('問題二')
        expect(lessonSessionIds().at(-1)).toBeNull()
      })

      it('重設後立刻發新問題：舊請求完成不會解除新請求的發問中狀態，也不會加入訊息', async () => {
        routeApi()
        const lessons = holdRequests(LESSON_ASK)
        await mountPanel()
        await send('問題一')
        await click('ai-new-chat')
        await send('問題二')
        expect(lessons).toHaveLength(2)
        expect(thinking().exists()).toBe(true)

        lessons[0]!.resolve(lessonOk('舊的單堂答案', 'L-old'))
        await flushPromises()

        expect(thinking().exists()).toBe(true)
        expect(sendEl().disabled).toBe(true)
        expect(wrapper.text()).not.toContain('舊的單堂答案')
        expect(messages()).toHaveLength(2)

        lessons[1]!.resolve(lessonOk('新的單堂答案', 'L-new'))
        await flushPromises()

        expect(thinking().exists()).toBe(false)
        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain('新的單堂答案')
        expect(wrapper.findAll('.ai-fallback-note')).toHaveLength(1)
      })

      it('同科目換課堂：等待中換課堂，單堂答案不顯示，改顯示原本的答案與出處，沒有提示', async () => {
        routeApi({
          ask: () => askWithSegments([seg(LESSON_A, 5)], `${NOT_FOUND}${CITE_12}`, 'S-ask'),
        })
        const lessons = holdRequests(LESSON_ASK)
        const { pinia } = await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        await send('問題一')

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()
        lessons[0]!.resolve(lessonOk(LESSON_ANSWER, 'L1'))
        await flushPromises()

        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain(NOT_FOUND)
        expect(messages()[2]!.findAll(q('ai-source'))).toHaveLength(1)
        expect(wrapper.text()).not.toContain(LESSON_ANSWER)
        expect(note().exists()).toBe(false)
        expect(thinking().exists()).toBe(false)
        expect(useAiConversationStore(pinia).messages.at(-1)).not.toHaveProperty('lessonFallback')
      })
    })

    describe('發問中狀態', () => {
      it('/ai-talk/ask 等待中仍是發問中：ai-thinking 存在、輸入框 readonly、發送停用，Enter 不會送第二次', async () => {
        routeApi()
        const lessons = holdRequests(LESSON_ASK)
        await mountPanel()
        await send('問題一')

        expect(lessons).toHaveLength(1)
        expect(thinking().exists()).toBe(true)
        expect(wrapper.find(q('ai-input')).attributes('readonly')).toBeDefined()
        expect(wrapper.find(q('ai-send')).attributes('disabled')).toBeDefined()
        // askSubject 已回來但還沒有任何助教訊息
        expect(messages()).toHaveLength(2)

        inputEl().value = '問題二'
        inputEl().dispatchEvent(new Event('input', { bubbles: true }))
        await pressKey({ key: 'Enter', isComposing: false, keyCode: 13 })
        expect(askCalls()).toHaveLength(1)
        expect(lessons).toHaveLength(1)

        lessons[0]!.resolve(lessonOk(LESSON_ANSWER, 'L1'))
        await flushPromises()

        expect(thinking().exists()).toBe(false)
        expect(wrapper.find(q('ai-input')).attributes('readonly')).toBeUndefined()
        expect(wrapper.find(q('ai-send')).attributes('disabled')).toBeUndefined()
        expect(messages()).toHaveLength(3)
      })

      it('/ai-talk/ask 失敗時同樣在失敗後才解除', async () => {
        routeApi()
        const lessons = holdRequests(LESSON_ASK)
        await mountPanel()
        await send('問題一')
        expect(sendEl().disabled).toBe(true)

        lessons[0]!.reject(new Error('逾時'))
        await flushPromises()

        expect(thinking().exists()).toBe(false)
        expect(sendEl().disabled).toBe(false)
        expect(inputEl().readOnly).toBe(false)
        expect(messages()).toHaveLength(3)
      })

      it('/ai-talk/ask 的請求帶 API_TIMEOUT.ai 的逾時設定', async () => {
        routeApi()
        await mountPanel()
        await send('問題一')

        expect(lessonCalls()[0]![2]).toEqual({ timeout: API_TIMEOUT.ai })
      })
    })

    describe('保存與還原', () => {
      it('store 裡 fallback 的助教訊息帶 lessonFallback: true；使用者訊息沒有這個鍵', async () => {
        routeApi()
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')

        const stored = useAiConversationStore(pinia).messages
        expect(stored).toEqual([
          { role: 'user', content: '問題一' },
          { role: 'assistant', content: LESSON_ANSWER, lessonFallback: true },
        ])
        expect(stored[0]).not.toHaveProperty('lessonFallback')
        expect(stored[1]!.lessonFallback).toBe(true)
        expect(stored[1]).not.toHaveProperty('sources')
      })

      it('一般答案存進 store 沒有 lessonFallback 鍵', async () => {
        routeApi({ ask: () => askOk('科目答案', 'S-ask') })
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')

        expect(useAiConversationStore(pinia).messages[1]).not.toHaveProperty('lessonFallback')
      })

      it('store 的 sessionId 仍是 askSubject 的 session_id，不是單堂問答的', async () => {
        routeApi()
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')

        expect(useAiConversationStore(pinia).sessionId).toBe('S-ask')
      })

      it('重新掛載（同 Pinia）還原後：fallback 訊息仍有提示，其他訊息沒有', async () => {
        routeApi({ ask: (n) => (n === 1 ? askOk(NOT_FOUND, 'S-ask') : askOk('科目答案', 'S-ask')) })
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')
        await send('問題二')

        wrapper.unmount()
        await mountPanel({ videoName: LESSON_A }, pinia)

        expect(messages()).toHaveLength(5)
        expect(wrapper.findAll('.ai-fallback-note')).toHaveLength(1)
        expect(messages()[2]!.find('.ai-fallback-note').text()).toBe(NOTE)
        expect(messages()[2]!.text()).toContain(LESSON_ANSWER)
        expect(messages()[4]!.find('.ai-fallback-note').exists()).toBe(false)
        expect(messages()[0]!.find('.ai-fallback-note').exists()).toBe(false)
      })

      it('由 store 預先放入 lessonFallback 訊息再掛載：顯示提示', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        useAuthStore(pinia).user = { studentpid: 's001' } as never
        useAiConversationStore().save(SUBJECT, 'S001', 'S-saved', [
          { role: 'user', content: '舊問題' },
          { role: 'assistant', content: '舊的單堂答案', lessonFallback: true },
        ])
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES }, pinia)

        expect(messages()).toHaveLength(3)
        expect(messages()[2]!.text()).toContain('舊的單堂答案')
        expect(note().text()).toBe(NOTE)
      })

      it('還原後再發問，store 仍保留先前訊息的 lessonFallback', async () => {
        routeApi({ ask: (n) => (n === 1 ? askOk(NOT_FOUND, 'S-ask') : askOk('科目答案', 'S-ask')) })
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')
        wrapper.unmount()
        await mountPanel({ videoName: LESSON_A }, pinia)
        await send('問題二')

        const stored = useAiConversationStore(pinia).messages
        expect(stored).toHaveLength(4)
        expect(stored[1]).toEqual({
          role: 'assistant',
          content: LESSON_ANSWER,
          lessonFallback: true,
        })
        expect(stored[3]).not.toHaveProperty('lessonFallback')
      })

      it('點「新對話」後 store 清空，重新掛載沒有提示', async () => {
        routeApi()
        const { pinia } = await mountPanel({ videoName: LESSON_A })
        await send('問題一')
        await click('ai-new-chat')
        expect(useAiConversationStore(pinia).messages).toEqual([])

        wrapper.unmount()
        await mountPanel({ videoName: LESSON_A }, pinia)

        expect(messages()).toHaveLength(1)
        expect(note().exists()).toBe(false)
      })

      it('同科目換課堂保留 fallback 訊息與提示', async () => {
        routeApi()
        await mountPanel({ videoName: LESSON_A, videoFiles: FILES })
        await send('問題一')

        await wrapper.setProps({ videoName: LESSON_B })
        await flushPromises()

        expect(messages()).toHaveLength(3)
        expect(note().text()).toBe(NOTE)
      })
    })
  })
})
