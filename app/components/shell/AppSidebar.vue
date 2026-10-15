<template>
  <nav
    data-testid="app-sidebar"
    aria-label="主要導覽"
    class="app-sidebar"
    :class="[`is-${variant}`, { 'is-collapsed': isCollapsed, 'is-ready': isReady }]"
  >
    <div v-if="variant === 'rail'" class="app-sidebar__head">
      <span data-testid="sidebar-greeting" class="app-sidebar__head-text">{{ headText }}</span>
      <button
        type="button"
        data-testid="sidebar-toggle"
        class="app-sidebar__toggle"
        :aria-label="toggleLabel"
        :title="toggleLabel"
        :aria-expanded="!isCollapsed"
        @click="toggleCollapsed"
      >
        <i
          :class="isCollapsed ? 'pi pi-angle-double-right' : 'pi pi-angle-double-left'"
          aria-hidden="true"
        />
      </button>
    </div>

    <ul class="app-sidebar__list">
      <li v-for="item in NAV_ITEMS" :key="item.key">
        <NuxtLink
          :data-testid="`nav-${item.key}`"
          :to="resolveTo(item)"
          class="nav-item"
          :class="{ 'is-active': isActive(item) }"
          :aria-current="isActive(item) ? 'page' : undefined"
          :title="item.label"
          :aria-label="item.label"
          @click="emit('navigate')"
        >
          <i :class="item.icon" class="nav-icon" aria-hidden="true" />
          <span class="nav-label">{{ item.label }}</span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>

<script setup lang="ts">
import { NAV_ITEMS, type NavItem } from '~/constants/navigation'
import { useAuthStore } from '~/stores/auth'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { useUiStore } from '~/stores/ui'

/**
 * 側邊欄導覽
 * rail：桌面版常駐、可收合；drawer：放在抽屜內，寬度填滿、不可收合。
 */
const props = withDefaults(
  defineProps<{
    /** 呈現方式 */
    variant?: 'rail' | 'drawer'
  }>(),
  { variant: 'rail' },
)

const emit = defineEmits<{
  /** 任一導覽項目被點擊後觸發 */
  navigate: []
}>()

const route = useRoute()
const uiStore = useUiStore()
const authStore = useAuthStore()
const currentSubjectStore = useCurrentSubjectStore()

/**
 * 收合狀態與記住的科目都存在 localStorage，伺服器端讀不到。
 * 掛載後才採用這些值，避免 class 與 href 的 hydration 不一致。
 * 用戶端重新掛載時（例如離開劇院模式）不在 hydration 期間，一開始就可採用，
 * 不必先畫出展開的寬度再收合。
 */
const isMounted = ref(import.meta.client && !useNuxtApp().isHydrating)

/**
 * 寬度轉場的開關：掛載並畫出第一個畫面之後才啟用，
 * 讓初次套用收合狀態時直接到位，不播放動畫。
 */
const isReady = ref(false)
let readyFrame = 0

onMounted(() => {
  isMounted.value = true
  // 第一個畫格先以無轉場的方式畫出收合後的寬度，下一個畫格才開啟轉場
  readyFrame = requestAnimationFrame(() => {
    readyFrame = requestAnimationFrame(() => {
      readyFrame = 0
      isReady.value = true
    })
  })
})

onBeforeUnmount(() => {
  if (readyFrame) cancelAnimationFrame(readyFrame)
})

const isCollapsed = computed(
  () => props.variant === 'rail' && isMounted.value && uiStore.isSidebarCollapsed,
)

/** 頭部文字：學員稱呼；沒有姓名時顯示「功能選單」 */
const headText = computed(() => formatGreeting(authStore.user?.name) || '功能選單')

const toggleLabel = computed(() => (isCollapsed.value ? '展開選單' : '收合選單'))

const toggleCollapsed = () => {
  uiStore.isSidebarCollapsed = !uiStore.isSidebarCollapsed
}

const resolveTo = (item: NavItem) => {
  if (item.to !== 'player') return item.to
  return isMounted.value ? currentSubjectStore.playerPath : '/myCourses'
}

const isActive = (item: NavItem) => route.path.startsWith(item.activePrefix)
</script>

<style scoped lang="scss">
.app-sidebar {
  display: flex;
  flex-direction: column;
  width: var(--sidebar-w);
  height: 100%;
  background-color: var(--c-nav-bg);
  color: var(--c-nav-text);
  font-family: var(--font-sans);
  overflow: hidden;

  &.is-ready {
    transition: width 0.22s cubic-bezier(0.4, 0, 0.2, 1);
  }

  &.is-collapsed {
    width: var(--sidebar-w-collapsed);
  }

  &.is-drawer {
    width: 100%;
    transition: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .app-sidebar.is-ready {
    transition: none;
  }
}

.app-sidebar__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: var(--header-h);
  padding: 0 0.5rem 0 1rem;
  border-bottom: 1px solid var(--c-nav-border);
}

.app-sidebar__head-text {
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  white-space: nowrap;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.app-sidebar__toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: none;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--c-nav-text);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;

  &:hover {
    background-color: var(--c-nav-hover);
    color: var(--c-nav-active-text);
  }

  &:focus-visible {
    outline: 2px solid var(--c-accent-vivid);
    outline-offset: -2px;
  }
}

.app-sidebar__list {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0.5rem 0;
  list-style: none;
  overflow-x: hidden;
  overflow-y: auto;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 2.75rem;
  padding: 0 1rem 0 calc(1rem - 3px);
  /* 選中項目左側的色條；未選中時保留相同寬度，避免文字位移 */
  border-left: 3px solid transparent;
  color: var(--c-nav-text);
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.4;
  text-decoration: none;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;

  &:hover {
    background-color: var(--c-nav-hover);
    color: var(--c-nav-active-text);
  }

  &:focus-visible {
    outline: 2px solid var(--c-accent-vivid);
    outline-offset: -2px;
  }

  &.is-active {
    border-left-color: var(--c-accent);
    background-color: var(--c-nav-active);
    color: var(--c-nav-active-text);
    font-weight: 700;
  }
}

.nav-icon {
  flex-shrink: 0;
  width: 1.25rem;
  font-size: 1rem;
  text-align: center;
}

.nav-label {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 收合：只留圖示，文字由連結的 title 與 aria-label 提供 */
.app-sidebar.is-collapsed {
  .app-sidebar__head {
    justify-content: center;
    padding: 0;
  }

  .app-sidebar__head-text,
  .nav-label {
    display: none;
  }

  .nav-item {
    justify-content: center;
    gap: 0;
    padding: 0 3px 0 0;
  }
}

/* 抽屜：加大點擊區與字級，方便觸控 */
.app-sidebar.is-drawer {
  .nav-item {
    min-height: 3rem;
    font-size: 0.9375rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .app-sidebar,
  .app-sidebar__toggle,
  .nav-item {
    transition: none;
  }
}
</style>
