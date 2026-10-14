<template>
  <div />
</template>

<script setup lang="ts">
import { dialogRedirect } from '~/utils/legacyRoutes'

/** 舊的公告網址：轉到我的課程並開啟公告彈窗 */
definePageMeta({
  middleware: ['auth', () => navigateTo(dialogRedirect('announcements'), { replace: true })],
})
</script>
