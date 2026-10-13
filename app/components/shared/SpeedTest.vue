<template>
  <button
    type="button"
    class="speed-test-content"
    :style="{ cursor: isTesting ? 'default' : 'pointer' }"
    aria-label="網路測速"
    title="網路測速"
    @click="!isTesting && runTest()"
  >
    <span class="speed-face" :class="speedLevelClass">
      <span class="speed-icon" :style="{ color: speedTagColor }">
        <i
          :class="[
            { 'pi pi-wifi': !isTesting, 'pi pi-refresh': isTesting || !speedMbps?.toFixed(2) },
            { 'animate-spin': isTesting },
          ]"
          aria-hidden="true"
        />
      </span>
      <span class="speed-info">
        <span class="speed-number" :style="{ color: speedTagColor }">
          {{ isTesting ? '...' : (speedMbps?.toFixed(2) ?? '--') }}
        </span>
        <span class="speed-unit">Mbps</span>
      </span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { useSpeedTest } from '~/composables/useSpeedTest'

const { speedMbps, isTesting, runTest, initAutoTest, errorMessage } = useSpeedTest()
const toast = useToast()

onMounted(() => {
  initAutoTest()
})

watch(errorMessage, (newValue: string | null) => {
  if (newValue) {
    toast.add({
      severity: 'warn',
      summary: '網路測速失敗',
      detail: newValue,
      life: 3000
    })
  }
})

/** 依網速門檻決定數字與圖示的顏色 */
const speedTagColor = computed(() => {
  if (speedMbps.value === null) return 'var(--c-text-muted)'
  if (speedMbps.value >= 40) return 'var(--c-success-mid)'
  if (speedMbps.value >= 20) return 'var(--c-warning)'
  return 'var(--c-danger)'
})

/** 依網速門檻決定底色與邊框 */
const speedLevelClass = computed(() => {
  if (speedMbps.value === null) return 'is-none'
  if (speedMbps.value >= 40) return 'is-good'
  if (speedMbps.value >= 20) return 'is-fair'
  return 'is-poor'
})
</script>

<style scoped lang="scss">
/* 外層是 40px 高的點擊區；看得到的外框在內層，高 32px，配合 48px 高的頂部列 */
.speed-test-content {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  min-width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: none;
  background: transparent;
  font-family: var(--font-sans);

  &:focus-visible {
    outline: none;
  }

  &:hover:not([style*='cursor: default']) .speed-face {
    border-color: var(--c-border-strong);
  }

  &:focus-visible .speed-face {
    outline: 2px solid var(--c-primary-mid);
    outline-offset: 2px;
  }
}

.speed-face {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  height: 2rem;
  padding: 0 0.625rem;
  border: 1px solid var(--c-border);
  border-radius: var(--r-sm);
  background-color: var(--c-bg);
  line-height: 1;
  white-space: nowrap;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;

  &.is-good {
    background-color: var(--c-success-xl);
    border-color: var(--c-success-light);
  }

  &.is-fair {
    background-color: var(--c-warning-xl);
    border-color: var(--c-warning-light);
  }

  &.is-poor {
    background-color: var(--c-danger-xl);
    border-color: var(--c-danger-light);
  }
}

.speed-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.875rem;
}

.speed-info {
  display: flex;
  align-items: baseline;
  gap: 0.25rem;
}

.speed-number {
  font-size: 0.8125rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.speed-unit {
  font-size: 0.6875rem;
  font-weight: 500;
  color: var(--c-text-2);
}

/* 手機：省略單位，把寬度留給科目選單 */
@media (max-width: 768px) {
  .speed-face {
    padding: 0 0.375rem;
  }

  .speed-unit {
    display: none;
  }
}
</style>
