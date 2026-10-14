<template>
  <div class="empty-state">
    <span class="empty-state__icon">
      <i :class="icon" />
    </span>
    <p class="empty-state__title">{{ title }}</p>
    <p v-if="description" class="empty-state__description">{{ description }}</p>
    <div v-if="$slots.default" class="empty-state__action">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 空狀態（凍結契約）
 *
 * 列表沒有資料時顯示的虛線卡片。預設插槽可放一個操作按鈕。
 */
withDefaults(
  defineProps<{
    /** 主要訊息 */
    title: string
    /** 補充說明 */
    description?: string
    /** PrimeIcons class */
    icon?: string
  }>(),
  {
    description: undefined,
    icon: 'pi pi-inbox',
  },
)

defineSlots<{
  /** 操作區（例如一個按鈕） */
  default?: () => unknown
}>()
</script>

<style scoped lang="scss">
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 2.5rem 1rem;
  text-align: center;
  background-color: var(--c-surface);
  border: 1.5px dashed var(--c-border);
  border-radius: var(--r-lg);
}

.empty-state__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 3rem;
  height: 3rem;
  margin-bottom: 0.25rem;
  border-radius: var(--r-pill);
  font-size: 1.25rem;
  color: var(--c-text-muted);
  background-color: var(--c-bg-deep);
}

.empty-state__title {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--c-text-2);
}

.empty-state__description {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--c-text-muted);
}

.empty-state__action {
  margin-top: 0.75rem;
}
</style>
