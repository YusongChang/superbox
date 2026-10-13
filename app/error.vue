<template>
  <div class="error-page">
    <div class="content">
      <h2 class="message">發生錯誤，請稍後再試</h2>
      <Button label="返回首頁" @click="handleError" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { NuxtError } from '#app'

defineProps<{
  error: NuxtError
}>()

const handleError = () => clearError({ redirect: '/' })
</script>

<style scoped lang="scss">
.error-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--c-bg-deep);
  text-align: center;
}

.message {
  font-size: 1.5rem;
  color: var(--c-text-2);
  margin-bottom: 2rem;
}
</style>