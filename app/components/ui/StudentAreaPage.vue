<template>
  <div data-testid="student-area-page" class="student-area-page">
    <PageHero :title="title" :subtitle="subtitle">
      <template v-if="$slots.actions" #actions>
        <slot name="actions" />
      </template>
    </PageHero>

    <!-- 同步遮罩：只蓋住本頁範圍 -->
    <div v-if="!isReady || isSyncing" data-testid="student-area-sync-mask" class="sync-mask">
      <ProgressSpinner style="width: 50px; height: 50px" stroke-width="4" />
      <p class="sync-text">獲取資料中請稍後...</p>
    </div>

    <div v-if="isReady" data-testid="student-area-content" class="student-area-content">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import PageHero from '~/components/ui/PageHero.vue'
import { useStudentAreaSync } from '~/composables/useStudentAreaSync'

/**
 * 學員專區各功能頁的共用外框
 * 標題區塊、快取同步遮罩，以及放置分頁元件的白底容器。
 */
defineProps<{
  /** 頁面標題 */
  title: string
  /** 標題下方的說明文字 */
  subtitle?: string
}>()

defineSlots<{
  default?: () => unknown
  /** 轉給 PageHero 的右側操作區 */
  actions?: () => unknown
}>()

const { isReady, isSyncing } = useStudentAreaSync()
</script>

<style scoped lang="scss">
.student-area-page {
  position: relative;
  max-width: 1400px;
  margin: 0 auto;
  width: 100%;
  overflow-x: hidden;
  min-height: 400px;
}

// 區域同步遮罩（層級低於側邊欄 90，不使用 fixed）
.sync-mask {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  background-color: var(--c-surface);
  opacity: 0.9;
  border-radius: var(--r-lg);

  .sync-text {
    color: var(--c-text-2);
    font-size: 0.95rem;
    font-weight: 500;
    margin: 0;
  }
}

.student-area-content {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-card);
  padding: 1.5rem;
  max-width: 100%;

  @media (max-width: 768px) {
    padding: 1rem;
  }

  // 分頁元件自帶的標題與 PageHero 重複，只隱藏標題與說明，
  // 保留 .tab-header 本身（內含「尚未開放。」等提示）
  :deep(.tab-title),
  :deep(.tab-description) {
    display: none;
  }

  // 標題與說明隱藏後只剩空殼的 .tab-header：去掉下邊距，避免容器頂端多一條空白
  // （內部還有其他內容時不受影響，例如「尚未開放。」）
  :deep(.tab-header:not(:has(> :not(.tab-title):not(.tab-description)))) {
    margin: 0;
  }
}
</style>
