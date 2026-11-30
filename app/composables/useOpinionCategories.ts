import { useBackendApi } from '~/composables/useBackendApi'
import type { OpinionCategoriesResponse, OpinionCategory } from '~/types'

// === 模組層級狀態（單例共享）===
// 問題分類清單變動頻率極低，取得成功後放在記憶體，整個瀏覽期間共用；失敗不快取，下次再試
const categories = ref<OpinionCategory[]>([])
const isLoading = ref(false)
const loadFailed = ref(false)
let loaded = false
let inflight: Promise<void> | null = null

/** 清除快取（測試用） */
export function resetOpinionCategoriesCache() {
  categories.value = []
  isLoading.value = false
  loadFailed.value = false
  loaded = false
  inflight = null
}

/**
 * 問題分類清單（4.5 GET /reports/feedback/categories）
 * load() 在已有快取時不會重打 API，載入中重複呼叫會共用同一個請求。
 */
export function useOpinionCategories() {
  async function fetchCategories() {
    isLoading.value = true
    loadFailed.value = false
    try {
      const api = useBackendApi()
      const response = await api.get<OpinionCategoriesResponse>('/reports/feedback/categories')
      if (!response.data?.success) throw new Error('取得問題分類失敗')
      categories.value = response.data.data.items
      loaded = true
    } catch (e) {
      console.warn('取得問題分類失敗:', e)
      loadFailed.value = true
    } finally {
      isLoading.value = false
      inflight = null
    }
  }

  function load(): Promise<void> {
    if (loaded) return Promise.resolve()
    inflight ??= fetchCategories()
    return inflight
  }

  return { categories, isLoading, loadFailed, load }
}
