<template>
  <div />
</template>

<script setup lang="ts">
import { studentAreaRedirect } from '~/utils/legacyRoutes'

/**
 * 舊版學員專區網址：依 tab 轉到拆分後的獨立頁
 * 保留 auth middleware，未登入時先走既有的登入流程。
 */
definePageMeta({
  middleware: [
    'auth',
    (to) => navigateTo(studentAreaRedirect(to.query.tab), { replace: true }),
  ],
})
</script>
