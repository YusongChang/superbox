<template>
  <div
    data-testid="app-shell"
    class="app-shell"
    :class="{ 'is-theater': isTheaterMode, 'is-player-route': isPlayerRoute }"
  >
    <!-- 桌面側邊欄；劇院模式時改由抽屜開啟 -->
    <aside v-if="!isTheaterMode" data-testid="shell-rail" class="shell-rail">
      <AppSidebar variant="rail" />
    </aside>

    <div class="shell-column">
      <AppTopbar :menu-always-visible="isTheaterMode" />

      <main class="layout-main" :class="{ 'fluid-width': isTheaterMode || isPlayerRoute }">
        <slot />
      </main>

      <!-- 全域版本號與版權顯示 -->
      <footer v-if="!isTheaterMode" data-testid="shell-footer" class="layout-footer">
        <div class="footer-content">
          <div class="footer-copyright">
            © {{ currentYear }} 智基科技開發股份有限公司 All Rights Reserved.
          </div>
          <div class="footer-version">ver. {{ config.version }}</div>
        </div>
      </footer>
    </div>

    <!-- 抽屜選單：手機與劇院模式共用 -->
    <Drawer
      v-model:visible="uiStore.isMobileNavOpen"
      :header="menuHeader"
      position="left"
      block-scroll
      class="shell-drawer"
    >
      <AppSidebar variant="drawer" @navigate="uiStore.isMobileNavOpen = false" />
    </Drawer>

    <!-- 頂部列開啟的公告、通知彈窗 -->
    <ClientOnly>
      <AnnouncementsDialog />
      <NotificationsDialog />
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import AnnouncementsDialog from '~/components/shell/AnnouncementsDialog.vue'
import AppSidebar from '~/components/shell/AppSidebar.vue'
import AppTopbar from '~/components/shell/AppTopbar.vue'
import NotificationsDialog from '~/components/shell/NotificationsDialog.vue'
import { COMPACT_SHELL_QUERY } from '~/constants/breakpoints'
import { useDialogQuery } from '~/composables/useDialogQuery'
import { useAuthStore } from '~/stores/auth'
import { useUiStore } from '~/stores/ui'

/**
 * 預設版面：側邊欄、頂部列、主要內容與頁尾
 *
 * 看課頁的模擬全螢幕是 position: fixed; z-index: 9999 的播放器外層。
 * 包住 <slot /> 的每一層（app-shell、shell-column、layout-main）都不得建立
 * 堆疊層或 fixed 的包含區塊，否則播放器會被頂部列或側邊欄蓋住。
 * 所以這三層只用 flex 排列，不加定位、transform、filter、contain、overflow。
 */
const config = useAppConfig()
const route = useRoute()
const uiStore = useUiStore()
const authStore = useAuthStore()

/** 抽屜標題：學員稱呼；沒有姓名時顯示「功能選單」 */
const menuHeader = computed(() => formatGreeting(authStore.user?.name) || '功能選單')

/** 劇院模式狀態（跨頁面共享）：主要內容滿版、隱藏側邊欄與頁尾 */
const isTheaterMode = useState<boolean>('theater-mode', () => false)
const currentYear = new Date().getFullYear()

/** 看課頁：頂部列不固定，隨頁面捲走（見樣式的 is-player-route） */
const isPlayerRoute = computed(() => route.path.startsWith('/courses/'))

// 路由變更時關閉抽屜
watch(
  () => route.fullPath,
  () => {
    uiStore.isMobileNavOpen = false
  },
)

// 進出劇院模式時關閉抽屜；不更動側邊欄的收合狀態，離開後自然恢復
watch(isTheaterMode, () => {
  uiStore.isMobileNavOpen = false
})

// 抽屜關閉後把焦點還給開啟它的選單按鈕；按鈕不存在或被隱藏（桌面非劇院模式）時不處理
watch(
  () => uiStore.isMobileNavOpen,
  async (isOpen, wasOpen) => {
    if (!import.meta.client || isOpen || !wasOpen) return
    await nextTick()
    const menuButton = document.querySelector<HTMLElement>('[data-testid="topbar-menu"]')
    if (!menuButton || getComputedStyle(menuButton).display === 'none') return
    menuButton.focus()
  },
)

// 依網址參數開啟公告、通知彈窗（舊網址轉址過來時使用）
useDialogQuery()

/**
 * 彈窗開啟期間的鍵盤防護
 *
 * 播放器在 window 上監聽快捷鍵（方向鍵、空白鍵）。彈窗開啟時焦點可能在標題列的關閉鈕，
 * 或在點擊純文字後落到 body，這些位置都在彈窗內容根元素之外，所以在 document 的冒泡階段
 * 攔下按鍵，不讓它傳到 window。Escape 放行；彈窗內與 document 上的其他監聽器不受影響。
 */
const blockShortcutKeys = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') event.stopPropagation()
}

/** 目前是否已註冊鍵盤防護（同一時間最多一個監聽器） */
let isKeyGuardActive = false

