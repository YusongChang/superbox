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
})
