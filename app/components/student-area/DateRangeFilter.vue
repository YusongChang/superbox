<template>
    <div class="date-range-filter">
        <div class="filter-fields">
            <div class="field keyword-field">
                <label class="field-label">關鍵字搜尋</label>
                <InputText v-model="keyword" placeholder="輸入科目名稱" fluid @keydown.enter="emitFilter" />
            </div>
            <div class="field">
                <label class="field-label">開始日期</label>
                <DatePicker v-model="startDate" date-format="yy-mm-dd" placeholder="選擇開始日期" show-icon fluid />
            </div>
            <div class="field">
                <label class="field-label">結束日期</label>
                <DatePicker v-model="endDate" date-format="yy-mm-dd" placeholder="選擇結束日期" show-icon fluid />
            </div>
            <div class="action-buttons">
                <Button
label="搜尋" icon="pi pi-search" severity="warn" :loading="isLoading" :disabled="isSearchDisabled"
                    @click="emitFilter" />
                <Button
label="重設" icon="pi pi-times" severity="secondary" outlined :loading="isLoading"
                    :disabled="isLoading" @click="clearFilter" />
            </div>
        </div>
        <div class="filter-result">
            找到 <span class="result-count">{{ filteredCount }}</span> 筆記錄
        </div>
    </div>
</template>

<script setup lang="ts">
defineProps<{
    filteredCount: number
}>()

const emit = defineEmits<{
    filter: [startDate: Date | null, endDate: Date | null, keyword: string]
}>()

const startDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const keyword = ref('')
const isLoading = ref(false)

// 搜尋按鈕禁用條件：載入中 或 兩個日期皆未選擇且關鍵字未輸入
const isSearchDisabled = computed(() => {
    return isLoading.value || (!startDate.value && !endDate.value && !keyword.value.trim())
})

// 啟動 3 秒載入計時器
const startLoadingTimer = () => {
    isLoading.value = true
    setTimeout(() => {
        isLoading.value = false
    }, 3000)
}

const emitFilter = () => {
    // 若開始日期與結束日期皆無日期且無關鍵字則不觸發搜尋
    if (!startDate.value && !endDate.value && !keyword.value.trim()) return
    startLoadingTimer()
    emit('filter', startDate.value, endDate.value, keyword.value.trim())
}

const clearFilter = () => {
    startDate.value = null
    endDate.value = null
    keyword.value = ''
    startLoadingTimer()
    emit('filter', null, null, '')
}

// 提供給父元件使用的篩選函數
const filterByDateRange = (dateString: string): boolean => {
    if (!startDate.value && !endDate.value) return true

    const itemDate = new Date(dateString)

    if (startDate.value && endDate.value) {
        return itemDate >= startDate.value && itemDate <= endDate.value
    } else if (startDate.value) {
        return itemDate >= startDate.value
    } else if (endDate.value) {
        return itemDate <= endDate.value
    }
    return true
}

defineExpose({ filterByDateRange })
</script>

<style scoped lang="scss">
.date-range-filter {
    background: white;
    padding: 1rem;
    border-radius: 0.5rem;
    border: 1px solid #e2e8f0;
    margin-bottom: 1.5rem;
}

.filter-fields {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 1rem;

    .field {
        flex: 1;
        min-width: 200px;

        .field-label {
            display: block;
            font-size: 0.875rem;
            font-weight: 500;
            color: #475569;
            margin-bottom: 0.5rem;
        }
    }

    .action-buttons {
        display: flex;
        gap: 0.5rem;
        flex-shrink: 0;
    }

    @media (max-width: 640px) {
        flex-direction: column;

        .field {
            width: 100%;
        }

        .action-buttons {
            width: 100%;

            button {
                flex: 1;
            }
        }
    }
}

.filter-result {
    margin-top: 0.75rem;
    font-size: 0.875rem;
    color: #64748b;

    .result-count {
        font-weight: 600;
        color: #f97316;
    }
}

@media (prefers-color-scheme: dark) {
    .date-range-filter {
        background: white !important;
        background-color: white !important;
    }
}
</style>
