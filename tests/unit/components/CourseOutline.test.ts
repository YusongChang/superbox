import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import CourseOutline from '~/components/player/CourseOutline.vue'

const mockGet = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ get: mockGet })
}))

const deferred = <T = any>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((res) => { resolve = res })
  return { promise, resolve }
}

describe('CourseOutline', () => {
  beforeEach(() => {
    mockGet.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('renders the outline and requests /summary with timeout 5000', async () => {
    mockGet.mockResolvedValue({ data: '# 大綱A' })
    const wrapper = await mountSuspended(CourseOutline, { props: { videoName: 'A' } })
    await flushPromises()
    expect(wrapper.text()).toContain('大綱A')
    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(mockGet.mock.calls[0]![0]).toBe('/summary/A')
    expect(mockGet.mock.calls[0]![1]).toMatchObject({ timeout: 5000 })
  })

  it('discards a late response for a previous videoName', async () => {
    const a = deferred()
    mockGet.mockImplementation((url: string) =>
      url === '/summary/A' ? a.promise : Promise.resolve({ data: '# 大綱B' }))
    const wrapper = await mountSuspended(CourseOutline, { props: { videoName: 'A' } })
    await wrapper.setProps({ videoName: 'B' })
    await flushPromises()
    expect(wrapper.text()).toContain('大綱B')

    a.resolve({ data: '# 大綱A' })
    await flushPromises()
    expect(wrapper.text()).toContain('大綱B')
    expect(wrapper.text()).not.toContain('大綱A')
  })

  describe('後端回傳 JSON 錯誤內容時不得顯示原始訊息', () => {
    const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'

    it('error_code 非 0 且帶有 message 時，顯示固定文案「取得課程大綱失敗」', async () => {
      mockGet.mockResolvedValue({
        data: JSON.stringify({ error_code: 1, message: RAW_MESSAGE })
      })
      const wrapper = await mountSuspended(CourseOutline, { props: { videoName: 'ERR' } })
      await flushPromises()

      expect(mockGet).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).toContain('取得課程大綱失敗')
      expect(wrapper.text()).not.toContain(RAW_MESSAGE)
    })

    it('error_code 非 0 且無 message 時，同樣顯示固定文案', async () => {
      mockGet.mockResolvedValue({ data: '{"error_code":1}' })
      const wrapper = await mountSuspended(CourseOutline, { props: { videoName: 'ERR2' } })
      await flushPromises()

      expect(wrapper.text()).toContain('取得課程大綱失敗')
    })

    it('請求被拒絕且錯誤帶有後端 message 時，只顯示固定文案', async () => {
      mockGet.mockRejectedValue({ response: { data: { message: RAW_MESSAGE } }, message: RAW_MESSAGE })
      const wrapper = await mountSuspended(CourseOutline, { props: { videoName: 'ERR3' } })
      await flushPromises()

      expect(wrapper.text()).toContain('尚未上架，敬請期待')
      expect(wrapper.text()).not.toContain(RAW_MESSAGE)
    })
  })
})
