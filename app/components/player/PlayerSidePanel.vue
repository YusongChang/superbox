<template>
  <aside
    ref="rootEl"
    data-testid="player-side-panel"
    class="player-side-panel"
    :class="{ 'is-collapsed': collapsed, 'is-ai-open': uiStore.isAiPanelOpen }"
    aria-label="課程資訊面板"
  >
    <!-- ☰：收合或展開右側面板；< 1024px 以 CSS 隱藏 -->
    <button
      type="button"
      data-testid="side-panel-toggle"
      class="side-panel-toggle"
      :aria-label="collapsed ? '展開面板' : '收合面板'"
      :title="collapsed ? '展開面板' : '收合面板'"
      :aria-expanded="collapsed ? 'false' : 'true'"
      @click="emit('update:collapsed', !collapsed)"
    >
      <i class="pi pi-bars" aria-hidden="true" />
    </button>

    <!-- 分頁列與分頁內容：AI 面板顯示或面板收合時隱藏（不卸載） -->
    <div
      v-show="!uiStore.isAiPanelOpen && !isCollapsedView"
      data-testid="side-tabs-area"
      class="side-tabs-area"
    >
      <div role="tablist" data-testid="side-tabs" class="side-tabs" aria-label="課程資訊">
        <button
          v-for="tab in SIDE_TABS"
          :id="tabId(tab.key)"
          :key="tab.key"
          type="button"
          role="tab"
          :data-testid="`side-tab-${tab.key}`"
          class="side-tab"
          :class="{ 'is-active': activeTab === tab.key }"
          :aria-selected="activeTab === tab.key ? 'true' : 'false'"
          :aria-controls="panelId(tab.key)"
          @click="selectTab(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- 課堂：一開始就渲染；切換課堂期間鎖定 -->
      <div
        v-show="activeTab === 'lessons'"
        :id="panelId('lessons')"
        role="tabpanel"
        :aria-labelledby="tabId('lessons')"
        :aria-busy="locked ? 'true' : undefined"
        data-testid="side-content-lessons"
        class="side-content"
        :class="{ 'is-locked': locked }"
      >
        <CourseStructure
          :videos="videos"
          :active-video-file="activeVideoFile"
          :class-id="classId"
          :course-title="courseTitle"
          :total-duration="totalDuration"
          :global-progress="globalProgress"
          :favorite-ids="favoriteIds"
          :loading="favoriteLoading"
          @navigate="forwardNavigate"
          @toggle-favorite="forwardToggleFavorite"
        />
      </div>

      <!-- 字幕：第一次選中時才渲染 -->
      <div
        v-if="mountedTabs.subtitles"
        v-show="activeTab === 'subtitles'"
        :id="panelId('subtitles')"
        role="tabpanel"
        :aria-labelledby="tabId('subtitles')"
        data-testid="side-content-subtitles"
        class="side-content"
      >
        <SubtitleHelper :current-time="currentTime" @jump="forwardJump" />
      </div>

      <!-- 教材：第一次選中時才渲染 -->
      <div
        v-if="mountedTabs.materials"
        v-show="activeTab === 'materials'"
        :id="panelId('materials')"
        role="tabpanel"
        :aria-labelledby="tabId('materials')"
        data-testid="side-content-materials"
        class="side-content"
      >
        <CourseDescription :video-name="activeVideoFile" />
      </div>
    </div>

    <!-- AI 助教：第一次開啟時才渲染，之後以 v-show 保留對話 -->
    <div
      v-if="hasAiMounted"
      v-show="uiStore.isAiPanelOpen && !isCollapsedView"
      data-testid="side-ai"
      class="side-ai"
    >
      <AiAssistantPanel
        :video-name="activeVideoFile"
        :course-seq="courseSeq"
        :subject-name="subjectName"
        :video-files="videoFileList"
        @play-source="forwardPlaySource"
      />
    </div>
  </aside>
</template>

<script setup lang="ts">
import AiAssistantPanel from '~/components/player/AiAssistantPanel.vue'
import CourseDescription from '~/components/player/CourseDescription.vue'
import CourseStructure from '~/components/player/CourseStructure.vue'
import SubtitleHelper from '~/components/player/SubtitleHelper.vue'
import { useUiStore } from '~/stores/ui'
import type { ApiVideoItem } from '~/types'

/**
 * 看課頁右側面板：☰ 收合、課堂／字幕／教材三個分頁，AI 助教開啟時取代分頁
 *
 * 選中的分頁存在元件內（預設「課堂」，不持久化）；字幕、教材與 AI 面板第一次顯示時才掛載，
 * 之後只以 v-show 切換，AI 對話在面板關閉後保留。
 * 桌面（≥ 1024px）為 sticky、固定高度的面板，內容區自行捲動；手機為一般排版的全寬卡片，
 * 不顯示 ☰，收合狀態視為展開。
 */
