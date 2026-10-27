<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :style="{ width: '40rem', maxWidth: '95vw' }"
    class="opinion-detail-dialog" data-testid="opinion-detail-dialog">
    <template #header>
      <div class="opinion-header-title">
        <i class="pi pi-envelope" aria-hidden="true" />
        <span>意見反映</span>
      </div>
    </template>

    <div v-if="detail" class="opinion-detail-body">
      <div class="opinion-field">
        <label class="opinion-field-label">反映內容</label>
        <Textarea :model-value="detail.content" :rows="detail.reply ? 4 : 6" class="opinion-content" auto-resize readonly
          aria-label="反映內容" />
      </div>

      <div v-if="detail.reply" class="opinion-field">
        <label class="opinion-field-label">回覆內容</label>
        <Textarea :model-value="detail.reply" rows="4" class="opinion-content opinion-reply" auto-resize readonly
          aria-label="回覆內容" />
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import type { OpinionRecord } from '~/types'

/**
 * 意見反映詳情（唯讀）
 * 標題沿用問題回饋詳情的樣式，內容區顯示反映內容與回覆內容。
 */
defineProps<{
  /** 要顯示的意見；null 時不顯示內容 */
  detail: OpinionRecord | null
}>()

const visible = defineModel<boolean>('visible', { default: false })
</script>

<style scoped lang="scss">
:deep(.opinion-detail-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem 0;
  }

  .p-dialog-content {
    padding: 1rem 1.5rem 1.5rem;
  }
}

.opinion-header-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--c-text);

  i {
    color: var(--c-text-muted);
    font-size: 1.25rem;
  }
}

.opinion-detail-body {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.opinion-field {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.opinion-field-label {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--c-text);
}

.opinion-content {
  width: 100%;
  border-color: var(--c-border);
  border-radius: 0.5rem;
  font-size: 0.9rem;
  line-height: 1.7;
  white-space: pre-wrap;
  color: var(--c-text);
}

.opinion-reply {
  background-color: var(--c-bg);
}
</style>
