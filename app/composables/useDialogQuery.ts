import { DIALOG_QUERY_KEY, DIALOG_TARGET_QUERY_KEY } from '~/constants/navigation'
import { isAppDialog, useUiStore } from '~/stores/ui'

/**
 * 依網址參數開啟彈窗（供版面呼叫一次）
 * 讀到合法的 dialog 參數時呼叫 uiStore.openDialog，
 * 接著以 router.replace 移除 dialog 與 dialogId，避免重新整理後再次開啟。
 * 其他網址參數原樣保留。
 */
export function useDialogQuery(): void {
  // 只在用戶端執行
  if (!import.meta.client) return

  const route = useRoute()
  const router = useRouter()
  const uiStore = useUiStore()

  watch(
    () => route.query,
    (query) => {
      const hasDialog = DIALOG_QUERY_KEY in query
      const hasTarget = DIALOG_TARGET_QUERY_KEY in query
      // 兩個參數都不在（包含移除後的第二次執行）直接返回，避免無窮迴圈
      if (!hasDialog && !hasTarget) return

      const name = query[DIALOG_QUERY_KEY]
      if (isAppDialog(name)) {
        const targetId = query[DIALOG_TARGET_QUERY_KEY]
        uiStore.openDialog(
          name,
          typeof targetId === 'string' && /^\d+$/.test(targetId) ? targetId : undefined,
        )
      }

      // 不帶 path（保留目前路徑）；hash 以 route.hash 帶上，否則 vue-router 會清空；其餘參數原樣保留
      const rest = Object.fromEntries(
        Object.entries(query).filter(
          ([key]) => key !== DIALOG_QUERY_KEY && key !== DIALOG_TARGET_QUERY_KEY,
        ),
      )
      router.replace({ query: rest, hash: route.hash }).catch(() => {})
    },
    { immediate: true },
  )
}
