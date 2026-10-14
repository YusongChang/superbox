import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import NoteTaker from '~/components/player/NoteTaker.vue'

/*
 * 電子筆記的點擊與跳轉（任務 1.7）。
 * 桌面的工具面板蓋住影片，PlayerToolArea 收到 NoteTaker 的 jump 就會關閉面板，所以編輯區
 * 內的點擊（時間欄位、內容、儲存、取消）不能冒泡成 jump，否則桌面一點編輯區面板就關了。
 * 這裡掛載真的 NoteTaker 與真的 PrimeVue 元件，點擊都發在真實的子元素上（Textarea 渲染出的
 * textarea、Button 渲染出的 button），事件才會真的冒泡到 .note-item。
 */

// === 依賴的模擬 ===
const { api } = vi.hoisted(() => ({ api: { post: vi.fn() } }))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))

// 測試不安裝 PrimeVue 的 Toast／Confirmation 服務，換成空實作
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: vi.fn() }) }
})

vi.mock('primevue/useconfirm', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useConfirm: () => ({ require: vi.fn() }) }
})

// === 測試資料 ===
const makeNote = (id: number, content: string, seconds: number) => ({
  id,
  student_id: 'S1',
  subject_string: 'SUBJ',
  course_seq: 100,
  video_name: 'V1',
  content,
  seconds,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
})

// 75 秒 -> 00:01:15；3661 秒 -> 01:01:01
const FIRST = makeNote(11, '第一則筆記', 75)
const SECOND = makeNote(12, '第二則筆記', 3661)

const listOk = (list: unknown[]) => ({
  data: {
    error_code: 0,
    message: '',
    data: {
      subject_string: 'SUBJ',
      course_seq: 100,
      video_name: 'V1',
      sort: 'desc',
      list,
      pagination: { current_page: 1, last_page: 1, per_page: 100, total: list.length },
    },
  },
})

const LIST = '/note/list'
const UPDATE = '/note/update'

type Part = DOMWrapper<Element>

