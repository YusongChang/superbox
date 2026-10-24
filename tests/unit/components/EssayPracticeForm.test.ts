import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import EssayPracticeForm from '~/components/essay/EssayPracticeForm.vue'
import type { EssayQuestion, EssaySubjectOption } from '~/types/essay'

// 取得 mock 內的 EssayApiError（vi.mock 工廠已替換模組）
import { EssayApiError } from '~/composables/useEssayApi'

// 接線測試：happy-dom 下 DOMPurify 無法真正消毒，所以把 renderSafeMarkdown 換成哨兵，
// 只驗證「題目全文一定經過它」。真正的消毒另在 safeMarkdown.test.ts 測
const { render } = vi.hoisted(() => ({
  render: vi.fn((c: string) => `<p data-safe="1">${c.length}</p>`),
}))
vi.mock('~/utils/safeMarkdown', () => ({ renderSafeMarkdown: render }))

const { api, toastAdd } = vi.hoisted(() => ({
  api: {
    fetchSubjects: vi.fn(),
    fetchQuestions: vi.fn(),
    submit: vi.fn(),
    listSubmissions: vi.fn(),
    getSubmission: vi.fn(),
    regrade: vi.fn(),
  },
  toastAdd: vi.fn(),
}))
// EssayApiError 一併由 mock 提供，元件與測試用的是同一個類別，instanceof 才會成立
vi.mock('~/composables/useEssayApi', () => ({
  useEssayApi: () => api,
  EssayApiError: class EssayApiError extends Error {
    status: number
    code: number
    constructor(message: string, status = 500, code = 83) {
      super(message)
      this.name = 'EssayApiError'
      this.status = status
      this.code = code
    }
  },
}))
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: toastAdd }) }
})

const EXAM_A1 = {
  exam_id: 11,
  title: '115年 高考(三級) 行政學｜模擬試題｜2026-10-23',
  mode: '模擬試題',
  question_count: 2,
  total_points: 50,
  reference_date: '2026-10-23',
}
const EXAM_A2 = {
  exam_id: 12,
  title: '114年 地方三等 行政學｜歷屆試題｜2026-10-20',
  mode: '歷屆試題',
  question_count: 1,
  total_points: 25,
  reference_date: '2026-10-20',
}
const EXAM_B1 = {
  exam_id: 21,
  title: '115年 高考(三級) 民法｜模擬試題｜2026-10-22',
  mode: '模擬試題',
  question_count: 1,
  total_points: 25,
  reference_date: '2026-10-22',
}

const SUBJECTS: EssaySubjectOption[] = [
  { subject_code: 'D068', subject_name: '行政學', exams: [EXAM_A1, EXAM_A2] },
  { subject_code: 'D070', subject_name: '民法', exams: [EXAM_B1] },
]

// 第二題題幹長達 40 字，用來驗證下拉選項只取前 30 字
const LONG_TEXT = '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥天地玄黃宇宙洪荒日月盈昃'
const QUESTIONS: EssayQuestion[] = [
  {
    question_id: 101,
    question_no: '第一題',
    sort_order: 1,
    question_text: '**請說明**行政學的意義',
    max_score: 25,
  },
  {
    question_id: 102,
    question_no: '第二題',
    sort_order: 2,
    question_text: LONG_TEXT,
    max_score: 25,
  },
]

const MSG_429 = '已有作答正在批改中，請稍候'

// ---- PrimeVue 替身 ----
type Opt = Record<string, unknown> | string
const labelOf = (o: Opt, optionLabel: unknown): string => {
  if (typeof o !== 'object' || o === null) return String(o)
  if (typeof optionLabel === 'function') return String(optionLabel(o))
  if (typeof optionLabel === 'string') return String(o[optionLabel])
  return String(o.label ?? o.title ?? o.subject_name ?? o.question_no ?? '')
}
const valueOf = (o: Opt, optionValue: unknown) => {
  if (typeof optionValue === 'string' && typeof o === 'object' && o !== null) return o[optionValue]
  return o
}

// Select：列出選項的標籤，測試用 pick() 依標籤選取；不論元件綁的是整個物件或 optionValue 都適用
const SelectStub = defineComponent({
  name: 'Select',
  props: {
    modelValue: { type: null, default: null },
    options: { type: Array, default: () => [] },
    optionLabel: { type: null, default: undefined },
    optionValue: { type: null, default: undefined },
    placeholder: { type: String, default: '' },
    disabled: Boolean,
  },
  emits: ['update:modelValue', 'change'],
  setup(props, { slots }) {
    return () =>
      h('div', { class: 'select-stub', 'data-disabled': String(props.disabled) }, [
        h('span', { class: 'select-placeholder' }, props.placeholder),
        h(
          'ul',
          (props.options as Opt[]).map((o, index) =>
            h(
              'li',
              { class: 'select-option' },
              slots.option
                ? slots.option({ option: o, index })
                : labelOf(o, props.optionLabel),
            ),
          ),
        ),
      ])
  },
})

