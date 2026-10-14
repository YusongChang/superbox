<template>
  <StudentAreaPage :title="navLabel('ai-history')">
    <AiHistoryTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import AiHistoryTab from '~/components/student-area/AiHistoryTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
