<template>
  <div />
</template>

<script setup lang="ts">
import { dialogRedirect } from '~/utils/legacyRoutes'

/** 舊的通知網址：轉到我的課程並開啟通知彈窗 */
definePageMeta({
  middleware: ['auth', () => navigateTo(dialogRedirect('notifications'), { replace: true })],
})
</script>
