<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>

    <!-- 全域 Toast 通知 -->
    <Toast position="top-center" />

    <!-- 全域 Session 過期彈窗 -->
    <Dialog v-model:visible="authStore.isSessionExpired" modal :closable="false" :draggable="false" header="系統提示"
      :style="{ width: '25rem' }">
      <div class="mb-5 p-text-secondary">
        {{ authStore.sessionExpireMessage }}
      </div>
      <div class="flex justify-end">
        <Button label="重新登入" autofocus @click="handleRelogin" />
      </div>
    </Dialog>

    <!-- 全域課程資料同步遮罩 -->
    <Transition name="slide-down">
      <div v-if="(isSyncing || isFavoriteSyncing) && !isPlayerRoute" class="fullscreen-loading">
        <ProgressSpinner style="width: 60px; height: 60px" stroke-width="4" />
        <p class="loading-text">獲取資料中請稍後...</p>
      </div>
    </Transition>

    <!-- 全域登出遮罩 -->
    <Transition name="slide-down">
      <div v-if="isLoggingOut" class="fullscreen-loading">
        <ProgressSpinner style="width: 60px; height: 60px" stroke-width="4" />
        <p class="loading-text">登出中...</p>
      </div>
    </Transition>
  </div>
</template>

<script lang="ts" setup>
import { useCourseCache } from '~/composables/useCourseCache'
import { useFavoriteCache } from '~/composables/useFavoriteCache'
import { useProgressCache } from '~/composables/useProgressCache'
import { STUDENT_AREA_TAB_ROUTES } from '~/constants/navigation'

const route = useRoute()
const authStore = useAuthStore()
const courseCache = useCourseCache()
const { isSyncing } = useCourseCache() // 未來若有更多同步場景則移到 uiStore
const favoriteCache = useFavoriteCache()
const { isSyncing: isFavoriteSyncing } = useFavoriteCache() // 未來若有更多同步場景則移到 uiStore
const uiStore = useUiStore()
const { isLoggingOut } = storeToRefs(uiStore) // 使用 storeToRefs 進行解構
const progressCache = useProgressCache()

// 看課頁以播放為主：課程與收藏快取在背景同步，不顯示全螢幕遮罩
const isPlayerRoute = computed(() => route.path.startsWith('/courses/'))

// 設定 Viewport Meta 標籤，停用使用者手動縮放（全域）
useHead({
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no' }
  ]
})

// 僅在 Client 端動態更新 head，避免 SSR/Client 品牌名稱不一致導致 hydration mismatch
if (import.meta.client) {
  useHead({
    title: () => authStore.websiteProperties?.title,
    link: [
      {
        rel: 'icon',
        type: 'image/x-icon',
        href: () => authStore.websiteProperties?.favicon
      }
    ]
  })
}

// === 全域縮放防禦邏輯 ===
const initGlobalZoomPrevention = () => {
  // 預設 body touch-action: manipulation（允許捲動與點擊，禁止縮放手勢）
  document.body.style.touchAction = 'manipulation'

  // 1. 兩指觸控防禦
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) {
      e.preventDefault()
    }
  }, { passive: false })

  // 2. iOS Safari gesturestart 防禦
  document.addEventListener('gesturestart', (e) => {
    e.preventDefault()
  }, { passive: false })

  // 3. 雙擊縮放防禦（touchend 時間差偵測）
  let lastTouchEnd = 0
  document.addEventListener('touchend', (e) => {
    const now = Date.now()
    if (now - lastTouchEnd <= 300) {
      e.preventDefault()
    }
    lastTouchEnd = now
  }, { passive: false })

  // 4. dblclick 防禦（桌面端/跨平台一致性）
  document.addEventListener('dblclick', (e) => {
    e.preventDefault()
  })
}

onMounted(() => {
  initGlobalZoomPrevention()
})

/**
 * 僅在進入看課頁面 (/courses/) 或學員專區各頁時觸發暫存同步
 * immediate: true 確保首次載入若已在目標頁面也會觸發
 */
const needsCacheRefresh = (path: string) =>
  path.startsWith('/courses/') ||
  path.startsWith('/student-area') ||
  Object.values(STUDENT_AREA_TAB_ROUTES).some((to) => path.startsWith(to))

watch(() => route.path, (newPath) => {
  if (
    authStore.isAuthenticated &&
    !authStore.isRedirecting &&
    needsCacheRefresh(newPath)
  ) {
    courseCache.checkAndRefreshCache()
    favoriteCache.checkAndRefreshCache()
    progressCache.checkAndRefreshCache()
  }
}, { immediate: true })

const handleRelogin = async () => {
  authStore.isSessionExpired = false
  await authStore.handleTokenExpired()
}
</script>

<style scoped lang="scss">
/* 全域全螢幕遮罩樣式 */
.fullscreen-loading {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: rgba(0, 0, 0, 0.8);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  z-index: 10000;
  /* 確保高於 Dialog (PrimeVue Dialog 預設 z-index 通常較高) */
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  .loading-text {
    margin-top: 1.5rem;
    color: var(--c-text-inverse);
    font-size: 1.1rem;
    font-weight: 500;
    letter-spacing: 1px;
  }
}

/* 滑動進入的轉場動畫 */
.slide-down-enter-active,
.slide-down-leave-active {
  transition: all 0.4s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.slide-down-enter-from,
.slide-down-leave-to {
  opacity: 0;
  transform: translateY(-100%);
}
</style>