<template>
  <Dialog :visible="isOpen" modal header="學員公告" class="announcements-dialog-panel"
    :style="{ width: 'min(960px, 92vw)' }" :breakpoints="{ '768px': '100vw' }" :draggable="false"
    @update:visible="handleVisibleChange">
    <!-- 看課頁的播放器在 window 監聽快捷鍵，這裡攔下按鍵；Escape 放行給 Dialog 關閉 -->
    <div data-testid="announcements-dialog" class="announcements-dialog" @keydown="
      (e: KeyboardEvent) => {
        if (e.key !== 'Escape') e.stopPropagation()
      }
    ">
      <!-- 工具列：類別篩選 + 全部標為已讀（按鈕不屬於分類群組，避免螢幕閱讀器誤判為分類） -->
      <div class="ann-toolbar">
        <div class="category-tabs" role="group" aria-label="公告分類">
          <button v-for="cat in categoryTabs" :key="cat.id ?? 'null'" type="button" data-testid="ann-category"
            class="category-btn" :class="{ active: activeCategoryId === cat.id }"
            :aria-pressed="activeCategoryId === cat.id ? 'true' : 'false'" @click="handleCategoryChange(cat.id)">
            {{ cat.name }}
          </button>
        </div>

        <button type="button" data-testid="ann-mark-all" class="mark-all-btn" :disabled="unreadIds.length === 0"
          @click="markAllAsRead">
          全部標為已讀
        </button>
      </div>

      <!-- 置頂公告 -->
      <section v-if="pinnedAnnouncements.length > 0" data-testid="ann-pinned" class="ann-section">
        <h3 class="section-title">
          <i class="pi pi-thumbtack" aria-hidden="true" />
          <span>置頂公告</span>
        </h3>
        <Accordion v-model:value="expandedPinnedPanels" multiple class="announcement-accordion">
          <AccordionPanel v-for="ann in pinnedAnnouncements" :key="ann.id" :value="String(ann.id)">
            <AccordionHeader>
              <div class="announcement-row">
                <span class="category-badge" :class="getSeverity(ann)">{{
                  ann.category_name
                }}</span>
                <span class="announcement-title">{{ ann.title }}</span>
                <Tag v-if="!isAnnouncementRead(ann.id)" value="未讀" class="read-tag tag-unread" />
                <Tag v-else value="已讀" severity="secondary" class="read-tag" />
              </div>
            </AccordionHeader>
            <AccordionContent>
              <p v-if="ann.published_at" class="announcement-time">{{ ann.published_at }}</p>
              <!-- eslint-disable-next-line vue/no-v-html -- 內容來自後端管理介面，沿用現行行為 -->
              <div class="announcement-detail" v-html="ann.content" />
            </AccordionContent>
          </AccordionPanel>
        </Accordion>
      </section>

      <!-- 載入中 -->
      <div v-if="loadingGeneral" class="loading-state" role="status">
        <ProgressSpinner stroke-width="4" aria-label="載入中" />
        <p>載入中...</p>
      </div>

      <!-- 一般公告 -->
      <section v-else-if="generalAnnouncements.length > 0" data-testid="ann-general" class="ann-section">
        <h3 class="section-title">公告</h3>
        <Accordion v-model:value="expandedGeneralPanels" multiple class="announcement-accordion">
          <AccordionPanel v-for="ann in generalAnnouncements" :key="ann.id" :value="String(ann.id)">
            <AccordionHeader>
              <div class="announcement-row">
                <span class="category-badge" :class="getSeverity(ann)">{{
                  ann.category_name
                }}</span>
                <span class="announcement-title">{{ ann.title }}</span>
                <Tag v-if="!isAnnouncementRead(ann.id)" value="未讀" class="read-tag tag-unread" />
                <Tag v-else value="已讀" severity="secondary" class="read-tag" />
              </div>
            </AccordionHeader>
            <AccordionContent>
              <p v-if="ann.published_at" class="announcement-time">{{ ann.published_at }}</p>
              <!-- eslint-disable-next-line vue/no-v-html -- 內容來自後端管理介面，沿用現行行為 -->
              <div class="announcement-detail" v-html="ann.content" />
            </AccordionContent>
          </AccordionPanel>
        </Accordion>

        <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
          :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="general-paginator"
          @page="onPageChange" />
      </section>

      <!-- 空狀態（置頂與一般都沒有公告） -->
      <EmptyState v-else-if="pinnedAnnouncements.length === 0" title="暫無資料" icon="pi pi-megaphone" />

      <!-- 只有置頂公告、這個分類或頁面沒有一般公告 -->
      <div v-else class="general-empty-note" role="status">
        <span>目前沒有其他公告。</span>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import EmptyState from '~/components/ui/EmptyState.vue'
