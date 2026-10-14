<template>
  <div />
</template>

<script setup lang="ts">
import { dialogRedirect } from '~/utils/legacyRoutes'

/** 舊的單筆通知網址：轉到我的課程並開啟通知彈窗，指定要展開的通知 */
definePageMeta({
  middleware: [
    'auth',
    (to) => navigateTo(dialogRedirect('notifications', to.params.id), { replace: true }),
  ],
})
</script>
