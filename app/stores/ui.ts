import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', () => {
  /** 登出中狀態，供 app.vue 顯示全螢幕遮罩 */
  const isLoggingOut = ref(false)

  return {
    isLoggingOut
  }
})