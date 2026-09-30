import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import ClassList from '~/components/myCourses/ClassList.vue'

const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

const okResponse = () => ({
  data: {
    success: true,
    data: {
      list: [{ id: 1, category: 1, is_top: 1, category_name: '系統公告', content: '置頂內容ABC' }]
    }
  }
})

const mountList = async () => {
  const w = await mountSuspended(ClassList, { props: { classes: [] } })
  await flushPromises()
  return w
}

describe('ClassList pinned announcements cache', () => {
  beforeEach(() => {
    clearNuxtState('pinned-announcements-cache')
    mockPost.mockReset()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reuses the cache within 5 minutes and passes timeout 5000', async () => {
    mockPost.mockResolvedValue(okResponse())
    const w1 = await mountList()
    expect(w1.text()).toContain('置頂內容ABC')
    w1.unmount()

    vi.advanceTimersByTime(60_000)
    const w2 = await mountList()

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost.mock.calls[0]![0]).toBe('/announcements/list')
    expect(mockPost.mock.calls[0]![2]).toMatchObject({ timeout: 5000 })
    expect(w2.text()).toContain('置頂內容ABC')
    w2.unmount()
  })

  it('refetches after the cache expires (5 min 1 s)', async () => {
    mockPost.mockResolvedValue(okResponse())
    const w1 = await mountList()
    w1.unmount()

    vi.advanceTimersByTime(5 * 60_000 + 1000)
    const w2 = await mountList()

    expect(mockPost).toHaveBeenCalledTimes(2)
    w2.unmount()
  })

  it('does not cache a failed request', async () => {
    mockPost.mockRejectedValueOnce(new Error('timeout'))
    mockPost.mockResolvedValue(okResponse())
    const w1 = await mountList()
    expect(w1.text()).not.toContain('置頂內容ABC')
    w1.unmount()

    const w2 = await mountList()
    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(w2.text()).toContain('置頂內容ABC')
    w2.unmount()
  })
})
