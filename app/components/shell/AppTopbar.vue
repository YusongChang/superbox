<template>
  <header data-testid="app-topbar" class="app-topbar">
    <button
      type="button"
      data-testid="topbar-menu"
      class="topbar-btn topbar-menu"
      :class="{ 'is-mobile-only': !menuAlwaysVisible }"
      aria-label="開啟選單"
      aria-haspopup="dialog"
      :aria-expanded="uiStore.isMobileNavOpen ? 'true' : 'false'"
      @click="openMenu"
    >
      <i class="pi pi-bars" aria-hidden="true" />
    </button>

    <span data-testid="topbar-title" class="topbar-title">{{
      authStore.websiteProperties.title
    }}</span>

    <div class="topbar-switcher">
      <ClientOnly>
        <SubjectSwitcher />
      </ClientOnly>
    </div>

    <div class="topbar-actions">
      <button
        v-if="isPlayerRoute"
        type="button"
        data-testid="topbar-ai"
        class="topbar-ai"
        aria-label="AI助教"
        title="AI助教"
        :aria-pressed="uiStore.isAiPanelOpen ? 'true' : 'false'"
        @click="uiStore.toggleAiPanel()"
      >
        <i class="pi pi-sparkles" aria-hidden="true" />
        <span class="topbar-ai__text">AI助教</span>
      </button>

      <SpeedTest />

      <button
        type="button"
        data-testid="topbar-notifications"
        class="topbar-btn"
        aria-label="推播通知"
        title="推播通知"
        @click="uiStore.openDialog('notifications')"
      >
        <i class="pi pi-bell" aria-hidden="true" />
        <!-- 推播未讀：閃爍圓點 -->
        <span
          v-if="hasUnread"
          data-testid="notifications-unread"
          class="unread-dot is-pulsing"
          aria-hidden="true"
        />
      </button>

      <button
        type="button"
        data-testid="topbar-announcements"
        class="topbar-btn"
        aria-label="學員公告"
        title="學員公告"
        @click="uiStore.openDialog('announcements')"
      >
        <i class="pi pi-megaphone" aria-hidden="true" />
        <!-- 公告未讀：實心圓點 -->
        <span
          v-if="hasAnyUnread"
          data-testid="announcements-unread"
          class="unread-dot"
          aria-hidden="true"
        />
      </button>

      <span v-if="authStore.user?.name" data-testid="topbar-user" class="topbar-user">{{
        userGreeting
      }}</span>

      <button
        type="button"
        data-testid="topbar-logout"
        class="topbar-logout"
        aria-label="登出"
        title="登出"
        @click="handleLogout"
      >
        <span class="topbar-logout__face">
          <i class="pi pi-sign-out" aria-hidden="true" />
          <span class="topbar-logout__text">登出</span>
        </span>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import SpeedTest from '~/components/shared/SpeedTest.vue'
import SubjectSwitcher from '~/components/shell/SubjectSwitcher.vue'
import { useAnnouncementCache } from '~/composables/useAnnouncementCache'
import { useNotificationCache } from '~/composables/useNotificationCache'
import { useAuthStore } from '~/stores/auth'
import { useUiStore } from '~/stores/ui'

/**
 * 頂部列：選單按鈕、品牌、科目選單、AI助教（看課頁）、測速、通知、公告、學員稱呼與登出
 */
withDefaults(
  defineProps<{
    /** 選單按鈕是否在桌面也顯示（劇院模式下側邊欄改由抽屜開啟） */
    menuAlwaysVisible?: boolean
  }>(),
  { menuAlwaysVisible: false },
)

const authStore = useAuthStore()
const uiStore = useUiStore()
const route = useRoute()
const { hasUnread, backgroundInit: notificationBackgroundInit } = useNotificationCache()
const { hasAnyUnread, backgroundInit: announcementBackgroundInit } = useAnnouncementCache()

/** 學員稱呼：姓名末兩字 */
const userGreeting = computed(() => {
  const name = authStore.user?.name ?? ''
  return `${name.slice(-2)} 您好`
})

/** 看課頁（/courses/…）才顯示 AI助教 按鈕 */
const isPlayerRoute = computed(() => route.path.startsWith('/courses/'))

const openMenu = () => {
  uiStore.isMobileNavOpen = true
}

/** 現行沒有確認對話框，直接登出 */
const handleLogout = () => {
  authStore.logoutWithRedirect()
}

