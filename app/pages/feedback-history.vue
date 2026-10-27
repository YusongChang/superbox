<template>
  <StudentAreaPage :title="navLabel('feedback-history')">
    <FeedbackHistoryTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import FeedbackHistoryTab from '~/components/student-area/FeedbackHistoryTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
