import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import PlayerToolArea from '~/components/player/PlayerToolArea.vue'

// 各子元件與影片插槽的掛載次數：用來確認「第一次開啟才掛載」與「關閉、切換後不卸載」
const mounted = vi.hoisted(() => ({ outline: 0, quiz: 0, notes: 0, video: 0 }))

vi.mock('~/components/player/CourseOutline.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'CourseOutline',
      props: { videoName: { type: String, default: '' } },
      setup() {
        mounted.outline++
        return () => h('div', { 'data-testid': 'outline-stub' })
      },
    }),
  }
})

vi.mock('~/components/player/QuizPlayer.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'QuizPlayer',
      props: {
        videoName: { type: String, default: '' },
        subjectString: { type: String, default: '' },
        courseSeq: { type: String, default: '' },
        courName: { type: String, default: '' },
      },
      setup() {
        mounted.quiz++
        return () => h('div', { 'data-testid': 'quiz-stub' })
      },
    }),
  }
})

// 筆記替身帶一個文字框，用來模擬尚未儲存的草稿
vi.mock('~/components/player/NoteTaker.vue', async () => {
  const { defineComponent, h, ref } = await import('vue')
  return {
    default: defineComponent({
      name: 'NoteTaker',
      props: {
        subjectString: { type: String, default: '' },
        courseSeq: { type: String, default: '' },
        videoName: { type: String, default: '' },
        currentTime: { type: Number, default: 0 },
      },
      emits: ['jump'],
      setup() {
        mounted.notes++
        const draft = ref('')
        return () =>
          h('textarea', {
            'data-testid': 'note-draft',
            value: draft.value,
            onInput: (event: Event) => {
              draft.value = (event.target as HTMLTextAreaElement).value
            },
          })
      },
    }),
  }
})

/** 影片插槽內容：以掛載次數確認開關工具時影片不會被重建 */
const VideoProbe = defineComponent({
  name: 'VideoProbe',
  setup() {
    mounted.video++
    return () => h('div', { 'data-testid': 'slot-video' }, '影片區')
  },
})

const baseProps = {
  videoName: 'V1',
  subjectString: 'SUBJ',
  courseSeq: '100',
  courName: '科目 老師 第1堂',
  currentTime: 12,
}

const TOOLS = [
  { key: 'outline', label: '重點摘要' },
  { key: 'quiz', label: '隨堂測驗' },
  { key: 'notes', label: '電子筆記' },
] as const

const q = (id: string) => `[data-testid="${id}"]`

/** 單欄（工具面板在影片下方）與兩欄（面板蓋在影片上）的分界 */
const NARROW_QUERY = '(max-width: 1023px)'

// happy-dom 預設視窗寬 1024px，上述查詢不符合（桌面）；需要窄螢幕的案例自行模擬並在 afterEach 還原
const originalMatchMedia = window.matchMedia