// Textarea：原生 textarea，setValue 之後以 update:modelValue 回報
const TextareaStub = defineComponent({
  name: 'Textarea',
  inheritAttrs: false,
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup(props, { emit, attrs }) {
    return () =>
      h('textarea', {
        ...attrs,
        value: props.modelValue,
        onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value),
      })
  },
})

// Button：label 與 slot 都會顯示；disabled 與 loading 都使按鈕不可按
const ButtonStub = defineComponent({
  name: 'Button',
  props: { label: String, disabled: Boolean, loading: Boolean },
  setup(props, { slots }) {
    return () =>
      h(
        'button',
        { type: 'button', disabled: props.disabled || props.loading },
        slots.default ? slots.default() : props.label,
      )
  },
})

const stubs = { Select: SelectStub, Textarea: TextareaStub, Button: ButtonStub }

describe('EssayPracticeForm（作答表單）', () => {
  let wrapper: VueWrapper | undefined

  const mountForm = async () => {
    wrapper = await mountSuspended(EssayPracticeForm, { global: { stubs } })
    await flushPromises()
    return wrapper
  }

  /** 依出現順序：[0] 科目、[1] 試卷、[2] 題目 */
  const selects = (w: VueWrapper) => w.findAllComponents({ name: 'Select' })

  const optionLabels = (sel: ReturnType<typeof selects>[number]) =>
    (sel.props('options') as Opt[]).map((o) => labelOf(o, sel.props('optionLabel')))

  /** 依標籤包含 text 的選項選取，並用 optionValue（若有）決定送出的值 */
  const pick = async (sel: ReturnType<typeof selects>[number], text: string) => {
    const options = sel.props('options') as Opt[]
    const option = options.find((o) => labelOf(o, sel.props('optionLabel')).includes(text))
    expect(option, `找不到包含「${text}」的選項`).toBeDefined()
    sel.vm.$emit('update:modelValue', valueOf(option!, sel.props('optionValue')))
    await flushPromises()
    await flushPromises()
  }

  const submitButton = (w: VueWrapper) => {
    const btn = w.findAll('button').find((b) => b.text().includes('送出批改'))
    expect(btn, '找不到「送出批改」按鈕').toBeDefined()
    return btn!
  }

  /** 選好科目、試卷與第一題，回傳 wrapper */
  const mountWithQuestion = async () => {
    const w = await mountForm()
    await pick(selects(w)[0]!, '行政學')
    await pick(selects(w)[1]!, '115年 高考(三級) 行政學')
    await pick(selects(w)[2]!, '第一題')
    return w
  }

  const typeAnswer = async (w: VueWrapper, text: string) => {
    await w.find('textarea').setValue(text)
    await flushPromises()
  }

  beforeEach(() => {
    render.mockClear()
    toastAdd.mockClear()
    for (const fn of Object.values(api)) fn.mockReset()
    api.fetchSubjects.mockResolvedValue({ available: true, subjects: SUBJECTS })
    api.fetchQuestions.mockResolvedValue(QUESTIONS)
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })

  describe('選科目、試卷、題目', () => {
    it('載入時取得科目清單，科目下拉選項為各科目名稱', async () => {
      const w = await mountForm()

      expect(api.fetchSubjects).toHaveBeenCalledTimes(1)
      const labels = optionLabels(selects(w)[0]!)
      expect(labels).toEqual(['行政學', '民法'])
    })

    it('選科目後，試卷選項只有該科目的試卷', async () => {
      const w = await mountForm()

      await pick(selects(w)[0]!, '行政學')
      expect(optionLabels(selects(w)[1]!)).toEqual([EXAM_A1.title, EXAM_A2.title])

      await pick(selects(w)[0]!, '民法')
      expect(optionLabels(selects(w)[1]!)).toEqual([EXAM_B1.title])
    })

    it('選試卷時以該試卷的 exam_id 呼叫 fetchQuestions', async () => {
      const w = await mountForm()
      expect(api.fetchQuestions).not.toHaveBeenCalled()

      await pick(selects(w)[0]!, '行政學')
      expect(api.fetchQuestions).not.toHaveBeenCalled()

      await pick(selects(w)[1]!, '114年 地方三等')
      expect(api.fetchQuestions).toHaveBeenCalledTimes(1)
      expect(api.fetchQuestions).toHaveBeenCalledWith(12)
    })

    it('題目選項為「題號 + 題幹前 30 字」，不含第 31 字之後', async () => {
      const w = await mountForm()
      await pick(selects(w)[0]!, '行政學')
      await pick(selects(w)[1]!, '115年 高考(三級) 行政學')

      const labels = optionLabels(selects(w)[2]!)
      expect(labels).toHaveLength(2)
      expect(labels[0]).toContain('第一題')
      expect(labels[1]).toContain('第二題')
      expect(labels[1]).toContain([...LONG_TEXT].slice(0, 30).join(''))
      expect(labels[1]).not.toContain(LONG_TEXT)
    })

    it('選題目後，題目全文經 renderSafeMarkdown 顯示', async () => {
      const w = await mountForm()
      await pick(selects(w)[0]!, '行政學')
      await pick(selects(w)[1]!, '115年 高考(三級) 行政學')
      await pick(selects(w)[2]!, '第一題')

      const text = QUESTIONS[0]!.question_text
      expect(render.mock.calls.some((c) => c[0] === text)).toBe(true)
      expect(w.html()).toContain(`<p data-safe="1">${text.length}</p>`)
    })
  })

  describe('字數與送出鈕', () => {
    it('尚未輸入（字數 0）或只有空白時送出鈕 disabled', async () => {
      const w = await mountWithQuestion()
      expect(submitButton(w).attributes('disabled')).toBeDefined()

      await typeAnswer(w, '   \n  ')
      expect(submitButton(w).attributes('disabled')).toBeDefined()
    })

    it('顯示字數「x / 3000」', async () => {
      const w = await mountWithQuestion()
      await typeAnswer(w, '一二三')
      expect(w.text()).toMatch(/3\s*\/\s*3,?000/)
    })

    it('輸入 3,000 字送出鈕 enabled，3,001 字 disabled', async () => {
      const w = await mountWithQuestion()

      await typeAnswer(w, '一'.repeat(3000))
      expect(submitButton(w).attributes('disabled')).toBeUndefined()

      await typeAnswer(w, '一'.repeat(3001))
      expect(submitButton(w).attributes('disabled')).toBeDefined()
      expect(w.text()).toMatch(/3001\s*\/\s*3,?000/)
    })

    it('字數以字元計、不是 UTF-16 長度：3,000 個表情符號仍可送出', async () => {
      const w = await mountWithQuestion()

      await typeAnswer(w, '😀'.repeat(3000))
      expect(submitButton(w).attributes('disabled')).toBeUndefined()
    })

    it('前後空白不計入字數：3,000 字加上前後空白仍可送出', async () => {
      const w = await mountWithQuestion()

      await typeAnswer(w, `  ${'一'.repeat(3000)}  `)
      expect(submitButton(w).attributes('disabled')).toBeUndefined()
    })

    it('超過上限時按鈕被停用，不會呼叫 submit', async () => {
      const w = await mountWithQuestion()
      await typeAnswer(w, '一'.repeat(3001))

      await submitButton(w).trigger('click')
      await flushPromises()
      expect(api.submit).not.toHaveBeenCalled()
    })
  })

  describe('送出', () => {
    it('成功：以題目 id 與作答呼叫 submit，emit submitted(submissionId) 並清空作答', async () => {
      api.submit.mockResolvedValue(77)
      const w = await mountWithQuestion()
      await typeAnswer(w, '這是我的作答')

      await submitButton(w).trigger('click')
      await flushPromises()

      expect(api.submit).toHaveBeenCalledTimes(1)
      expect(api.submit).toHaveBeenCalledWith(101, '這是我的作答')
      expect(w.emitted('submitted')).toEqual([[77]])
      expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('')
      // 成功時可以有提示，但不能是錯誤提示
      expect(toastAdd.mock.calls.some((c) => (c[0] as { severity?: string }).severity === 'error')).toBe(
        false,
      )
    })

    it('送出中按鈕 disabled，完成後恢復，且不會重複送出', async () => {
      let resolveSubmit!: (id: number) => void
      api.submit.mockReturnValue(new Promise<number>((r) => (resolveSubmit = r)))
      const w = await mountWithQuestion()
      await typeAnswer(w, '這是我的作答')
      const btn = submitButton(w)

      await btn.trigger('click')
      await flushPromises()
      expect(btn.attributes('disabled')).toBeDefined()
      await btn.trigger('click')
      expect(api.submit).toHaveBeenCalledTimes(1)
      expect(w.emitted('submitted')).toBeUndefined()

      resolveSubmit(9)
      await flushPromises()
      expect(w.emitted('submitted')).toEqual([[9]])
    })

    it('EssayApiError（429）：以 toast 顯示後端訊息，不 emit、不清空作答', async () => {
      api.submit.mockRejectedValue(new EssayApiError(MSG_429, 429, 81))
      const w = await mountWithQuestion()
      await typeAnswer(w, '這是我的作答')

      await submitButton(w).trigger('click')
      await flushPromises()

      expect(toastAdd).toHaveBeenCalledTimes(1)
      // toast 的欄位（summary 或 detail）未凍結，只要求訊息出現在其中之一
      expect(Object.values(toastAdd.mock.calls[0]![0] as Record<string, unknown>)).toContain(
        MSG_429,
      )
      expect(w.emitted('submitted')).toBeUndefined()
      expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('這是我的作答')
      // 失敗後可再試
      expect(submitButton(w).attributes('disabled')).toBeUndefined()
    })
  })

  describe('送出逾時或網路中斷（status 0）', () => {
    const MSG_UNCERTAIN = '送出結果未確定，請查看下方作答紀錄確認是否已送出'

    it('status 0：保留作答、以 toast 提示結果未確定、emit submit-uncertain 且不 emit submitted', async () => {
      api.submit.mockRejectedValue(new EssayApiError('timeout of 20000ms exceeded', 0, 0))
      const w = await mountWithQuestion()
      await typeAnswer(w, '這是我的作答')

      await submitButton(w).trigger('click')
      await flushPromises()

      expect(api.submit).toHaveBeenCalledTimes(1)
      // 作答不清空，學生可以在確認紀錄後決定要不要再送
      expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('這是我的作答')
      // toast 的欄位（summary 或 detail）未凍結，只要求提示文字出現在其中之一
      expect(
        toastAdd.mock.calls.some((c) =>
          Object.values(c[0] as Record<string, unknown>).includes(MSG_UNCERTAIN),
        ),
      ).toBe(true)
      // submit-uncertain 沒有 payload
      expect(w.emitted('submit-uncertain')).toEqual([[]])
      expect(w.emitted('submitted')).toBeUndefined()
      // 不能顯示成功提示
      expect(toastAdd.mock.calls.some((c) => (c[0] as { severity?: string }).severity === 'success')).toBe(
        false,
      )
      // 之後可以再按
      expect(submitButton(w).attributes('disabled')).toBeUndefined()
    })

    it('其他狀態碼（500）：沿用原本的錯誤 toast，不 emit submit-uncertain，也不清空作答', async () => {
      api.submit.mockRejectedValue(new EssayApiError('系統忙碌中請稍後再試', 500, 83))
      const w = await mountWithQuestion()
      await typeAnswer(w, '這是我的作答')

      await submitButton(w).trigger('click')
      await flushPromises()

      expect(w.emitted('submit-uncertain')).toBeUndefined()
      expect(w.emitted('submitted')).toBeUndefined()
      expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('這是我的作答')
      expect(toastAdd).toHaveBeenCalledTimes(1)
      const fields = Object.values(toastAdd.mock.calls[0]![0] as Record<string, unknown>)
      expect(fields).toContain('系統忙碌中請稍後再試')
      expect(fields).not.toContain(MSG_UNCERTAIN)
    })

    it('429 不算結果未確定：不 emit submit-uncertain', async () => {
      api.submit.mockRejectedValue(new EssayApiError(MSG_429, 429, 84))
      const w = await mountWithQuestion()
      await typeAnswer(w, '這是我的作答')

      await submitButton(w).trigger('click')
      await flushPromises()

      expect(w.emitted('submit-uncertain')).toBeUndefined()
      expect(w.emitted('submitted')).toBeUndefined()
    })

    it('非 EssayApiError 的一般錯誤：不 emit submit-uncertain', async () => {
      api.submit.mockRejectedValue(new Error('boom'))
      const w = await mountWithQuestion()
      await typeAnswer(w, '這是我的作答')

      await submitButton(w).trigger('click')
      await flushPromises()

      expect(w.emitted('submit-uncertain')).toBeUndefined()
      expect(w.emitted('submitted')).toBeUndefined()
      expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('這是我的作答')
    })
  })

  describe('取得科目失敗', () => {
    const ERROR_TEXT = '無法取得可練習的科目，請稍後再試'

    const retryButton = (w: VueWrapper) => {
      const btn = w.findAll('button').find((b) => b.text().includes('重新載入'))
      expect(btn, '找不到「重新載入」按鈕').toBeDefined()
      return btn!
    }

    it('fetchSubjects 丟出錯誤：顯示錯誤訊息與「重新載入」，不顯示空狀態、尚未開放與表單', async () => {
      api.fetchSubjects.mockRejectedValue(new Error('network down'))
      const w = await mountForm()

      expect(w.text()).toContain(ERROR_TEXT)
      expect(retryButton(w).exists()).toBe(true)
      expect(w.text()).not.toContain('目前沒有可練習的申論題')
      expect(w.text()).not.toContain('此功能尚未開放')
      expect(w.find('textarea').exists()).toBe(false)
      expect(selects(w)).toHaveLength(0)
    })

    it('EssayApiError 也走同一個錯誤狀態', async () => {
      api.fetchSubjects.mockRejectedValue(new EssayApiError('系統忙碌中請稍後再試', 500, 83))
      const w = await mountForm()

      expect(w.text()).toContain(ERROR_TEXT)
      expect(w.text()).not.toContain('目前沒有可練習的申論題')
    })

    it('按「重新載入」再呼叫一次 fetchSubjects，成功後換成正常表單', async () => {
      api.fetchSubjects
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValue({ available: true, subjects: SUBJECTS })
      const w = await mountForm()
      expect(api.fetchSubjects).toHaveBeenCalledTimes(1)

      await retryButton(w).trigger('click')
      await flushPromises()

      expect(api.fetchSubjects).toHaveBeenCalledTimes(2)
      expect(w.text()).not.toContain(ERROR_TEXT)
      expect(optionLabels(selects(w)[0]!)).toEqual(['行政學', '民法'])
    })

    it('重新載入仍失敗：維持錯誤狀態，仍可再按', async () => {
      api.fetchSubjects.mockRejectedValue(new Error('network down'))
      const w = await mountForm()

      await retryButton(w).trigger('click')
      await flushPromises()
      expect(api.fetchSubjects).toHaveBeenCalledTimes(2)
      expect(w.text()).toContain(ERROR_TEXT)
      expect(w.text()).not.toContain('目前沒有可練習的申論題')

      await retryButton(w).trigger('click')
      await flushPromises()
      expect(api.fetchSubjects).toHaveBeenCalledTimes(3)
    })

    it('重新載入後回傳空清單：顯示空狀態而不是錯誤', async () => {
      api.fetchSubjects
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValue({ available: true, subjects: [] })
      const w = await mountForm()

      await retryButton(w).trigger('click')
      await flushPromises()

      expect(w.text()).toContain('目前沒有可練習的申論題')
      expect(w.text()).not.toContain(ERROR_TEXT)
    })

    it('成功取得清單時不出現錯誤訊息與「重新載入」', async () => {
      const w = await mountForm()

      expect(w.text()).not.toContain(ERROR_TEXT)
      expect(w.findAll('button').some((b) => b.text().includes('重新載入'))).toBe(false)
    })
  })

  describe('不可用與空狀態', () => {
    it('available:false（舊後端）：整個表單換成「此功能尚未開放」', async () => {
      api.fetchSubjects.mockResolvedValue({ available: false, subjects: [] })
      const w = await mountForm()

      expect(w.text()).toContain('此功能尚未開放')
      expect(w.find('textarea').exists()).toBe(false)
      expect(w.text()).not.toContain('送出批改')
      expect(selects(w)).toHaveLength(0)
    })

    it('科目為空：顯示「目前沒有可練習的申論題」，不顯示「尚未開放」', async () => {
      api.fetchSubjects.mockResolvedValue({ available: true, subjects: [] })
      const w = await mountForm()

      expect(w.text()).toContain('目前沒有可練習的申論題')
      expect(w.text()).not.toContain('此功能尚未開放')
      // 成功的空清單不是錯誤，不該出現錯誤訊息或重試鈕
      expect(w.text()).not.toContain('無法取得可練習的科目')
      expect(w.findAll('button').some((b) => b.text().includes('重新載入'))).toBe(false)
    })

    it('有科目時兩種提示都不出現', async () => {
      const w = await mountForm()

      expect(w.text()).not.toContain('此功能尚未開放')
      expect(w.text()).not.toContain('目前沒有可練習的申論題')
      expect(submitButton(w).exists()).toBe(true)
    })
  })
})
