<template>
  <StudentAreaPage :title="navLabel('quiz-history')">
    <QuizHistoryTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import QuizHistoryTab from '~/components/student-area/QuizHistoryTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