// 背景初始化推播通知與公告暫存（取得列表以判斷未讀圓點）
onMounted(() => {
  notificationBackgroundInit()
  announcementBackgroundInit()
})
</script>

<style scoped lang="scss">
.app-topbar {
  position: sticky;
  top: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-shrink: 0;
  height: var(--header-h);
  padding: 0 1rem;
  background-color: var(--c-surface);
  border-bottom: 1px solid var(--c-border);
  font-family: var(--font-sans);
}

/* 圖示按鈕：點擊區 40×40 */
.topbar-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: none;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--c-text-2);
  font-size: 1rem;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;

  &:hover {
    background-color: var(--c-bg-deep);
    color: var(--c-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary-mid);
    outline-offset: -2px;
  }
}

.topbar-menu {
  margin-left: -0.5rem;
}

@media (min-width: 769px) {
  .topbar-menu.is-mobile-only {
    display: none;
  }
}

.topbar-title {
  flex-shrink: 0;
  max-width: 14rem;
  font-size: 0.9375rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--c-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.topbar-switcher {
  flex: 1 1 auto;
  min-width: 0;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
  margin-left: auto;
}

/* AI助教：只在看課頁出現的填色按鈕；面板開啟時（aria-pressed）加一圈內框 */
.topbar-ai {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  flex-shrink: 0;
  height: 2.25rem;
  padding: 0 0.75rem;
  border: none;
  border-radius: var(--r-sm);
  background-color: var(--c-ai);
  color: var(--c-text-inverse);
  font-family: var(--font-sans);
  font-size: 0.8125rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;

  &[aria-pressed='true'] {
    box-shadow: inset 0 0 0 2px rgba(var(--c-primary-rgb), 0.35);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary-mid);
    outline-offset: -2px;
  }
}

/* 未讀圓點：只作為標記，使用 --c-highlight */
.unread-dot {
  position: absolute;
  top: 0.4375rem;
  right: 0.4375rem;
  width: 0.625rem;
  height: 0.625rem;
  border: 2px solid var(--c-surface);
  border-radius: var(--r-pill);
  background-color: var(--c-highlight);

  &.is-pulsing {
    animation: unread-pulse 1.6s ease-out infinite;
  }
}

@keyframes unread-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--c-highlight-rgb), 0.55);
  }

  70%,
  100% {
    box-shadow: 0 0 0 6px rgba(var(--c-highlight-rgb), 0);
  }
}

.topbar-user {
  flex-shrink: 0;
  margin: 0 0.25rem 0 0.5rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--c-text-2);
  white-space: nowrap;
}

/* 登出：外層是 40px 高的點擊區，內層才是看得到的按鈕 */
.topbar-logout {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;

  &:focus-visible {
    outline: none;
  }

  &:hover .topbar-logout__face {
    background-color: var(--c-primary-mid);
  }

  &:focus-visible .topbar-logout__face {
    outline: 2px solid var(--c-accent-vivid);
    outline-offset: 2px;
  }
}

.topbar-logout__face {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  height: 2rem;
  padding: 0 0.75rem;
  border-radius: var(--r-sm);
  background-color: var(--c-primary);
  color: var(--c-text-inverse);
  font-size: 0.8125rem;
  font-weight: 700;
  white-space: nowrap;
  transition: background-color 0.15s ease;
}

@media (max-width: 768px) {
  .app-topbar {
    gap: 0.25rem;
    padding: 0 0.5rem;
  }

  .topbar-menu {
    margin-left: 0;
  }

  .topbar-actions {
    gap: 0;
  }

  /* 手機：隱藏品牌文字與稱呼，把寬度留給科目選單 */
  .topbar-title,
  .topbar-ai__text,
  .topbar-user,
  .topbar-logout__text {
    display: none;
  }

  .topbar-logout__face {
    justify-content: center;
    width: 2rem;
    padding: 0;
  }

  /* AI助教 只留圖示：高度仍是 2.25rem，用偽元素把點擊區上下各補 2px，湊成 40×40 */
  .topbar-ai {
    position: relative;
    min-width: 2.5rem;
    padding: 0;
    font-size: 1rem;

    &::before {
      content: '';
      position: absolute;
      inset: -0.125rem 0;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .unread-dot.is-pulsing {
    animation: none;
  }

  .topbar-btn,
  .topbar-logout__face {
    transition: none;
  }
}
</style>
