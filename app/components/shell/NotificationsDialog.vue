<template>
  <Dialog
    :visible="isOpen"
    modal
    header="推播通知"
    class="notifications-dialog-panel"
    :style="{ width: 'min(960px, 92vw)' }"
    :breakpoints="{ '768px': '100vw' }"
    :draggable="false"
    dismissable-mask
    block-scroll
    @update:visible="handleVisibleChange"
  >
    <!-- 看課頁的播放器在 window 監聽快捷鍵，這裡攔下按鍵；Escape 放行給 Dialog 關閉 -->
    <div
      ref="contentRoot"
      data-testid="notifications-dialog"
      class="notifications-dialog"
      @keydown="
        (e) => {
          if (e.key !== 'Escape') e.stopPropagation()
        }
      "
    >
      <!-- 工具列：本頁未讀數與全部已讀 -->
      <div class="notif-toolbar">
        <span class="notif-count" aria-live="polite">
          <template v-if="isLoaded && notifications.length > 0">
            本頁未讀
            <strong :class="{ 'has-unread': unreadCount > 0 }">{{ unreadCount }}</strong>
            則
          </template>
        </span>
        <button
          type="button"
          data-testid="notif-mark-all"
          class="mark-all-btn"
          :disabled="!isLoaded || unreadCount === 0"
          @click="markAllAsRead"
        >
          全部標為已讀
        </button>
      </div>

      <!-- 載入中 -->
      <div v-if="!isLoaded || isSyncing" class="loading-state" role="status">
        <ProgressSpinner stroke-width="4" aria-label="載入中" />
        <p>載入中...</p>
      </div>

      <!-- 通知列表 -->
      <div v-else-if="notifications.length > 0" class="notif-list">
        <Accordion v-model:value="expandedPanels" multiple class="notification-accordion">
          <AccordionPanel
            v-for="notification in notifications"
            :key="notification.id"
            :value="String(notification.id)"
            :data-notification-id="String(notification.id)"
            :class="{ 'is-unread': !isRead(notification.id) }"
          >
            <AccordionHeader>
              <div class="notification-row">
                <Tag
                  v-if="!isRead(notification.id)"
                  value="未讀"
                  class="read-tag tag-unread"
                />
                <Tag v-else value="已讀" severity="secondary" class="read-tag" />
                <span class="notification-title">{{ notification.title }}</span>
              </div>
            </AccordionHeader>
            <AccordionContent>
              <div class="notification-detail">
                <p class="notification-time">
                  <i class="pi pi-clock" aria-hidden="true" />
                  <span>{{ notification.created_at }}</span>
                </p>
                <div class="notification-body">{{ notification.body }}</div>
              </div>
            </AccordionContent>
          </AccordionPanel>
        </Accordion>

        <Paginator
          v-if="totalRecords > 0"
          v-model:first="firstRecordOffset"
          :rows="rowsPerPage"
          :total-records="totalRecords"
          :rows-per-page-options="[10, 20, 50]"
          class="notification-paginator"
          @page="onPageChange"
        />
      </div>

      <!-- 空狀態 -->
      <EmptyState v-else title="暫無推播通知" icon="pi pi-bell-slash" />
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import EmptyState from '~/components/ui/EmptyState.vue'
import { useNotificationCache } from '~/composables/useNotificationCache'
import { useUiStore } from '~/stores/ui'

/**
 * 推播通知彈窗：由頂部列的通知按鈕（或舊網址轉址）開啟
 *
 * 資料只在彈窗由關閉變為開啟時載入；彈窗關閉期間不發出任何請求。
 * 彈窗不監聽路由：網址參數被移除時必須維持開啟。
 */
const uiStore = useUiStore()
const {
  notifications,
  isSyncing,
  totalRecords,
  isRead,
  markAsRead,
  fetchNotifications,
  loadReadStatus,
} = useNotificationCache()

const isOpen = computed(() => uiStore.activeDialog === 'notifications')

const handleVisibleChange = (visible: boolean) => {
  if (!visible) uiStore.closeDialog()
}

const contentRoot = ref<HTMLElement | null>(null)

// === 載入狀態 ===
const isLoaded = ref(false)

// === 分頁狀態 ===
const rowsPerPage = ref(20)
const firstRecordOffset = ref(0)

// === Accordion 展開狀態 ===
const expandedPanels = ref<string[]>([])

/** 開啟序號：彈窗每次開啟或關閉都會遞增，用來丟棄已經過時的載入流程 */
let openSeq = 0

/** 目前已載入的這一頁裡，尚未讀取的通知數 */
const unreadCount = computed(
  () => notifications.value.filter((notification) => !isRead(notification.id)).length,
)

/**
 * 監聽 Accordion 展開狀態變化，將展開中的通知標記為已讀
 * - deep: true 確保陣列就地修改也能觸發
 * - markAsRead 內部已有防重複標記的判斷，直接遍歷即可
 */
