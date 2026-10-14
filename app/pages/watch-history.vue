<template>
  <StudentAreaPage :title="navLabel('watch-history')">
    <WatchHistoryTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import WatchHistoryTab from '~/components/student-area/WatchHistoryTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
