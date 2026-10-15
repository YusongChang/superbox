<template>
  <StudentAreaPage title="我的筆記">
    <MyNotesTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import MyNotesTab from '~/components/student-area/MyNotesTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