const setKeyGuard = (active: boolean) => {
  if (!import.meta.client || active === isKeyGuardActive) return
  if (active) {
    document.addEventListener('keydown', blockShortcutKeys)
  } else {
    document.removeEventListener('keydown', blockShortcutKeys)
  }
  isKeyGuardActive = active
}

watch(
  () => uiStore.activeDialog,
  (name) => {
    setKeyGuard(name !== null)
  },
  // sync：彈窗狀態一變就立刻註冊或移除，不等到下一次畫面更新
  { immediate: true, flush: 'sync' },
)

/** 視窗離開精簡版面（手機寬度，或橫向手機）時，桌面側邊欄會出現，抽屜不需再開著 */
let mobileQuery: MediaQueryList | null = null

const handleViewportChange = (event: MediaQueryListEvent) => {
  if (!event.matches && !isTheaterMode.value) {
    uiStore.isMobileNavOpen = false
  }
}

onMounted(() => {
  if (typeof window.matchMedia !== 'function') return
  mobileQuery = window.matchMedia(COMPACT_SHELL_QUERY)
  mobileQuery.addEventListener('change', handleViewportChange)
})

onBeforeUnmount(() => {
  mobileQuery?.removeEventListener('change', handleViewportChange)
  mobileQuery = null

  // 版面卸載（例如前往沒有版面的頁面）：關閉彈窗並移除鍵盤防護
  uiStore.closeDialog()
  setKeyGuard(false)
})
</script>

<style scoped lang="scss">
.app-shell {
  display: flex;
  align-items: flex-start;
  min-height: 100vh;
  background-color: var(--c-bg);
}

.shell-rail {
  position: sticky;
  top: 0;
  z-index: 90;
  flex-shrink: 0;
  height: 100vh;

  /* 與 COMPACT_SHELL_QUERY 相同：手機寬度，或觸控的矮視窗（橫向手機） */
  @media (max-width: 768px), (hover: none) and (pointer: coarse) and (max-height: 500px) {
    display: none;
  }
}

/*
 * 看課頁：頂部列改回一般文件流，隨頁面捲走，不與播放器內的元素重疊。
 * 頂部列是 .shell-column 的 flex 項目；flex 項目即使是 static，z-index 不是 auto 時仍會建立堆疊層，
 * 播放器外層 isolation: isolate 後整層位在 z-index 0，手機的設定選單會被頂部列蓋住，
 * 所以一併重設為 auto。
 */
.app-shell.is-player-route :deep(.app-topbar) {
  position: static;
  z-index: auto;
}

.shell-column {
  flex: 1;
  min-width: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.layout-main {
  flex: 1;
  padding: 2rem;
  max-width: 1400px;
  margin: 0 auto;
  width: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: stretch;

  @media (max-width: 768px) {
    padding: 1rem;
  }

  @media (max-width: 480px) {
    padding: 0.5rem;
  }

  @media (max-width: 400px) {
    padding: 0.25rem;
  }

  &.fluid-width {
    max-width: 100%;
    padding: 0;
  }
}

.layout-footer {
  width: 100%;
  background-color: transparent;
  padding: 1rem 2rem;

  @media (max-width: 768px) {
    padding: 1rem;
  }

  .footer-content {
    max-width: 1400px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    gap: 0.5rem;
  }

  .footer-copyright {
    font-size: 0.875rem;
    color: var(--c-text-2);
    text-align: center;
  }

  .footer-version {
    font-size: 0.875rem;
    color: var(--c-text-muted);
    position: absolute;
    right: 0;
  }

  @media (max-width: 640px) {
    .footer-content {
      flex-direction: column;
      text-align: center;
    }

    .footer-version {
      position: static;
      margin-top: 0.5rem;
    }
  }
}

/* 列印（學習報告的「列印學習報告」）：只印頁面內容，不印側邊欄、頂部列與頁尾 */
@media print {
  .shell-rail,
  .app-topbar,
  .layout-footer {
    display: none;
  }

  .layout-main {
    max-width: none;
  }
}
</style>

<!-- 抽屜會被傳送到 body，scoped 樣式套不到，所以另外寫一段 -->
<style lang="scss">
/* 選擇器多帶一層 .p-drawer-left，確保寬度蓋過 PrimeVue 的預設值 */
.p-drawer-left .shell-drawer.p-drawer {
  --p-drawer-background: var(--c-nav-bg);
  --p-drawer-color: var(--c-nav-active-text);
  --p-drawer-border-color: var(--c-nav-border);
  --p-button-text-secondary-color: var(--c-nav-text);
  --p-button-text-secondary-hover-background: var(--c-nav-hover);
  --p-button-text-secondary-active-background: var(--c-nav-active);

  width: min(17.5rem, 82vw);
  background-color: var(--c-nav-bg);
  color: var(--c-nav-active-text);
  border-color: var(--c-nav-border);

  .p-drawer-header {
    padding: 0.75rem 0.75rem 0.75rem 1rem;
    border-bottom: 1px solid var(--c-nav-border);
  }

  .p-drawer-title {
    font-size: 0.9375rem;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .p-drawer-content {
    padding: 0;
  }
}
</style>
