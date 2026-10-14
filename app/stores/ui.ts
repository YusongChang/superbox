import { defineStore } from 'pinia'

/** 由頂部列開啟的全域彈窗 */
export type AppDialog = 'announcements' | 'notifications'

/** 所有合法的彈窗名稱 */
export const APP_DIALOGS: readonly AppDialog[] = ['announcements', 'notifications']

/** 判斷任意值（例如網址參數）是否為合法的彈窗名稱 */
export function isAppDialog(value: unknown): value is AppDialog {
  return typeof value === 'string' && (APP_DIALOGS as readonly string[]).includes(value)
}

export const useUiStore = defineStore('ui', () => {
  /** 登出中狀態，供 app.vue 顯示全螢幕遮罩 */
  const isLoggingOut = ref(false)

  /** 目前開啟的彈窗；null 表示沒有 */
  const activeDialog = ref<AppDialog | null>(null)

  /** 彈窗開啟後要直接顯示的項目編號（例如舊網址 /notifications/:id） */
  const dialogTargetId = ref<string | null>(null)

  /** 桌面側邊欄是否收合 */
  const isSidebarCollapsed = ref(false)

  /** 抽屜選單是否開啟（手機與劇院模式共用） */
  const isMobileNavOpen = ref(false)

  /** 看課頁右側的 AI 助教面板是否開啟；不持久化 */
  const isAiPanelOpen = ref(false)

  function openDialog(name: AppDialog, targetId?: string) {
    activeDialog.value = name
    dialogTargetId.value = targetId ?? null
  }

  function closeDialog() {
    activeDialog.value = null
    dialogTargetId.value = null
  }

  function openAiPanel() {
    isAiPanelOpen.value = true
  }

  function closeAiPanel() {
    isAiPanelOpen.value = false
  }

  function toggleAiPanel() {
    isAiPanelOpen.value = !isAiPanelOpen.value
  }

  return {
    isLoggingOut,
    activeDialog,
    dialogTargetId,
    isSidebarCollapsed,
    isMobileNavOpen,
    isAiPanelOpen,
    openDialog,
    closeDialog,
    openAiPanel,
    closeAiPanel,
    toggleAiPanel
  }
}, {
  persist: {
    pick: ['isSidebarCollapsed'],
    storage: piniaPluginPersistedstate.localStorage(),
  },
})
