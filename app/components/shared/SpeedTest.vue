<template>
  <div
class="speed-test-content" :class="speedIconBgClass" :style="{ cursor: isTesting ? 'default' : 'pointer' }"
    @click="!isTesting && runTest()">
    <div class="speed-icon">
      <i
        :class="[{ 'pi pi-wifi': !isTesting, 'pi pi-refresh': isTesting || !speedMbps?.toFixed(2) }, speedIconColorClass, { 'animate-spin': isTesting }]"/>
    </div>
    <div class="speed-info">
      <span class="speed-number" :style="{ color: speedTagColor }">
        {{ isTesting ? '...' : (speedMbps?.toFixed(2) ?? '--') }}
      </span>
      <span class="speed-unit">Mbps</span>
    </div>
  </div>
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

const speedTagColor = computed(() => {
  if (speedMbps.value === null) return '#8B8B8B';
  if (speedMbps.value >= 40) return '#22C55E'; // green-500 (success)
  if (speedMbps.value >= 20) return '#F59E0B'; // amber-500 (warning)
  return '#EF4444'; // red-500 (danger)
});

const speedIconBgClass = computed(() => {
  if (speedMbps.value === null) return 'bg-gray-50';
  if (speedMbps.value >= 40) return 'bg-green-50';
  if (speedMbps.value >= 20) return 'bg-amber-50';
  return 'bg-red-50';
});

const speedIconColorClass = computed(() => {
  if (speedMbps.value === null) return 'text-[#8B8B8B]';
  if (speedMbps.value >= 40) return 'text-green-500';
  if (speedMbps.value >= 20) return 'text-amber-500';
  return 'text-red-500';
});
</script>

<style scoped lang="scss">
.speed-test-content {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.6rem;
  border-radius: 10px;
  transition: all 0.2s ease;

  &:hover:not([style*="cursor: default"]) {
    opacity: 0.8;
    transform: translateY(-1px);
  }

  .speed-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.1rem;
  }

  .speed-info {
    display: flex;
    flex-direction: column;
    line-height: 1.1;
    text-align: center;

    .speed-number {
      font-size: 0.9rem;
      font-weight: 700;
    }

    .speed-unit {
      font-size: 0.7rem;
      color: #9CA3AF;
      font-weight: 500;
    }
  }
}
</style>