import { useAnnouncementCache } from '~/composables/useAnnouncementCache'
import { useBackendApi } from '~/composables/useBackendApi'
import { useUiStore } from '~/stores/ui'
import type {
  AnnouncementItem,
  AnnouncementCategory,
  AnnouncementListResponse,
  AnnouncementCategoryResponse,
} from '~/types'

/**
 * 學員公告彈窗：由頂部列的公告按鈕（或舊網址轉址）開啟
 *
 * 資料只在彈窗由關閉變為開啟時載入；彈窗關閉期間不發出任何請求。
 * 彈窗不監聽路由：網址參數被移除時必須維持開啟。
 */
const uiStore = useUiStore()
const api = useBackendApi()
const {
  isRead: isAnnouncementRead,
  markAsRead: markAnnouncementRead,
  markMultipleAsRead: markMultipleAnnouncementsRead,
  loadReadStatus: loadAnnouncementReadStatus,
  syncCloudReads: syncAnnouncementCloudReads,
} = useAnnouncementCache()

const isOpen = computed(() => uiStore.activeDialog === 'announcements')

const handleVisibleChange = (visible: boolean) => {
  if (!visible) uiStore.closeDialog()
}

// === 分類狀態 ===
const categories = ref<AnnouncementCategory[]>([])
/** activeCategoryId 為 null 時代表「全部公告」 */
const activeCategoryId = ref<number | null>(null)

/** 組合出分類按鈕清單：前面插入「全部公告」選項 */
const categoryTabs = computed(() => {
  return [{ id: null as number | null, name: '全部公告', sort: 0 }, ...categories.value]
})

// === 置頂公告狀態 ===
const pinnedAnnouncements = ref<AnnouncementItem[]>([])

// === 一般公告狀態 ===
const generalAnnouncements = ref<AnnouncementItem[]>([])
const loadingGeneral = ref(false)

// === 分頁狀態 ===
const currentPage = ref(1)
const rowsPerPage = ref(20)
const totalRecords = ref(0)
const firstRecordOffset = ref(0) // 用於綁定 Paginator 的 v-model:first

// === Accordion 展開狀態 ===
const expandedPinnedPanels = ref<string[]>([])
const expandedGeneralPanels = ref<string[]>([])

/**
 * 請求序號：彈窗每次開啟或關閉、一般公告每次重新查詢都會遞增，
 * 較舊的回應回來時序號已不相符，直接丟棄，避免蓋掉較新的結果。
 */
let openSeq = 0
let generalSeq = 0

/** 展開即標記已讀（markAsRead 內部已防止重複標記） */
const markExpandedAsRead = (panelValues: string[]) => {
  panelValues.forEach((panelValue) => {
    const id = Number(panelValue)
    if (!isNaN(id)) {
      markAnnouncementRead(id)
    }
  })
}

watch(expandedPinnedPanels, markExpandedAsRead, { deep: true })
watch(expandedGeneralPanels, markExpandedAsRead, { deep: true })

/** 目前已載入（置頂 + 當頁一般）中尚未讀取的公告 ID */
const unreadIds = computed(() =>
  [...pinnedAnnouncements.value, ...generalAnnouncements.value]
    .filter((ann) => !isAnnouncementRead(ann.id))
    .map((ann) => ann.id),
)

