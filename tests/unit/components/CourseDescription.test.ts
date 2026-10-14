import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import Button from 'primevue/button'
import CourseDescription from '~/components/player/CourseDescription.vue'

/*
 * 教材分頁（波 2）：新增的空狀態「本課堂沒有教材」，以及下載按鈕不再帶 severity。
 * 掛載真的 CourseDescription 與真的 PrimeVue 元件；後端依元件現行的請求方式模擬：
 * POST /course/content，回應 { success, message, data: { description, attachments } }。
 */

// === 依賴的模擬 ===
const { api } = vi.hoisted(() => ({ api: { post: vi.fn() } }))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))

// === 測試資料 ===
interface Attachment {
  name: string
  url: string
}

const CONTENT = '/course/content'
const EMPTY = '[data-testid="materials-empty"]'
const DESCRIPTION = '請先預習第三章，上課前準備好計算機'
const PDF: Attachment = { name: '第一章講義.pdf', url: 'https://files.test/ch1.pdf' }
const DOC: Attachment = { name: '練習題.docx', url: 'https://files.test/practice.docx' }
const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'
const SEVERITY_CLASS = /^p-button-(secondary|success|info|warn|warning|help|danger|contrast)$/

const contentOk = (description: string | null, attachments: Attachment[] | null) => ({
  data: { success: true, message: '', data: { description, attachments } },
})