type SideTab = 'lessons' | 'subtitles' | 'materials'

const props = defineProps<{
  // 課堂分頁：原樣轉交給 CourseStructure
  videos: ApiVideoItem[]
  activeVideoFile: string
  classId: string
  courseTitle: string
  totalDuration: string
  globalProgress: number
  favoriteIds: string[]
  favoriteLoading: boolean
  /** 字幕分頁：目前播放秒數 */
  currentTime: number
  /** 班級選課序（AI 面板） */
  courseSeq: string
  /** AI 面板標題旁的科目標籤 */
  subjectName: string
  /** 右側面板是否收合（v-model:collapsed） */
  collapsed: boolean
  /** 切換課堂期間鎖定課堂分頁（播放頁傳入切換課堂中或影片載入中） */
  locked: boolean
}>()

const emit = defineEmits<{
  navigate: [videoFile: string]
  'toggle-favorite': [videoFile: string]
  jump: [seconds: number]
  'play-source': [videoFile: string, seconds: number]
  'update:collapsed': [value: boolean]
}>()

const SIDE_TABS: ReadonlyArray<{ key: SideTab; label: string }> = [
  { key: 'lessons', label: '課堂' },
  { key: 'subtitles', label: '字幕' },
  { key: 'materials', label: '教材' },
]

/** 單欄版面的斷點，與播放頁的兩欄／單欄分界相同 */
const NARROW_QUERY = '(max-width: 1023px)'

const uiStore = useUiStore()
const rootEl = ref<HTMLElement | null>(null)

const activeTab = ref<SideTab>('lessons')

/** 已掛載過的分頁：課堂一開始就渲染，其餘第一次選中時才渲染 */
const mountedTabs = reactive<Record<SideTab, boolean>>({
  lessons: true,
  subtitles: false,
  materials: false,
})

const selectTab = (tab: SideTab) => {
  mountedTabs[tab] = true
  activeTab.value = tab
}

const idPrefix = useId()
const tabId = (tab: SideTab) => `${idPrefix}-tab-${tab}`
const panelId = (tab: SideTab) => `${idPrefix}-panel-${tab}`

/** AI 面板第一次開啟時才掛載；掛載時已是開啟狀態（頁面載入期間就按了 AI助教）也直接掛載 */
const hasAiMounted = ref(uiStore.isAiPanelOpen)

/**
 * 視窗是否為單欄寬度（< 1024px）。
 * 收合只在桌面生效：從桌面收合後縮窄視窗（例如平板轉為直向），手機版沒有 ☰ 可以展開，
 * 所以單欄時一律顯示內容。掛載後才讀取，伺服器端與第一次畫面都視為桌面。
 */
const isNarrowViewport = ref(false)
let narrowQuery: MediaQueryList | null = null

const handleViewportChange = (event: MediaQueryListEvent) => {
  isNarrowViewport.value = event.matches
}

/** 收合狀態實際生效（桌面且已收合） */
const isCollapsedView = computed(() => props.collapsed && !isNarrowViewport.value)

onMounted(() => {
  if (typeof window.matchMedia !== 'function') return
  narrowQuery = window.matchMedia(NARROW_QUERY) ?? null
  isNarrowViewport.value = Boolean(narrowQuery?.matches)
  if (typeof narrowQuery?.addEventListener === 'function') {
    narrowQuery.addEventListener('change', handleViewportChange)
  }
})

onBeforeUnmount(() => {
  if (typeof narrowQuery?.removeEventListener === 'function') {
    narrowQuery.removeEventListener('change', handleViewportChange)
  }
  narrowQuery = null
})

// AI 面板由關閉變為開啟：掛載面板；收合中先展開；手機捲到面板位置
watch(
  () => uiStore.isAiPanelOpen,
  (open: boolean) => {
    if (!open) return
    hasAiMounted.value = true
    if (props.collapsed) emit('update:collapsed', false)
    const isNarrow =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      Boolean(window.matchMedia(NARROW_QUERY)?.matches)
    if (isNarrow) {
      nextTick(() => {
        rootEl.value?.scrollIntoView({ block: 'start', behavior: 'smooth' })
      })
    }
  },
)

/** AI 面板可播放的課堂編碼（出處連結只接受本科目的課堂） */
const videoFileList = computed(() => props.videos.map((v: ApiVideoItem) => v.VideoFile))