/** 全部標為已讀（限流批次送出，各筆獨立回滾） */
const markAllAsRead = () => {
  markMultipleAnnouncementsRead(unreadIds.value)
}

// === 資料獲取函式 ===

/**
 * 取得公告分類列表
 */
const fetchCategories = async (seq: number) => {
  try {
    const response = await api.get<AnnouncementCategoryResponse>('/announcements/categories')
    if (seq !== openSeq) return
    if (response.data.success) {
      categories.value = response.data.data.sort(
        (a: AnnouncementCategory, b: AnnouncementCategory) => a.sort - b.sort,
      )
    }
  } catch (error: unknown) {
    console.error('取得公告分類失敗:', error)
  }
}

/**
 * 取得置頂公告（不分類，一次取得全部）
 */
const fetchPinnedAnnouncements = async (seq: number) => {
  try {
    const payload: Record<string, unknown> = {
      isTop: 1,
      per_page: 100,
    }
    const response = await api.post<AnnouncementListResponse>('/announcements/list', payload)
    if (seq !== openSeq) return
    if (response.data.success) {
      pinnedAnnouncements.value = response.data.data.list
    }
  } catch (error: unknown) {
    console.error('取得置頂公告失敗:', error)
    if (seq !== openSeq) return
    pinnedAnnouncements.value = []
  }
}

/**
 * 取得一般公告（依分類與分頁）
 */
const fetchGeneralAnnouncements = async (page: number = 1) => {
  const seq = ++generalSeq
  loadingGeneral.value = true
  try {
    const payload: Record<string, unknown> = {
      isTop: 0,
      page,
      per_page: rowsPerPage.value,
    }

    // 若有選擇特定分類，則帶入 category 參數
    if (activeCategoryId.value !== null) {
      payload.category = activeCategoryId.value
    }

    const response = await api.post<AnnouncementListResponse>('/announcements/list', payload)
    if (seq !== generalSeq) return
    if (response.data.success) {
      generalAnnouncements.value = response.data.data.list
      const pagination = response.data.data.pagination
      totalRecords.value = pagination.total
      currentPage.value = pagination.current_page
      rowsPerPage.value = pagination.per_page
      firstRecordOffset.value = (pagination.current_page - 1) * pagination.per_page
    } else {
      generalAnnouncements.value = []
      totalRecords.value = 0
      firstRecordOffset.value = 0
    }
  } catch (error: unknown) {
    console.error('取得一般公告失敗:', error)
    if (seq !== generalSeq) return
    generalAnnouncements.value = []
    totalRecords.value = 0
    firstRecordOffset.value = 0
  } finally {
    if (seq === generalSeq) {
      loadingGeneral.value = false
    }
  }
}

// === 事件處理 ===

/**
 * 切換分類
 */
const handleCategoryChange = (categoryId: number | null) => {
  activeCategoryId.value = categoryId
  currentPage.value = 1
  firstRecordOffset.value = 0
  expandedGeneralPanels.value = []
  fetchGeneralAnnouncements(1)
}

/**
 * 分頁切換事件
 */
const onPageChange = (event: { first: number; rows: number; page: number }) => {
  firstRecordOffset.value = event.first
  rowsPerPage.value = event.rows
  currentPage.value = event.page + 1 // Paginator 的 page 是從 0 開始的，API 需要從 1 開始
  fetchGeneralAnnouncements(currentPage.value)
}

// === 顏色映射 ===

/**
 * 根據公告的分類 ID 與置頂狀態取得對應的標籤樣式（CSS class，不是 PrimeVue 的 severity）
 * - 系統維護 (ID: 4)：一律 danger
 * - 置頂公告：依分類 ID 映射（1: info, 2: warn, 3: success）
 * - 一般公告：預設 info
 */
