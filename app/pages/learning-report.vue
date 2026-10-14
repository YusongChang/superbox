<template>
  <StudentAreaPage :title="navLabel('learning-report')">
    <DiagnosisTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import DiagnosisTab from '~/components/student-area/DiagnosisTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