const deferred = <T = unknown>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('CourseDescription - 教材分頁', () => {
  let wrapper: VueWrapper

  // 請求失敗不能變成沒人處理的 Promise 拒絕：元件的 catch 拿掉時，畫面仍會因 finally 而正常顯示，
  // 只有這個拒絕會漏出去。掛了監聽之後 Vitest 不會再另外回報，所以在 afterEach 由測試斷言
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => {
    unhandled.push(reason)
  }

  beforeEach(() => {
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
    api.post.mockReset()
    // 請求失敗時元件會 console.error；測試不需要這些輸出
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    process.off('unhandledRejection', onUnhandled)
    wrapper?.unmount()
    vi.restoreAllMocks()
    expect(unhandled).toEqual([])
  })

  /** 掛載並等請求結束；請求被 deferred 暫停時，畫面就停在載入中 */
  const mountDescription = async (videoName = 'V1') => {
    wrapper = await mountSuspended(CourseDescription, { props: { videoName } })
    await flushPromises()
    return wrapper
  }

  const empty = () => wrapper.find(EMPTY)
  const items = () => wrapper.findAll('.resource-item')

  describe('有教材', () => {
    it('有說明與講義：有「課程說明」「下載講義」與下載連結，沒有 materials-empty', async () => {
      api.post.mockResolvedValue(contentOk(DESCRIPTION, [PDF, DOC]))
      await mountDescription()

      // 沿用現行的請求方式：POST /course/content，body 帶影片編碼
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.post.mock.calls[0]![0]).toBe(CONTENT)
      expect(api.post.mock.calls[0]![1]).toEqual({ video_name: 'V1' })

      expect(wrapper.text()).toContain('課程說明')
      expect(wrapper.text()).toContain(DESCRIPTION)
      expect(wrapper.text()).toContain('下載講義')
      expect(items().map((item) => item.find('.file-name').text())).toEqual([PDF.name, DOC.name])
      expect(wrapper.findAll('a.download-link').map((link) => link.attributes('href'))).toEqual([
        PDF.url,
        DOC.url,
      ])
      expect(empty().exists()).toBe(false)
    })

    it('只有講義（說明是空字串）：沒有「課程說明」，有講義項目，沒有 materials-empty', async () => {
      api.post.mockResolvedValue(contentOk('', [PDF]))
      await mountDescription()

      expect(wrapper.text()).not.toContain('課程說明')
      expect(wrapper.find('.description-section').exists()).toBe(false)
      expect(wrapper.text()).toContain('下載講義')
      expect(items()).toHaveLength(1)
      expect(items()[0]!.text()).toContain(PDF.name)
      expect(empty().exists()).toBe(false)
    })

    it('只有說明（沒有講義）：有「課程說明」，沒有「下載講義」和 materials-empty', async () => {
      api.post.mockResolvedValue(contentOk(DESCRIPTION, []))
      await mountDescription()

      expect(wrapper.text()).toContain('課程說明')
      expect(wrapper.text()).toContain(DESCRIPTION)
      expect(wrapper.text()).not.toContain('下載講義')
      expect(items()).toHaveLength(0)
      expect(empty().exists()).toBe(false)
    })
  })

  describe('沒有教材', () => {
    it.each<[name: string, response: ReturnType<typeof contentOk>]>([
      ['說明為空字串、講義為空陣列', contentOk('', [])],
      ['說明與講義都是 null', contentOk(null, null)],
    ])('兩者皆無（%s）：顯示 materials-empty「本課堂沒有教材」', async (_name, response) => {
      api.post.mockResolvedValue(response)
      await mountDescription()

      expect(api.post).toHaveBeenCalledTimes(1)
      expect(wrapper.find('.loading-state').exists()).toBe(false)
      expect(empty().exists()).toBe(true)
      expect(empty().text()).toContain('本課堂沒有教材')
      expect(wrapper.text()).not.toContain('課程說明')
      expect(wrapper.text()).not.toContain('下載講義')
    })

    it.each<[name: string, arrange: () => void]>([
      ['網路錯誤', () => api.post.mockRejectedValue(new Error('Network Error'))],
      [
        'HTTP 404',
        () =>
          api.post.mockRejectedValue({
            response: { status: 404, data: { message: RAW_MESSAGE } },
            message: RAW_MESSAGE,
          }),
      ],
      [
        'HTTP 500',
        () =>
          api.post.mockRejectedValue({
            response: { status: 500, data: { message: RAW_MESSAGE } },
            message: RAW_MESSAGE,
          }),
      ],
      [
        'success 為 false',
        () => api.post.mockResolvedValue({ data: { success: false, message: RAW_MESSAGE } }),
      ],
    ])('請求失敗（%s）：不拋錯，有 materials-empty，不顯示後端原始訊息', async (_name, arrange) => {
      arrange()

      await expect(mountDescription()).resolves.toBeDefined()

      // 確認請求真的發出去了：畫面上的空狀態是失敗之後的結果，不是沒請求的預設
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.post.mock.calls[0]![0]).toBe(CONTENT)
      expect(wrapper.find('.loading-state').exists()).toBe(false)
      expect(empty().exists()).toBe(true)
      expect(empty().text()).toContain('本課堂沒有教材')
      expect(wrapper.text()).not.toContain(RAW_MESSAGE)
    })
  })

  describe('載入與切換影片', () => {
    it('載入中（請求尚未回應）沒有 materials-empty；回應之後才依內容顯示', async () => {
      const pending = deferred<ReturnType<typeof contentOk>>()
      api.post.mockReturnValue(pending.promise)
      await mountDescription()

      // 請求已發出但還沒回來：確認真的停在載入中，下面「沒有 materials-empty」才有意義
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(wrapper.find('.loading-state').exists()).toBe(true)
      expect(empty().exists()).toBe(false)

      pending.resolve(contentOk('', []))
      await flushPromises()

      expect(wrapper.find('.loading-state').exists()).toBe(false)
      expect(empty().exists()).toBe(true)
    })

    it('切換影片：新影片沒有教材時顯示 materials-empty，切回有教材的影片又消失', async () => {
      api.post.mockImplementation(async (_url: string, body: { video_name: string }) =>
        body.video_name === 'V1' ? contentOk(DESCRIPTION, [PDF]) : contentOk('', []),
      )
      await mountDescription('V1')
      expect(items()).toHaveLength(1)
      expect(empty().exists()).toBe(false)

      await wrapper.setProps({ videoName: 'V2' })
      await flushPromises()

      expect(api.post).toHaveBeenCalledTimes(2)
      expect(api.post.mock.calls[1]![1]).toEqual({ video_name: 'V2' })
      expect(empty().exists()).toBe(true)
      expect(items()).toHaveLength(0)
      expect(wrapper.text()).not.toContain(DESCRIPTION)

      await wrapper.setProps({ videoName: 'V1' })
      await flushPromises()

      expect(empty().exists()).toBe(false)
      expect(items()).toHaveLength(1)
      expect(wrapper.text()).toContain(DESCRIPTION)
    })
  })

  describe('下載按鈕', () => {
    it('不帶 severity：props 沒有值，渲染出的按鈕也沒有 severity 樣式', async () => {
      api.post.mockResolvedValue(contentOk(DESCRIPTION, [PDF, DOC]))
      await mountDescription()

      const buttons = wrapper.findAllComponents(Button)
      // 每個講義各有一顆下載按鈕；數量對了，下面的迴圈才真的檢查到按鈕
      expect(buttons).toHaveLength(2)
      for (const button of buttons) {
        expect(button.text()).toContain('下載')
        // 先確認這是 PrimeVue 渲染出的按鈕根元素，沒有 severity 樣式的斷言才有意義
        expect(button.classes()).toContain('p-button')
        // 未設定時 PrimeVue 的預設值是 null，所以用 ?? 同時接受 undefined 與 null
        expect(button.props('severity') ?? null).toBeNull()
        expect(button.classes()).not.toContain('p-button-success')
        expect(button.classes().filter((name) => SEVERITY_CLASS.test(name))).toEqual([])
        expect(button.attributes('data-p-severity')).toBeUndefined()
      }
    })
  })
})