describe('PlayerToolArea', () => {
  let wrapper: VueWrapper

  const mountArea = (props: Record<string, unknown> = {}) => {
    wrapper = mount(PlayerToolArea, {
      props: { ...baseProps, ...props },
      slots: { default: () => h(VideoProbe) },
      attachTo: document.body,
    })
    return wrapper
  }

  const root = () => wrapper.find(q('player-tool-area'))
  const click = (id: string) => wrapper.find(q(id)).trigger('click')

  /** 存在於 DOM 且可見 */
  const expectVisible = (id: string) => {
    const el = wrapper.find(q(id))
    expect(el.exists(), `${id} 應存在`).toBe(true)
    expect(el.isVisible(), `${id} 應可見`).toBe(true)
  }

  /** 仍存在於 DOM（沒有被卸載），但被 v-show 隱藏 */
  const expectHiddenButMounted = (id: string) => {
    const el = wrapper.find(q(id))
    expect(el.exists(), `${id} 應仍在 DOM 中`).toBe(true)
    expect(el.isVisible(), `${id} 應被隱藏`).toBe(false)
  }

  const pressed = () =>
    TOOLS.map((tool) => wrapper.find(q(`tool-btn-${tool.key}`)).attributes('aria-pressed'))

  beforeEach(() => {
    mounted.outline = 0
    mounted.quiz = 0
    mounted.notes = 0
    mounted.video = 0
  })

  afterEach(() => {
    wrapper?.unmount()
    document.body.innerHTML = ''
  })

  describe('預設與結構', () => {
    it('預設：tool-panel 不可見、三顆按鈕 aria-pressed="false"、沒有任何 tool-content-*', () => {
      mountArea()
      expectHiddenButMounted('tool-panel')
      expect(pressed()).toEqual(['false', 'false', 'false'])
      for (const tool of TOOLS) {
        expect(wrapper.find(q(`tool-content-${tool.key}`)).exists()).toBe(false)
      }
      expect(root().classes()).not.toContain('has-open-tool')
    })

    it('根元素是 data-testid="player-tool-area"、class 為 player-tool-area', () => {
      mountArea()
      expect(root().exists()).toBe(true)
      expect(wrapper.element).toBe(root().element)
      expect(root().classes()).toContain('player-tool-area')
    })

    it('hideTools 預設為假：渲染 tool-buttons，內含三顆 type="button" 的按鈕與正確文字', () => {
      mountArea()
      const bar = wrapper.find(q('tool-buttons'))
      expect(bar.exists()).toBe(true)
      expect(bar.findAll('button')).toHaveLength(3)
      for (const tool of TOOLS) {
        const button = wrapper.find(q(`tool-btn-${tool.key}`))
        expect(button.exists()).toBe(true)
        expect(button.element.tagName).toBe('BUTTON')
        expect(button.attributes('type')).toBe('button')
        expect(button.text()).toBe(tool.label)
        expect(bar.find(q(`tool-btn-${tool.key}`)).exists()).toBe(true)
      }
    })

    it('工具面板是 section.tool-panel，關閉鈕是 type="button"、aria-label 為「關閉」', () => {
      mountArea()
      const panel = wrapper.find(q('tool-panel'))
      expect(panel.element.tagName).toBe('SECTION')
      expect(panel.classes()).toContain('tool-panel')
      const close = wrapper.find(q('tool-panel-close'))
      expect(close.exists()).toBe(true)
      expect(close.element.tagName).toBe('BUTTON')
      expect(close.attributes('type')).toBe('button')
      expect(close.attributes('aria-label')).toBe('關閉')
      expect(panel.find(q('tool-panel-title')).element.tagName).toBe('H2')
    })
  })

  describe('開關與切換', () => {
    it('點 tool-btn-notes：面板可見、標題「電子筆記」、按鈕 is-active 與 aria-pressed="true"、根元素有 has-open-tool', async () => {
      mountArea()
      await click('tool-btn-notes')

      expectVisible('tool-panel')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe('電子筆記')
      const button = wrapper.find(q('tool-btn-notes'))
      expect(button.classes()).toContain('is-active')
      expect(button.attributes('aria-pressed')).toBe('true')
      expect(root().classes()).toContain('has-open-tool')
      expectVisible('tool-content-notes')
    })

    it('再點一次同一顆按鈕：面板不可見，按鈕回到未選中，根元素沒有 has-open-tool', async () => {
      mountArea()
      await click('tool-btn-notes')
      expectVisible('tool-panel')

      await click('tool-btn-notes')
      expectHiddenButMounted('tool-panel')
      const button = wrapper.find(q('tool-btn-notes'))
      expect(button.classes()).not.toContain('is-active')
      expect(button.attributes('aria-pressed')).toBe('false')
      expect(root().classes()).not.toContain('has-open-tool')
    })

    it.each(TOOLS)('點 tool-btn-$key：面板標題為「$label」，只有這顆按鈕選中', async ({ key, label }) => {
      mountArea()
      await click(`tool-btn-${key}`)

      expectVisible('tool-panel')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe(label)
      expectVisible(`tool-content-${key}`)
      expect(pressed()).toEqual(TOOLS.map((tool) => (tool.key === key ? 'true' : 'false')))
      expect(wrapper.find(q('tool-buttons')).findAll('.is-active')).toHaveLength(1)
    })

    it('點 tool-btn-quiz 再點 tool-btn-outline：標題「重點摘要」，tool-content-quiz 仍存在但不可見', async () => {
      mountArea()
      await click('tool-btn-quiz')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe('隨堂測驗')
      expectVisible('tool-content-quiz')

      await click('tool-btn-outline')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe('重點摘要')
      expectVisible('tool-panel')
      expectVisible('tool-content-outline')
      expectHiddenButMounted('tool-content-quiz')
      // 同時只開一個工具
      expect(pressed()).toEqual(['true', 'false', 'false'])
      expect(wrapper.find(q('tool-btn-quiz')).classes()).not.toContain('is-active')
    })

    it('一次最多開一個工具：依序開啟三個工具後只有最後一個內容可見', async () => {
      mountArea()
      await click('tool-btn-outline')
      await click('tool-btn-quiz')
      await click('tool-btn-notes')

      expectVisible('tool-content-notes')
      expectHiddenButMounted('tool-content-outline')
      expectHiddenButMounted('tool-content-quiz')
      expect(pressed()).toEqual(['false', 'false', 'true'])
    })

    it('點 tool-panel-close：面板不可見，已掛載的 tool-content-* 仍存在，按鈕回到未選中', async () => {
      mountArea()
      await click('tool-btn-quiz')
      await click('tool-btn-notes')

      await click('tool-panel-close')

      expectHiddenButMounted('tool-panel')
      expectHiddenButMounted('tool-content-quiz')
      expectHiddenButMounted('tool-content-notes')
      expect(wrapper.find(q('tool-content-outline')).exists()).toBe(false)
      expect(pressed()).toEqual(['false', 'false', 'false'])
      expect(root().classes()).not.toContain('has-open-tool')
    })

    it('關閉後可再用同一顆按鈕重新開啟', async () => {
      mountArea()
      await click('tool-btn-outline')
      await click('tool-panel-close')
      expectHiddenButMounted('tool-panel')

      await click('tool-btn-outline')
      expectVisible('tool-panel')
      expectVisible('tool-content-outline')
    })
  })

  describe('掛載與保留', () => {
    it('每個工具第一次開啟時才掛載，沒開過的工具不渲染', async () => {
      mountArea()
      expect([mounted.outline, mounted.quiz, mounted.notes]).toEqual([0, 0, 0])

      await click('tool-btn-quiz')
      expect([mounted.outline, mounted.quiz, mounted.notes]).toEqual([0, 1, 0])
      expect(wrapper.find(q('tool-content-quiz')).exists()).toBe(true)
      expect(wrapper.find(q('tool-content-outline')).exists()).toBe(false)
      expect(wrapper.find(q('tool-content-notes')).exists()).toBe(false)

      await click('tool-btn-notes')
      expect([mounted.outline, mounted.quiz, mounted.notes]).toEqual([0, 1, 1])
      expect(wrapper.find(q('tool-content-outline')).exists()).toBe(false)
    })

    it('來回切換與關閉不會重新掛載已開過的工具', async () => {
      mountArea()
      await click('tool-btn-outline')
      await click('tool-btn-quiz')
      await click('tool-btn-notes')
      await click('tool-btn-outline')
      await click('tool-panel-close')
      await click('tool-btn-quiz')
      await click('tool-btn-quiz')
      await click('tool-btn-notes')

      expect([mounted.outline, mounted.quiz, mounted.notes]).toEqual([1, 1, 1])
    })

    it('筆記草稿保留：開啟電子筆記、關閉、再開啟，NoteTaker 是同一個實例（掛載次數為 1）', async () => {
      mountArea()
      await click('tool-btn-notes')
      expect(mounted.notes).toBe(1)
      const draftBefore = wrapper.find(q('note-draft'))
      await draftBefore.setValue('尚未儲存的草稿')

      await click('tool-panel-close')
      await click('tool-btn-notes')

      expect(mounted.notes).toBe(1)
      expect(wrapper.findAllComponents({ name: 'NoteTaker' })).toHaveLength(1)
      const draftAfter = wrapper.find(q('note-draft'))
      expect(draftAfter.element).toBe(draftBefore.element)
      expect((draftAfter.element as HTMLTextAreaElement).value).toBe('尚未儲存的草稿')
      expectVisible('tool-content-notes')
    })

    it('切到別的工具再切回電子筆記，草稿仍在', async () => {
      mountArea()
      await click('tool-btn-notes')
      await wrapper.find(q('note-draft')).setValue('寫到一半的筆記')

      await click('tool-btn-quiz')
      await click('tool-btn-notes')

      expect(mounted.notes).toBe(1)
      expect((wrapper.find(q('note-draft')).element as HTMLTextAreaElement).value).toBe(
        '寫到一半的筆記',
      )
    })

    it('開關工具時影片插槽不會重新掛載，也不會移進工具面板', async () => {
      mountArea()
      expect(mounted.video).toBe(1)
      const videoBefore = wrapper.find(q('slot-video')).element

      await click('tool-btn-notes')
      await click('tool-btn-quiz')
      await click('tool-panel-close')
      await wrapper.setProps({ hideTools: true })
      await wrapper.setProps({ hideTools: false })

      expect(mounted.video).toBe(1)
      expect(wrapper.find(q('slot-video')).element).toBe(videoBefore)
      expect(wrapper.find('.tool-panel [data-testid="slot-video"]').exists()).toBe(false)
    })
  })

  describe('hideTools', () => {
    it('hideTools 為真：沒有 tool-buttons、面板不可見', () => {
      mountArea({ hideTools: true })
      expect(wrapper.find(q('tool-buttons')).exists()).toBe(false)
      for (const tool of TOOLS) {
        expect(wrapper.find(q(`tool-btn-${tool.key}`)).exists()).toBe(false)
      }
      expectHiddenButMounted('tool-panel')
    })

    it('開啟工具後 hideTools 變真：按鈕列與面板隱藏，已掛載的工具不卸載', async () => {
      mountArea()
      await click('tool-btn-notes')
      await wrapper.find(q('note-draft')).setValue('草稿')
      expectVisible('tool-panel')

      await wrapper.setProps({ hideTools: true })

      expect(wrapper.find(q('tool-buttons')).exists()).toBe(false)
      expectHiddenButMounted('tool-panel')
      expectHiddenButMounted('tool-content-notes')
      expect(mounted.notes).toBe(1)
    })

    it('hideTools 從真變回假：原本開啟的工具重新可見，按鈕列回來，草稿仍在', async () => {
      mountArea()
      await click('tool-btn-notes')
      await wrapper.find(q('note-draft')).setValue('草稿')
      await wrapper.setProps({ hideTools: true })
      expectHiddenButMounted('tool-panel')

      await wrapper.setProps({ hideTools: false })

      expect(wrapper.find(q('tool-buttons')).exists()).toBe(true)
      expectVisible('tool-panel')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe('電子筆記')
      expectVisible('tool-content-notes')
      const button = wrapper.find(q('tool-btn-notes'))
      expect(button.classes()).toContain('is-active')
      expect(button.attributes('aria-pressed')).toBe('true')
      expect(mounted.notes).toBe(1)
      expect((wrapper.find(q('note-draft')).element as HTMLTextAreaElement).value).toBe('草稿')
    })

    it('沒有開啟任何工具時 hideTools 變真再變假：面板仍然不可見', async () => {
      mountArea()
      await wrapper.setProps({ hideTools: true })
      await wrapper.setProps({ hideTools: false })

      expect(wrapper.find(q('tool-buttons')).exists()).toBe(true)
      expectHiddenButMounted('tool-panel')
      expect(pressed()).toEqual(['false', 'false', 'false'])
    })

    it('hideTools 期間影片插槽仍然顯示', async () => {
      mountArea({ hideTools: true })
      expectVisible('slot-video')
      expect(wrapper.find('.tool-stage [data-testid="slot-video"]').exists()).toBe(true)
    })
  })

  describe('事件與屬性', () => {
    it("NoteTaker 發出 jump(42, 'x')：元件發出 jump，參數只有 [42]", async () => {
      mountArea()
      await click('tool-btn-notes')

      wrapper.findComponent({ name: 'NoteTaker' }).vm.$emit('jump', 42, 'x')

      expect(wrapper.emitted('jump')).toEqual([[42]])
    })

    it('NoteTaker 連續發出 jump：每一次都轉發', async () => {
      mountArea()
      await click('tool-btn-notes')
      const notes = wrapper.findComponent({ name: 'NoteTaker' })

      notes.vm.$emit('jump', 5)
      notes.vm.$emit('jump', 0)

      expect(wrapper.emitted('jump')).toEqual([[5], [0]])
    })

    it('props 正確轉交給 CourseOutline、QuizPlayer、NoteTaker', async () => {
      mountArea()
      await click('tool-btn-outline')
      await click('tool-btn-quiz')
      await click('tool-btn-notes')

      expect(wrapper.findComponent({ name: 'CourseOutline' }).props()).toEqual({ videoName: 'V1' })
      expect(wrapper.findComponent({ name: 'QuizPlayer' }).props()).toEqual({
        videoName: 'V1',
        subjectString: 'SUBJ',
        courseSeq: '100',
        courName: '科目 老師 第1堂',
      })
      expect(wrapper.findComponent({ name: 'NoteTaker' }).props()).toEqual({
        subjectString: 'SUBJ',
        courseSeq: '100',
        videoName: 'V1',
        currentTime: 12,
      })
    })

    it('props 變更時（切換課堂、播放時間前進）子元件即時收到新值，工具面板維持開啟', async () => {
      mountArea()
      await click('tool-btn-outline')
      await click('tool-btn-quiz')
      await click('tool-btn-notes')

      await wrapper.setProps({
        videoName: 'V2',
        courName: '科目 老師 第2堂',
        currentTime: 99,
      })

      expect(wrapper.findComponent({ name: 'CourseOutline' }).props('videoName')).toBe('V2')
      const quiz = wrapper.findComponent({ name: 'QuizPlayer' })
      expect(quiz.props('videoName')).toBe('V2')
      expect(quiz.props('courName')).toBe('科目 老師 第2堂')
      const notes = wrapper.findComponent({ name: 'NoteTaker' })
      expect(notes.props('videoName')).toBe('V2')
      expect(notes.props('currentTime')).toBe(99)
      // 切換課堂不重新掛載工具，也不關閉面板
      expect([mounted.outline, mounted.quiz, mounted.notes]).toEqual([1, 1, 1])
      expectVisible('tool-panel')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe('電子筆記')
    })
  })

  describe('電子筆記的時間跳轉', () => {
    let narrow: boolean

    beforeEach(() => {
      narrow = false
      const matchMedia = vi.fn((query: string) => ({
        matches: query === NARROW_QUERY ? narrow : false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      }))
      vi.stubGlobal('matchMedia', matchMedia)
      window.matchMedia = matchMedia as unknown as typeof window.matchMedia
    })

    afterEach(() => {
      vi.unstubAllGlobals()
      window.matchMedia = originalMatchMedia
    })

    /** 開啟電子筆記，由 NoteTaker 發出 jump(42)，等畫面與焦點更新 */
    const jumpFromNotes = async () => {
      mountArea()
      await click('tool-btn-notes')
      expectVisible('tool-panel')

      wrapper.findComponent({ name: 'NoteTaker' }).vm.$emit('jump', 42)
      await nextTick()
      await nextTick()
    }

    it('桌面（matchMedia 不符合）：emit jump 為 [42]，之後工具面板關閉、內容仍保留、焦點回到 tool-btn-notes', async () => {
      narrow = false
      await jumpFromNotes()

      expect(wrapper.emitted('jump')).toEqual([[42]])
      expectHiddenButMounted('tool-panel')
      expectHiddenButMounted('tool-content-notes')
      expect(wrapper.find(q('tool-btn-notes')).attributes('aria-pressed')).toBe('false')
      expect(wrapper.find(q('tool-btn-notes')).classes()).not.toContain('is-active')
      expect(root().classes()).not.toContain('has-open-tool')
      expect(document.activeElement).toBe(wrapper.find(q('tool-btn-notes')).element)
    })

    it('桌面：跳轉關閉面板後筆記草稿仍在，再點電子筆記重新開啟，NoteTaker 沒有重新掛載', async () => {
      narrow = false
      mountArea()
      await click('tool-btn-notes')
      await wrapper.find(q('note-draft')).setValue('跳轉前的草稿')

      wrapper.findComponent({ name: 'NoteTaker' }).vm.$emit('jump', 42)
      await nextTick()
      expectHiddenButMounted('tool-panel')

      await click('tool-btn-notes')

      expectVisible('tool-panel')
      expectVisible('tool-content-notes')
      expect(mounted.notes).toBe(1)
      expect((wrapper.find(q('note-draft')).element as HTMLTextAreaElement).value).toBe(
        '跳轉前的草稿',
      )
    })

    it('桌面：先開電子筆記再切到隨堂測驗，NoteTaker（已掛載、被隱藏）發出 jump(42)：emit jump 為 [42]，tool-panel 仍可見、標題仍是「隨堂測驗」', async () => {
      narrow = false
      mountArea()
      await click('tool-btn-notes') // 讓 NoteTaker 掛載
      expect(mounted.notes).toBe(1)
      await click('tool-btn-quiz')
      expectVisible('tool-panel')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe('隨堂測驗')

      wrapper.findComponent({ name: 'NoteTaker' }).vm.$emit('jump', 42)
      await nextTick()
      await nextTick()

      expect(wrapper.emitted('jump')).toEqual([[42]])
      // 跳轉只關閉「電子筆記」開著時的面板；其他工具開啟時不能被背景裡的筆記關掉
      expectVisible('tool-panel')
      expect(wrapper.find(q('tool-panel-title')).text()).toBe('隨堂測驗')
      expectVisible('tool-content-quiz')
      expectHiddenButMounted('tool-content-notes')
      expect(pressed()).toEqual(['false', 'true', 'false'])
      expect(root().classes()).toContain('has-open-tool')
    })

    it('窄螢幕（matchMedia 符合）：emit jump 為 [42]，工具面板維持開啟（面板在影片下方，不擋影片）', async () => {
      narrow = true
      await jumpFromNotes()

      expect(wrapper.emitted('jump')).toEqual([[42]])
      expectVisible('tool-panel')
      expectVisible('tool-content-notes')
      expect(wrapper.find(q('tool-btn-notes')).attributes('aria-pressed')).toBe('true')
      expect(root().classes()).toContain('has-open-tool')
    })
  })

  describe('插槽', () => {
    it('預設插槽的內容渲染在 .tool-stage 內，且不在工具面板內', () => {
      mountArea()
      expectVisible('slot-video')
      expect(wrapper.find('.tool-stage').exists()).toBe(true)
      expect(wrapper.find('.tool-stage [data-testid="slot-video"]').text()).toBe('影片區')
      expect(wrapper.find('.tool-panel [data-testid="slot-video"]').exists()).toBe(false)
    })

    it('.tool-stage 與工具面板是兄弟關係：面板不包住影片區，影片區也不包住面板', () => {
      mountArea()
      const stage = wrapper.find('.tool-stage')
      expect(stage.find(q('tool-panel')).exists()).toBe(false)
      expect(wrapper.find(q('tool-panel')).find('.tool-stage').exists()).toBe(false)
    })
  })
})
