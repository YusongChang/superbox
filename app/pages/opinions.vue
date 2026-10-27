<template>
  <StudentAreaPage :title="navLabel('opinions')">
    <OpinionHistoryTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import OpinionHistoryTab from '~/components/student-area/OpinionHistoryTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