const getSeverity = (ann: AnnouncementItem): string => {
  // 系統維護一律 danger
  if (ann.category === 4) return 'danger'

  // 置頂公告依分類 ID 映射
  if (ann.is_top === 1) {
    const severityMap: Record<number, string> = {
      1: 'info',
      2: 'warn',
      3: 'success',
    }
    return severityMap[ann.category] || 'info'
  }

  // 一般公告預設 info
  return 'info'
}

// === 開啟時載入 ===

/**
 * 彈窗由關閉變為開啟：分類回到「全部公告」、頁碼回到 1，
 * 再載入分類、置頂公告與第一頁一般公告。
 */
const loadOnOpen = async () => {
  const seq = ++openSeq
  activeCategoryId.value = null
  currentPage.value = 1
  firstRecordOffset.value = 0
  totalRecords.value = 0
  expandedPinnedPanels.value = []
  expandedGeneralPanels.value = []
  pinnedAnnouncements.value = []
  generalAnnouncements.value = []
  // 分類還在載入時就先顯示載入中，避免空狀態閃一下
  loadingGeneral.value = true

  loadAnnouncementReadStatus?.()
  // 背景同步雲端已讀，不阻塞列表載入；失敗時保留本機狀態
  syncAnnouncementCloudReads?.()
  await fetchCategories(seq)
  // 載入途中彈窗已被關閉：不再發出後續請求
  if (seq !== openSeq) return
  await Promise.all([fetchPinnedAnnouncements(seq), fetchGeneralAnnouncements(1)])
}

/**
 * immediate：版面掛載這個元件之前，彈窗可能已經由網址參數開啟，
 * 這時 isOpen 一開始就是 true，也要載入。
 */
watch(
  isOpen,
  (open, wasOpen) => {
    if (open && !wasOpen) {
      loadOnOpen()
    } else if (!open && wasOpen) {
      // 關閉：讓還沒回來的回應失效
      openSeq++
      generalSeq++
      loadingGeneral.value = false
    }
  },
  { immediate: true },
)
</script>

<style scoped lang="scss">
.announcements-dialog {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-width: 0;
  color: var(--c-text);
}

.ann-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--c-border);
}

.category-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-width: 0;
}

.mark-all-btn {
  margin-left: auto;
  padding: 0.4rem 0.875rem;
  border: 1px solid var(--c-border-strong);
  border-radius: var(--r-sm);
  background-color: var(--c-surface);
  color: var(--c-text);
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover:not(:disabled) {
    background-color: var(--c-bg-deep);
    border-color: var(--c-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary);
    outline-offset: 2px;
  }

  &:disabled {
    color: var(--c-text-2);
    border-color: var(--c-border);
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.category-btn {
  padding: 0.4rem 0.875rem;
  border-radius: var(--r-pill);
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.4;
  border: 1px solid var(--c-border-strong);
  background-color: var(--c-surface);
  color: var(--c-text-2);
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover {
    background-color: var(--c-bg-deep);
    color: var(--c-text);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary);
    outline-offset: 2px;
  }

  &.active {
    background-color: var(--c-primary);
    border-color: var(--c-primary);
    color: var(--c-text-inverse);
  }
}

.ann-section {
  min-width: 0;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.5rem;
  font-size: 0.9375rem;
  font-weight: 700;
  color: var(--c-text);

  i {
    color: var(--c-accent);
  }
}

.announcement-accordion {
  border: 1px solid var(--c-border);
  border-radius: var(--r-md);
  overflow: hidden;

  :deep(.p-accordionpanel) {
    border-bottom: 1px solid var(--c-border);
    border-top: none;
    border-left: none;
    border-right: none;

    &:last-child {
      border-bottom: none;
    }
  }

  :deep(.p-accordionheader) {
    background: transparent;
    padding: 0.875rem 1rem;
    border: none;
    gap: 0.75rem;

    &:hover {
      background: rgba(var(--c-primary-rgb), 0.03);
    }
  }

  :deep(.p-accordioncontent-content) {
    background: var(--c-accent-xl);
    border: none;
    padding: 0.875rem 1rem 1rem;
  }
}

.announcement-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  flex: 1;
  min-width: 0;
  text-align: left;
}