describe('NoteTaker - 筆記列表的點擊與跳轉', () => {
  let wrapper: VueWrapper

  beforeEach(() => {
    api.post.mockReset()
    api.post.mockImplementation(async (url: string) => {
      if (url === LIST) return listOk([FIRST, SECOND])
      if (url === UPDATE) return { data: { error_code: 0, message: '' } }
      throw new Error(`unexpected POST ${url}`)
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  /** 掛載並等筆記清單載入；確認兩則筆記真的渲染出來，避免因為清單是空的而假通過 */
  const mountNotes = async () => {
    wrapper = await mountSuspended(NoteTaker, {
      props: { subjectString: 'SUBJ', courseSeq: '100', videoName: 'V1', currentTime: 12 },
      attachTo: document.body,
    })
    await flushPromises()
    expect(items()).toHaveLength(2)
  }

  const items = () => wrapper.findAll('.note-item')
  const jumps = () => wrapper.emitted('jump')
  const updateCalls = () => api.post.mock.calls.filter((call) => call[0] === UPDATE)

  /** 該則筆記是否處於編輯模式 */
  const isEditing = (index: number) => items()[index]!.find('.edit-mode').exists()

  /** 點鉛筆進入編輯，並確認真的進入了編輯模式 */
  const startEdit = async (index: number) => {
    await items()[index]!.find('.edit-btn').trigger('click')
    await flushPromises()
    expect(isEditing(index)).toBe(true)
  }

  /** 以按鈕上的文字找到編輯區內的按鈕（PrimeVue Button 渲染成真的 button 元素） */
  const editButton = (index: number, label: string): Part => {
    const buttons = items()[index]!.findAll('.edit-actions button')
    const button = buttons.find((candidate) => candidate.text() === label)
    expect(button, `找不到編輯區的「${label}」按鈕`).toBeDefined()
    return button!
  }

  describe('非編輯模式', () => {
    it('載入兩則筆記：依清單順序顯示內容與時間', async () => {
      await mountNotes()

      expect(items()[0]!.text()).toContain('第一則筆記')
      expect(items()[0]!.text()).toContain('00:01:15')
      expect(items()[1]!.text()).toContain('第二則筆記')
      expect(items()[1]!.text()).toContain('01:01:01')
      expect(items().some((item) => item.find('.edit-mode').exists())).toBe(false)
      expect(jumps()).toBeUndefined()
    })

    it('點 .note-item：emit jump 為 [[該則秒數]]；再點另一則，依序累加', async () => {
      await mountNotes()

      await items()[0]!.trigger('click')
      expect(jumps()).toEqual([[75]])

      await items()[1]!.trigger('click')
      expect(jumps()).toEqual([[75], [3661]])
    })

    it.each([
      ['時間標籤', '.note-time-badge'],
      ['筆記內容', '.note-text'],
    ])('點 .note-item 內的%s：同樣冒泡成該則的 jump', async (_name, selector) => {
      await mountNotes()

      await items()[1]!.find(selector).trigger('click')

      expect(jumps()).toEqual([[3661]])
    })

    it('點鉛筆（.edit-btn）：進入編輯、textarea 帶入原內容，沒有 emit jump', async () => {
      await mountNotes()

      await startEdit(0)

      const textarea = items()[0]!.find('.edit-mode textarea').element as HTMLTextAreaElement
      expect(textarea.value).toBe('第一則筆記')
      expect(isEditing(1)).toBe(false)
      expect(jumps()).toBeUndefined()
    })
  })

  describe('編輯中', () => {
    beforeEach(async () => {
      await mountNotes()
      await startEdit(0)
    })

    it.each<[name: string, find: (item: Part) => Part]>([
      ['內容的 textarea', (item) => item.find('.edit-mode textarea')],
      ['時間欄位的「時」輸入框', (item) => item.findAll('.edit-mode .time-field input')[0]!],
      ['時間欄位的「分」輸入框', (item) => item.findAll('.edit-mode .time-field input')[1]!],
      ['時間欄位的「秒」輸入框', (item) => item.findAll('.edit-mode .time-field input')[2]!],
      ['時間欄位的外框', (item) => item.find('.edit-mode .time-input-group')],
      ['「時間點」標籤', (item) => item.find('.edit-mode .edit-label')],
      ['編輯區本身（.edit-mode 的空白處）', (item) => item.find('.edit-mode')],
    ])('點%s：沒有 emit jump，仍在編輯', async (_name, find) => {
      await find(items()[0]!).trigger('click')
      await flushPromises()

      expect(jumps()).toBeUndefined()
      expect(isEditing(0)).toBe(true)
    })

    it('點「儲存」：送出 /note/update、沒有 emit jump，更新完成後離開編輯', async () => {
      await editButton(0, '儲存').trigger('click')
      await flushPromises()

      // 確認點到的真的是「儲存」按鈕：它的處理器送出了更新請求
      expect(updateCalls()).toHaveLength(1)
      expect(updateCalls()[0]![1]).toEqual({ id: 11, content: '第一則筆記', seconds: 75 })
      expect(jumps()).toBeUndefined()
      expect(isEditing(0)).toBe(false)
    })

    it('點「取消」：離開編輯、沒有 emit jump（取消的處理器先同步結束編輯，只靠編輯中的判斷擋不住）', async () => {
      await editButton(0, '取消').trigger('click')
      await flushPromises()

      // 確認點到的真的是「取消」按鈕：編輯模式已經結束，也沒有送出更新
      expect(isEditing(0)).toBe(false)
      expect(updateCalls()).toHaveLength(0)
      expect(jumps()).toBeUndefined()
    })

    it('直接對該則 .note-item 元素本身觸發 click（例如點到外框內距）：沒有 emit jump，仍在編輯', async () => {
      await items()[0]!.trigger('click')
      await flushPromises()

      expect(jumps()).toBeUndefined()
      expect(isEditing(0)).toBe(true)
    })

    it('另一則非編輯中的筆記仍會 emit jump，這則的編輯狀態不受影響', async () => {
      await items()[1]!.trigger('click')
      await flushPromises()

      expect(jumps()).toEqual([[3661]])
      expect(isEditing(0)).toBe(true)
      expect(isEditing(1)).toBe(false)
    })

    it('取消編輯之後，點該則筆記恢復為跳轉', async () => {
      await editButton(0, '取消').trigger('click')
      await flushPromises()
      expect(jumps()).toBeUndefined()

      await items()[0]!.trigger('click')

      expect(jumps()).toEqual([[75]])
    })

    it('儲存完成之後，點該則筆記恢復為跳轉', async () => {
      await editButton(0, '儲存').trigger('click')
      await flushPromises()
      expect(isEditing(0)).toBe(false)
      expect(jumps()).toBeUndefined()

      await items()[0]!.trigger('click')

      expect(jumps()).toEqual([[75]])
    })
  })

  it('點鉛筆進入編輯：該則 .note-item 有 is-editing、另一則沒有；按「取消」後都沒有', async () => {
    await mountNotes()
    const classesOf = (index: number) => items()[index]!.classes()

    // 尚未編輯：兩則都沒有
    expect(classesOf(0)).not.toContain('is-editing')
    expect(classesOf(1)).not.toContain('is-editing')

    // 編輯第一則：只有第一則有；取消之後兩則都沒有
    await startEdit(0)
    expect(classesOf(0)).toContain('is-editing')
    expect(classesOf(1)).not.toContain('is-editing')
    await editButton(0, '取消').trigger('click')
    await flushPromises()
    expect(isEditing(0)).toBe(false)
    expect(classesOf(0)).not.toContain('is-editing')
    expect(classesOf(1)).not.toContain('is-editing')

    // 編輯第二則：標記跟著換到第二則，不是固定在第一則；取消之後同樣兩則都沒有
    await startEdit(1)
    expect(classesOf(1)).toContain('is-editing')
    expect(classesOf(0)).not.toContain('is-editing')
    await editButton(1, '取消').trigger('click')
    await flushPromises()
    expect(isEditing(1)).toBe(false)
    expect(classesOf(0)).not.toContain('is-editing')
    expect(classesOf(1)).not.toContain('is-editing')
  })
})
