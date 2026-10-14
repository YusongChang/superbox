<template>
  <section class="page-hero">
    <div class="page-hero__main">
      <div class="page-hero__title-row">
        <span class="page-hero__bar" />
        <h1 class="page-hero__title">{{ title }}</h1>
        <span v-if="chip" class="page-hero__chip">{{ chip }}</span>
      </div>
      <p v-if="subtitle" class="page-hero__subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="page-hero__actions">
      <slot name="actions" />
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * 頁首卡（凍結契約）
 *
 * 各功能頁最上方的標題區塊：標題、選填的標籤與副標，右側可放操作按鈕。
 */
defineProps<{
  /** 頁面標題 */
  title: string
  /** 標題旁的小標籤 */
  chip?: string
  /** 標題下方的說明文字 */
  subtitle?: string
}>()

defineSlots<{
  /** 右側操作區 */
  actions?: () => unknown
}>()
</script>

<style scoped lang="scss">
.page-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
  background-color: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-card);
}

.page-hero__title-row {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  flex-wrap: wrap;
}

.page-hero__bar {
  width: 4px;
  height: 1.125rem;
  border-radius: var(--r-pill);
  background-color: var(--c-accent);
  flex-shrink: 0;
}

.page-hero__title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.4;
  color: var(--c-text);
}

.page-hero__chip {
  padding: 2px 10px;
  border-radius: var(--r-pill);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.5;
  color: var(--c-accent);
  background-color: var(--c-accent-light);
}

.page-hero__subtitle {
  margin: 0.375rem 0 0;
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--c-text-2);
}

.page-hero__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

@media (max-width: 640px) {
  .page-hero {
    padding: 0.875rem 1rem;
  }

  .page-hero__title {
    font-size: 1rem;
  }
}
</style>