.category-badge {
  display: inline-block;
  flex-shrink: 0;
  padding: 0.2rem 0.5rem;
  border-radius: var(--r-sm);
  font-size: 0.75rem;
  font-weight: 600;
  border: 1px solid currentColor;
  white-space: nowrap;

  &.info {
    background-color: var(--c-info-light);
    color: var(--c-info);
  }

  &.warn {
    background-color: var(--c-warning-light);
    color: var(--c-warning-dark);
  }

  &.success {
    background-color: var(--c-success-light);
    color: var(--c-success);
  }

  &.danger {
    background-color: var(--c-danger-light);
    color: var(--c-danger);
  }
}

.announcement-title {
  flex: 1 1 12rem;
  min-width: 0;
  color: var(--c-text);
  font-weight: 500;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.read-tag {
  flex-shrink: 0;
  margin-left: auto;
  white-space: nowrap;
}

/* 未讀：淡橘底配深橘字（--c-highlight 本身不作為文字色） */
.tag-unread {
  background: var(--c-highlight-light);
  color: var(--c-highlight-dark);
  border: 1px solid rgba(var(--c-highlight-rgb), 0.35);
}

.announcement-time {
  margin: 0 0 0.5rem;
  font-size: 0.8125rem;
  color: var(--c-text-2);
}

.announcement-detail {
  color: var(--c-text-2);
  line-height: 1.7;
  overflow-wrap: anywhere;

  /* 後台編輯的內容可能帶有過寬的圖片或表格 */
  :deep(img),
  :deep(video),
  :deep(iframe) {
    max-width: 100%;
    height: auto;
  }

  :deep(table) {
    display: block;
    max-width: 100%;
    overflow-x: auto;
  }

  :deep(a) {
    color: var(--c-info);
    text-decoration: underline;
  }

  /* 宣傳內容樣式 */
  :deep(.promo-content) {
    .promo-header {
      font-size: 2.25rem;
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 1rem;

      .icon {
        color: var(--c-danger);
      }
    }

    .promo-subtitle {
      font-size: 1.5rem;
      font-weight: 600;
      color: var(--c-text);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 0.5rem;

      .arrow-bg {
        background: var(--c-info);
        color: var(--c-text-inverse);
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--r-xs);
        font-size: 1rem;
      }
    }
  }
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem 1rem;
  gap: 1rem;
  color: var(--c-text-2);

  p {
    margin: 0;
  }
}

.general-empty-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 1.25rem 1rem;
  font-size: 0.875rem;
  color: var(--c-text-2);
  text-align: center;
}

.general-paginator {
  margin-top: 0.75rem;
  padding: 0;

  :deep(.p-paginator) {
    background-color: transparent;
    flex-wrap: wrap;
  }
}

@media (max-width: 768px) {
  .announcement-accordion :deep(.p-accordionheader) {
    padding: 0.75rem;
  }

  .announcement-accordion :deep(.p-accordioncontent-content) {
    padding: 0.75rem;
  }
}
</style>

<!-- Dialog 會被傳送到 body，scoped 樣式套不到外框，所以另外寫一段 -->
<style lang="scss">
.announcements-dialog-panel.p-dialog {
  .p-dialog-header {
    border-bottom: 1px solid var(--c-border-light);
  }

  .p-dialog-title {
    font-weight: 700;
    color: var(--c-text);
  }

  .p-dialog-content {
    max-height: 80vh;
    overflow-y: auto;
    padding-top: 1.25rem;
  }

  /* 手機：滿版 */
  @media (max-width: 768px) {
    height: 100%;
    max-height: 100%;
    margin: 0;
    border-radius: 0;

    .p-dialog-content {
      flex: 1 1 auto;
      max-height: none;
      padding: 1rem;
    }
  }
}
</style>
