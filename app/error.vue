<template>
  <div class="error-page">
    <div class="content">
      <h1 class="code">{{ error.statusCode }}</h1>
      <h2 class="message">{{ error.message || 'Something went wrong' }}</h2>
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
  background: #f3f4f6;
  text-align: center;
}

.code {
  font-size: 6rem;
  font-weight: 800;
  color: #374151;
  line-height: 1;
  margin-bottom: 1rem;
}

.message {
  font-size: 1.5rem;
  color: #6b7280;
  margin-bottom: 2rem;
}
</style>