watch(
  expandedPanels,
  (newValues) => {
    newValues.forEach((panelValue) => {
      const id = Number(panelValue)
      if (!isNaN(id)) {
        markAsRead(id)
      }
    })
  },
  { deep: true },
)

/** 把目前已載入的每一筆通知標為已讀 */
const markAllAsRead = () => {
  notifications.value.forEach((notification) => {
    markAsRead(notification.id)
  })
}

/**
 * 分頁切換事件
 */
const onPageChange = (event: { first: number; rows: number; page: number }) => {
  firstRecordOffset.value = event.first
  rowsPerPage.value = event.rows
  const page = event.page + 1 // Paginator 的 page 是從 0 開始的，API 需要從 1 開始
  expandedPanels.value = [] // 切換頁碼時收合所有面板
  fetchNotifications(page, rowsPerPage.value)
}

/**
 * 展開指定的通知（來自舊網址 /notifications/:id）
 * 編號不是純數字、或目前這一頁沒有這筆通知時，不展開也不報錯。
 */
const expandTarget = async () => {
  const targetId = uiStore.dialogTargetId
  if (!targetId || !/^\d+$/.test(targetId)) return
  if (!notifications.value.some((notification) => String(notification.id) === targetId)) return

  if (!expandedPanels.value.includes(targetId)) {
    expandedPanels.value = [...expandedPanels.value, targetId]
  }

  // 列表較長時把指定的通知捲到看得到的位置
  await nextTick()
  const panel = contentRoot.value?.querySelector<HTMLElement>(
    `[data-notification-id="${targetId}"]`,
  )
  if (panel && typeof panel.scrollIntoView === 'function') {
    panel.scrollIntoView({ block: 'nearest' })
  }
}

// === 開啟時載入 ===

/**
 * 彈窗由關閉變為開啟：載入已讀狀態與第一頁通知，完成後展開指定項目
 */
const loadOnOpen = async () => {
  const seq = ++openSeq
  isLoaded.value = false
  firstRecordOffset.value = 0
  expandedPanels.value = []

  loadReadStatus()
  await fetchNotifications(1, rowsPerPage.value)
  // 載入途中彈窗已被關閉（或又重新開啟）：交給較新的那一次處理
  if (seq !== openSeq) return
  isLoaded.value = true
  await expandTarget()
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
      openSeq++
    }
  },
  { immediate: true },
)

// 彈窗已經開著時又指定了另一筆通知（例如再次進入舊的單筆網址）
watch(
  () => uiStore.dialogTargetId,
  () => {
    if (isOpen.value && isLoaded.value) expandTarget()
  },
)
</script>

<style scoped lang="scss">
.notifications-dialog {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
  color: var(--c-text);
}

.notif-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--c-border);
}

.notif-count {
  font-size: 0.875rem;
  color: var(--c-text-2);

  strong {
    font-weight: 700;
    color: var(--c-text);

    &.has-unread {
      color: var(--c-highlight-dark);
    }
  }
}

.mark-all-btn {
  margin-left: auto;
  padding: 0.375rem 0.75rem;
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

.notif-list {
  min-width: 0;
}

.notification-accordion {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;

  :deep(.p-accordionpanel) {
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    overflow: hidden;
    background: var(--c-surface);
  }

  /* 未讀：左側色條作為標記 */
  :deep(.p-accordionpanel.is-unread) {
    border-color: rgba(var(--c-highlight-rgb), 0.35);
    box-shadow: inset 3px 0 0 var(--c-highlight);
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
    border-top: 1px solid var(--c-border-light);
    padding: 0.875rem 1rem 1rem;
  }
}

.notification-row {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  flex: 1;
  min-width: 0;
  text-align: left;
}

.read-tag {
  flex-shrink: 0;
  white-space: nowrap;
}

/* 未讀：淡橘底配深橘字（--c-highlight 本身不作為文字色） */
.tag-unread {
  background: var(--c-highlight-light);
  color: var(--c-highlight-dark);
  border: 1px solid rgba(var(--c-highlight-rgb), 0.35);
}

.notification-title {
  flex: 1;
  min-width: 0;
  color: var(--c-text);
  font-weight: 500;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.notification-detail {
  min-width: 0;
}

.notification-time {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0 0 0.5rem;
  font-size: 0.8125rem;
  color: var(--c-text-2);
}

.notification-body {
  color: var(--c-text);
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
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

.notification-paginator {
  margin-top: 0.75rem;
  padding: 0;

  :deep(.p-paginator) {
    background-color: transparent;
    flex-wrap: wrap;
  }
}

@media (max-width: 768px) {
  .notification-accordion :deep(.p-accordionheader) {
    padding: 0.75rem;
  }

  .notification-accordion :deep(.p-accordioncontent-content) {
    padding: 0.75rem;
  }
}
</style>

<!-- Dialog 會被傳送到 body，scoped 樣式套不到外框，所以另外寫一段 -->
<style lang="scss">
.notifications-dialog-panel.p-dialog {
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
