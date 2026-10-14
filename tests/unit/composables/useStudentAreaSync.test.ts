import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { useStudentAreaSync } from '~/composables/useStudentAreaSync'

// 三個暫存的狀態旗標與同步函式：各測試自行決定 checkAndRefreshCache 何時結束
const state = await vi.hoisted(async () => {
  const { ref } = await import('vue')
  return {
    courseSyncing: ref(false),
    favoriteSyncing: ref(false),
    progressSyncing: ref(false),
    courseCheck: vi.fn(),
    favoriteCheck: vi.fn(),
    progressCheck: vi.fn(),
  }
})

vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    isSyncing: state.courseSyncing,
    checkAndRefreshCache: state.courseCheck,
  }),
}))
vi.mock('~/composables/useFavoriteCache', () => ({
  useFavoriteCache: () => ({
    isSyncing: state.favoriteSyncing,
    checkAndRefreshCache: state.favoriteCheck,
  }),
}))
vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    isProgressSyncing: state.progressSyncing,
    checkAndRefreshCache: state.progressCheck,
  }),
}))

/** 可由測試手動結束的 Promise */
function deferred() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useStudentAreaSync', () => {
  let wrapper: VueWrapper | undefined
  let result: ReturnType<typeof useStudentAreaSync>

  const mountHarness = async () => {
    const Harness = defineComponent({
      setup() {
        result = useStudentAreaSync()
        return () => h('div')
      },
    })
    wrapper = mount(Harness)
    await flushPromises()
  }

  beforeEach(() => {
    state.courseSyncing.value = false
    state.favoriteSyncing.value = false
    state.progressSyncing.value = false
    state.courseCheck.mockReset().mockResolvedValue(undefined)
    state.favoriteCheck.mockReset().mockResolvedValue(undefined)
    state.progressCheck.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
  })

  it('掛載後課程、收藏、進度三個 checkAndRefreshCache 各被呼叫一次', async () => {
    await mountHarness()
    expect(state.courseCheck).toHaveBeenCalledTimes(1)
    expect(state.favoriteCheck).toHaveBeenCalledTimes(1)
    expect(state.progressCheck).toHaveBeenCalledTimes(1)
  })

  it('三個同步並行啟動，不會等前一個結束才呼叫下一個', async () => {
    const course = deferred()
    state.courseCheck.mockReturnValue(course.promise)
    await mountHarness()
    // 課程的同步尚未結束，其餘兩個仍已被呼叫
    expect(state.favoriteCheck).toHaveBeenCalledTimes(1)
    expect(state.progressCheck).toHaveBeenCalledTimes(1)
    course.resolve()
  })

  it('全部完成前 isReady 為假，完成後為真', async () => {
    const course = deferred()
    const favorite = deferred()
    const progress = deferred()
    state.courseCheck.mockReturnValue(course.promise)
    state.favoriteCheck.mockReturnValue(favorite.promise)
    state.progressCheck.mockReturnValue(progress.promise)

    await mountHarness()
    expect(result.isReady.value).toBe(false)

    course.resolve()
    favorite.resolve()
    await flushPromises()
    // 進度還沒完成：仍未就緒
    expect(result.isReady.value).toBe(false)

    progress.resolve()
    await flushPromises()
    expect(result.isReady.value).toBe(true)
  })

  it('其中一個拒絕時 isReady 仍變為真，且不拋錯', async () => {
    state.favoriteCheck.mockRejectedValue(new Error('network down'))
    const errorHandler = vi.fn()
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)

    const Harness = defineComponent({
      setup() {
        result = useStudentAreaSync()
        return () => h('div')
      },
    })
    wrapper = mount(Harness, { global: { config: { errorHandler } } })
    await flushPromises()
    process.off('unhandledRejection', unhandled)

    expect(state.favoriteCheck).toHaveBeenCalledTimes(1)
    expect(result.isReady.value).toBe(true)
    expect(errorHandler).not.toHaveBeenCalled()
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('三個都拒絕時 isReady 仍變為真', async () => {
    state.courseCheck.mockRejectedValue(new Error('a'))
    state.favoriteCheck.mockRejectedValue(new Error('b'))
    state.progressCheck.mockRejectedValue(new Error('c'))
    await mountHarness()
    expect(result.isReady.value).toBe(true)
  })

  it('全部旗標為假時 isSyncing 為假', async () => {
    await mountHarness()
    expect(result.isSyncing.value).toBe(false)
  })

  it.each([
    ['課程', () => state.courseSyncing],
    ['收藏', () => state.favoriteSyncing],
    ['進度', () => state.progressSyncing],
  ])('只有%s暫存同步中時 isSyncing 為真，結束後回到假', async (_name, pick) => {
    await mountHarness()
    expect(result.isSyncing.value).toBe(false)

    pick().value = true
    expect(result.isSyncing.value).toBe(true)

    pick().value = false
    expect(result.isSyncing.value).toBe(false)
  })

  it('多個暫存同時同步中時 isSyncing 為真，要全部結束才回到假', async () => {
    await mountHarness()
    state.courseSyncing.value = true
    state.progressSyncing.value = true
    expect(result.isSyncing.value).toBe(true)

    state.courseSyncing.value = false
    expect(result.isSyncing.value).toBe(true)

    state.progressSyncing.value = false
    expect(result.isSyncing.value).toBe(false)
  })
})