// 子元件事件轉發（除 forwardPlaySource 轉交兩個參數外，其餘只轉交第一個參數）；
// forwardNavigate 與 forwardPlaySource 另在窄螢幕時捲回頂端
// 窄螢幕的課堂清單在影片與工具下方，切換到另一堂課後捲回頁面頂端的影片
// （舊版 Drawer 選完會自動關閉）；桌面或點目前的課堂不捲動
const forwardNavigate = (videoFile: string) => {
  const isOtherLesson = videoFile !== props.activeVideoFile
  emit('navigate', videoFile)
  if (isOtherLesson && isNarrowViewport.value) window.scrollTo({ top: 0, behavior: 'smooth' })
}

// AI 面板在窄螢幕位於影片下方，播放出處後捲回頁面頂端的影片
const forwardPlaySource = (videoFile: string, seconds: number) => {
  emit('play-source', videoFile, seconds)
  if (isNarrowViewport.value) window.scrollTo({ top: 0, behavior: 'smooth' })
}

const forwardToggleFavorite = (videoFile: string) => {
  emit('toggle-favorite', videoFile)
}

const forwardJump = (seconds: number) => {
  emit('jump', seconds)
}
</script>

<style scoped lang="scss">
/*
 * 右側面板：桌面 sticky、固定高度，內容區自行捲動；手機是一般排版的全寬卡片。
 * 不設定 z-index。本元件不是播放器的祖先，不受模擬全螢幕的堆疊層限制。
 */
.player-side-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--r-xl);
  background-color: var(--c-surface);
  box-shadow: var(--sh-card);
  scroll-margin-top: 0.75rem;

  @media (min-width: 1024px) {
    position: sticky;
    // 看課頁的頂部列不固定，捲動前佔用 --header-h；高度計算與 PlayerToolArea 一致
    top: 0.5rem;
    align-self: start;
    // 寬度與 [id].vue 的 .player-layout 第二欄一致（收合時 48px）
    width: 300px;
    height: calc(100vh - var(--header-h) - 1rem);

    &.is-collapsed {
      width: 48px;
    }
  }
}

// ☰：桌面固定在面板左上角（分頁列左側留出空間）；收合後是窄條中唯一的元素
.side-panel-toggle {
  position: absolute;
  top: 0.125rem;
  left: 0.1875rem;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: none;
  border-radius: var(--r-md);
  background: transparent;
  color: var(--c-text-2);
  font-size: 1rem;
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover {
    background-color: var(--c-bg-deep);
    color: var(--c-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary-mid);
    outline-offset: -2px;
  }
}

.side-tabs-area {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}

// 分頁列：淡灰底，選中的分頁是白底深藍字
.side-tabs {
  display: flex;
  flex-shrink: 0;
  gap: 0.25rem;
  padding: 0.25rem 0.25rem 0.25rem 3rem;
  border-bottom: 1px solid var(--c-border-light);
  background-color: var(--c-bg);
}

.side-tab {
  flex: 1 1 0;
  min-width: 0;
  height: 2.25rem;
  padding: 0 0.5rem;
  border: none;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--c-text-2);
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover {
    background-color: rgba(var(--c-primary-rgb), 0.05);
    color: var(--c-text);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary-mid);
    outline-offset: -2px;
  }

  &.is-active {
    background-color: var(--c-surface);
    color: var(--c-primary);
    font-weight: 700;
    box-shadow: var(--sh-sm);
  }
}

// 分頁內容：桌面填滿面板剩餘高度並自行捲動
.side-content {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;

  // 子元件的根元素填滿內容區（課堂清單、字幕列表在元件內捲動）
  > :deep(*) {
    flex: 1 1 auto;
    min-height: 0;
  }

  // 切換課堂期間：課堂清單不可點擊並呈半透明
  &.is-locked {
    pointer-events: none;
    opacity: 0.6;
    transition: opacity 0.2s ease;
  }
}

// AI 助教：取代分頁列與分頁內容，填滿面板
.side-ai {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;

  > :deep(*) {
    flex: 1 1 auto;
    min-height: 0;
  }
}

@media (min-width: 1024px) {
  // AI 面板顯示時由它自己的標題列佔用頂端，☰ 暫時隱藏；關閉 AI 面板後恢復
  .player-side-panel.is-ai-open:not(.is-collapsed) .side-panel-toggle {
    display: none;
  }
}

// < 1024px：全寬卡片，高度依內容；收合不生效
@media (max-width: 1023px) {
  .side-panel-toggle {
    display: none;
  }

  .side-tabs {
    padding-left: 0.25rem;
  }

  // 對話需要固定高度，對話區才能自行捲動、輸入列保持可見
  .side-ai {
    height: min(70vh, 36rem);
    height: min(70dvh, 36rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  .side-panel-toggle,
  .side-tab,
  .side-content.is-locked {
    transition: none;
  }
}
</style>
