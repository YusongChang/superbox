<template>
  <StudentAreaPage title="測驗紀錄">
    <QuizHistoryTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import QuizHistoryTab from '~/components/student-area/QuizHistoryTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
