import { useCourseCache } from '~/composables/useCourseCache'
import { useFavoriteCache } from '~/composables/useFavoriteCache'
import { useProgressCache } from '~/composables/useProgressCache'

/**
 * 學員專區各頁共用的暫存同步
 * 掛載時並行呼叫課程、收藏、進度三個暫存的 checkAndRefreshCache，
 * 任一失敗都不阻擋頁面顯示。
 */
export function useStudentAreaSync() {
  const courseCache = useCourseCache()
  const favoriteCache = useFavoriteCache()
  const progressCache = useProgressCache()
  const { isProgressSyncing } = progressCache
  const { isSyncing: isCourseSyncing } = courseCache
  const { isSyncing: isFavoriteSyncing } = favoriteCache

  /** 首次同步結束（不論成功或失敗）後為 true */
  const isReady = ref(false)

  /** 任一暫存正在同步時為 true */
  const isSyncing = computed(
    () => isProgressSyncing.value || isCourseSyncing.value || isFavoriteSyncing.value,
  )

  onMounted(async () => {
    await Promise.allSettled([
      courseCache.checkAndRefreshCache(),
      favoriteCache.checkAndRefreshCache(),
      progressCache.checkAndRefreshCache(),
    ])
    isReady.value = true
  })

  return { isReady, isSyncing }
}
