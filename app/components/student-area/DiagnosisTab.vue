<template>
    <div class="diagnosis-tab">
        <!-- 頁面標題 -->
        <div class="tab-header">
            <div class="header-main">
                <h2 class="tab-title">學習診斷</h2>
                <p class="tab-description">您的整體學習進度與數據概覽</p>
                <p v-if="!isOpen">尚未開放。</p>
            </div>
        </div>

        <!-- 班級切換按鈕組 -->
        <div class="course-selector-buttons max-md:justify-center md:justify-start">
            <button
                v-for="course in courseList" :key="course.seq" :class="[
                'rounded px-6 py-2.5 text-sm font-semibold transition-all',
                selectedCourseSeq === course.seq
                    ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-lg shadow-orange-200 hover:shadow-xl'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            ]" @click="selectedCourseSeq = course.seq">
                {{ course.name }}
            </button>
        </div>

        <!-- 內容區塊 -->
        <div v-if="isLoading" class="loading-state">
            <ProgressSpinner
                style="width: 50px; height: 50px" stroke-width="4" fill="transparent"
                animation-duration=".5s" />
            <p>資料載入中...</p>
        </div>

        <div v-else-if="radarItems.length === 0" class="empty-state">
            <i class="pi pi-info-circle"/>
            <p>暫無資料</p>
        </div>

        <template v-else>
            <!-- 個人學習戰力分析 -->
            <Card class="section-card">
                <template #content>
                    <h3 class="section-title">個人學習戰力分析</h3>
                    <div class="radar-section">
                        <!-- 雷達圖 -->
                        <div class="radar-chart">
                            <Chart type="radar" :data="radarChartData" :options="radarChartOptions" />
                        </div>
                        <!-- 學習洞察 -->
                        <div class="insights">
                            <h4 class="insights-title">學習洞察</h4>
                            <div v-if="displayInsights.length > 0" class="insight-cards">
                                <div
                                    v-for="(insight, index) in displayInsights" :key="index"
                                    :class="['insight-card', insight.type]">
                                    <div class="insight-header">
                                        <i :class="getInsightIcon(insight.type)"/>
                                        <span>{{ insight.label }}</span>
                                    </div>
                                    <p class="insight-text">{{ insight.text }}</p>
                                </div>
                            </div>
                            <div v-else class="no-insights">
                                <p>目前尚無特定的學習建議，請繼續保持！</p>
                            </div>
                        </div>
                    </div>
                </template>
            </Card>

            <!-- 同儕競爭力分析 -->
            <Card class="section-card">
                <template #content>
                    <h3 class="section-title">同儕競爭力分析</h3>
                    <!-- 班級標籤 -->
                    <div class="cohort-badges">
                        <Tag :value="selectedCourseName" severity="secondary" />
                    </div>
                    <div class="peer-section">
                        <!-- PR 值 -->
                        <div class="pr-display">
                            <div class="pr-value">PR {{ avgPrValue }}</div>
                            <p class="pr-desc">領先 {{ avgPrValue }}% 的學員</p>
                        </div>
                        <!-- 位置圖 -->
                        <div class="position-chart">
                            <h4 class="chart-title">同儕競爭位置圖</h4>
                            <div class="position-bar">
                                <div class="bar-track"/>
                                <!-- 平均水準標記 -->
                                <div class="marker average" style="left: 50%;">
                                    <div class="marker-line"/>
                                    <span class="marker-label">平均水準</span>
                                </div>
                                <!-- 頂標標記 -->
                                <div class="marker top" style="left: 90%;">
                                    <div class="marker-line"/>
                                    <span class="marker-label">頂標</span>
                                </div>
                                <!-- 使用者位置 -->
                                <div class="marker user" :style="{ left: avgPrValue + '%' }">
                                    <div class="user-dot">
                                        <i class="pi pi-user"/>
                                    </div>
                                    <span class="marker-label user-label">您</span>
                                </div>
                            </div>
                            <div class="scale-labels">
                                <span>0%</span>
                                <span>25%</span>
                                <span>50%</span>
                                <span>75%</span>
                                <span>100%</span>
                            </div>
                        </div>
                    </div>
                </template>
            </Card>
        </template>
    </div>
</template>

<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useCourseCache } from '~/composables/useCourseCache'
import type { LearningStats, RadarItem, RadarDataResponse, CachedCourseItem } from '~/types'

const authStore = useAuthStore()
const courseCache = useCourseCache()
const api = useBackendApi()

const courseList = ref<CachedCourseItem[]>([])

const isLoading = ref(true)
const radarItems = ref<RadarItem[]>([])

// 選擇的選課序
const selectedCourseSeq = ref<number | null>(null)

// 平均PR值
const avgPrValue = ref<number>(0)
// 統計數據
const totalCoursesSum = ref<number>(0)
const inProgressCoursesSum = ref<number>(0)
const completedCoursesSum = ref<number>(0)

const isOpen = ref(true) // 是否開放頁面

// 偵測螢幕寬度
const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1024)
const isMobile = computed(() => windowWidth.value <= 640)

// 取得雷達圖資料
const fetchRadarData = async () => {
    const studentpid = authStore.user?.studentpid
    if (!selectedCourseSeq.value || !studentpid) return

    isLoading.value = true
    try {
        const response = await api.post<RadarDataResponse>('/radar/data', {
            studentpid,
            course_seq: selectedCourseSeq.value
        })

        if (response.data.success && response.data.data) {
            avgPrValue.value = Number(Number(response.data.data.avg_pr_value || 0).toFixed(1))
            totalCoursesSum.value = response.data.data.total_courses_sum || 0
            inProgressCoursesSum.value = response.data.data.in_progress_courses_sum || 0
            completedCoursesSum.value = response.data.data.completed_courses_sum || 0
            radarItems.value = response.data.data.list || []
        } else {
            console.warn('雷達圖 API error:', response.data.message)
            radarItems.value = []
        }
    } catch (error) {
        console.error('雷達圖 API error:', error)
        radarItems.value = []
    } finally {
        isLoading.value = false
    }
}

// 監聽選課序變化
watch(selectedCourseSeq, () => {
    fetchRadarData()
})

const selectedCourseName = computed(() => {
    const course = courseList.value.find((c: CachedCourseItem) => c.seq === selectedCourseSeq.value)
    return course ? course.name : '未選擇班級'
})

const loadCourseList = () => {
    courseList.value = courseCache.getCourseList()
    const firstCourse = courseList.value[0]
    if (firstCourse && !selectedCourseSeq.value) {
        selectedCourseSeq.value = firstCourse.seq
    } else if (selectedCourseSeq.value) {
        fetchRadarData()
    } else {
        // 沒有課程資料可載入
        isLoading.value = false
    }
}

// 監聽快取同步完成事件
watch(() => courseCache.isSyncing.value, (syncing: boolean) => {
    if (!syncing && courseList.value.length === 0) {
        loadCourseList()
    }
})

onMounted(() => {
    loadCourseList()

    // 偵測螢幕寬度變化
    const handleResize = () => {
        windowWidth.value = window.innerWidth
    }
    window.addEventListener('resize', handleResize)
    onUnmounted(() => {
        window.removeEventListener('resize', handleResize)
    })
})

// 將 API 資料轉換為雷達圖所需的格式
const learningStats = computed<LearningStats[]>(() => {
    return radarItems.value.map((item: RadarItem) => ({
        subject: item.subject_name,
        effort: item.engagement_score,
        mastery: item.mastery_score
    }))
})

// 學習洞察資料
const displayInsights = computed(() => {
    const list: { type: 'success' | 'warning' | 'danger', label: string, text: string }[] = []

    radarItems.value.forEach((item: RadarItem) => {
        if (item.strength_subject_score === 1) {
            list.push({ type: 'success', label: '優勢科目', text: `${item.subject_name}: ${item.feedback}` })
        }
        if (item.improvement_suggestion_score === 1) {
            list.push({ type: 'warning', label: '改善建議', text: `${item.subject_name}: ${item.feedback}` })
        }
        if (item.weak_subject_score === 1) {
            list.push({ type: 'danger', label: '待加強科目', text: `${item.subject_name}: ${item.feedback}` })
        }
    })

    return list
})

const getInsightIcon = (type: 'success' | 'warning' | 'danger') => {
    switch (type) {
        case 'success': return 'pi pi-check-circle'
        case 'warning': return 'pi pi-megaphone'
        case 'danger': return 'pi pi-times-circle'
        default: return 'pi pi-info-circle'
    }
}

const radarChartData = computed(() => {
    const labels = learningStats.value.map((s: LearningStats) => s.subject)
    const effortData = learningStats.value.map((s: LearningStats) => s.effort === 0 ? null : s.effort)
    const masteryData = learningStats.value.map((s: LearningStats) => s.mastery === 0 ? null : s.mastery)

    // 若資料只有 1 或 2 筆，補充空節點讓雷達圖至少有 3 個軸，以維持多邊形網格
    if (labels.length > 0 && labels.length < 3) {
        const padCount = 3 - labels.length
        for (let i = 0; i < padCount; i++) {
            labels.push('')
            effortData.push(null)
            masteryData.push(null)
        }
    }

    return {
        labels,
        datasets: [
            {
                label: '學習投入度',
                data: effortData,
                backgroundColor: 'rgba(16, 185, 129, 0.2)',
                borderColor: '#10b981',
                borderWidth: 2,
                pointBackgroundColor: '#10b981',
                pointHoverBackgroundColor: '#ffffff'
            },
            {
                label: '學科掌握度',
                data: masteryData,
                backgroundColor: 'rgba(249, 115, 22, 0.2)',
                borderColor: '#f97316',
                borderWidth: 2,
                pointBackgroundColor: '#f97316',
                pointHoverBackgroundColor: '#ffffff'
            }
        ]
    }
})

const radarChartOptions = computed(() => ({
    responsive: true,
    maintainAspectRatio: false,
    layout: {
        padding: isMobile.value ? 10 : 0
    },
    plugins: {
        legend: {
            position: 'bottom' as const,
            labels: {
                usePointStyle: true,
                padding: isMobile.value ? 10 : 15,
                font: {
                    size: isMobile.value ? 11 : 14
                }
            }
        },
        tooltip: {
            padding: 10
        }
    },
    animation: {
        duration: 2500,          // 大幅增加時間，讓過程更緩慢平滑
        easing: 'easeInOutCubic' as const // 起步與收尾都緩慢，消除跳躍感
    },
    scales: {
        r: {
            beginAtZero: true,
            min: 0,
            max: 100,
            ticks: {
                stepSize: 20,
                display: !isMobile.value, // 手機版隱藏刻度數字
                backdropColor: 'transparent',
                z: 1,
                font: {
                    size: isMobile.value ? 9 : 12
                }
            },
            pointLabels: {
                font: {
                    size: isMobile.value ? 11 : 14,
                    weight: 600
                },
                padding: isMobile.value ? 8 : 15
            },
            grid: {
                color: '#e2e8f0'
            },
            angleLines: {
                color: '#e2e8f0'
            }
        }
    }
}))
</script>

<style scoped lang="scss">
.diagnosis-tab {
    .tab-header {
        margin-bottom: 1.5rem;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 1rem;

        @media (max-width: 768px) {
            flex-direction: column;
        }

        @media (max-width: 640px) {
            margin-bottom: 1rem;
        }

        .tab-title {
            font-size: 1.5rem;
            font-weight: 700;
            color: #0f172a;
            margin: 0 0 0.25rem 0;

            @media (max-width: 640px) {
                font-size: 1.25rem;
            }
        }

        .tab-description {
            font-size: 0.875rem;
            color: #64748b;
            margin: 0;

            @media (max-width: 640px) {
                font-size: 0.8125rem;
            }
        }
    }

    .course-selector-buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 0.75rem;
        margin-bottom: 1.5rem;

        @media (max-width: 640px) {
            margin-bottom: 1rem;
            gap: 0.5rem;
        }

        button {
            white-space: nowrap;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 2.5rem;
        }
    }

    // 空 / 錯誤狀態
    .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 3rem;
        color: #94a3b8;
        background: white;
        border-radius: 0.5rem;
        border: 1px solid #e2e8f0;

        i {
            font-size: 2rem;
            margin-bottom: 0.5rem;
            opacity: 0.5;
        }

        p {
            font-size: 0.95rem;
            margin: 0;
            text-align: center;
        }
    }

    // 載入狀態
    .loading-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 5rem 2rem;
        color: #64748b;
        background: white;
        border-radius: 0.5rem;
        border: 1px solid #e2e8f0;

        p {
            margin-top: 1rem;
            font-size: 0.875rem;
            font-weight: 500;
        }
    }
}

.section-card {
    background: white;
    margin-bottom: 1.5rem;
    transition: box-shadow 0.2s;

    @media (max-width: 640px) {
        margin-bottom: 1rem;
    }

    // 在小螢幕下減少 Card 內部 padding
    @media (max-width: 480px) {
        :deep(.p-card-body) {
            padding: 0.75rem;
        }

        :deep(.p-card-content) {
            padding: 0;
        }
    }

    &:hover {
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }

    .section-title {
        font-size: 1.25rem;
        font-weight: 700;
        color: #0f172a;
        margin: 0 0 1.5rem 0;

        @media (max-width: 640px) {
            font-size: 1.125rem;
            margin: 0 0 1rem 0;
        }
    }
}

// 雷達圖區域
.radar-section {
    display: grid;
    grid-template-columns: 1fr;
    gap: 2rem;

    @media (max-width: 640px) {
        display: flex;
        flex-direction: column;
        align-items: center;
        width: 100%;
        gap: 1.5rem;
    }

    @media (min-width: 1024px) {
        grid-template-columns: 2fr 1fr;
    }
}

.radar-chart {
    height: 450px;
    position: relative;
    padding: 0 1rem;
    display: flex;
    justify-content: center;
    align-items: center;

    :deep(.p-chart) {
        height: 100%;
        width: 100%;
        max-width: 450px;
    }

    @media (max-width: 640px) {
        height: 280px;
        padding: 0;
        margin: 0 auto;
        width: 100%;
        display: flex;
        justify-content: center;

        :deep(.p-chart) {
            max-width: 100%;
            margin: 0 auto;
        }
    }
}

.insights {
    @media (max-width: 640px) {
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
    }

    .insights-title {
        font-size: 1rem;
        font-weight: 600;
        color: #0f172a;
        margin: 0 0 1rem 0;
    }

    .no-insights {
        padding: 2rem;
        text-align: center;
        background: #f8fafc;
        border-radius: 0.5rem;
        border: 1px dashed #cbd5e1;
        width: 100%;

        p {
            font-size: 0.875rem;
            color: #64748b;
            margin: 0;
        }
    }
}

.insight-cards {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: 100%;
    overflow: hidden;
}

.insight-card {
    padding: 0.75rem;
    border-radius: 0.5rem;
    border: 1px solid;
    overflow: hidden;
    max-width: 100%;

    &.success {
        background: #f0fdf4;
        border-color: #bbf7d0;

        .insight-header {
            color: #166534;
        }

        .insight-text {
            color: #15803d;
        }
    }

    &.warning {
        background: #fff7ed;
        border-color: #fed7aa;

        .insight-header {
            color: #9a3412;
        }

        .insight-text {
            color: #c2410c;
        }
    }

    &.danger {
        background: #fef2f2;
        border-color: #fecaca;

        .insight-header {
            color: #991b1b;
        }

        .insight-text {
            color: #dc2626;
        }
    }

    @media (max-width: 640px) {
        .insight-header {
            justify-content: center;
        }

        .insight-text {
            text-align: center;
        }
    }

    .insight-header {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.875rem;
        font-weight: 600;
        margin-bottom: 0.25rem;

        i {
            font-size: 0.875rem;
        }
    }

    .insight-text {
        font-size: 0.875rem;
        margin: 0;
        line-height: 1.5;
        word-break: break-word;
        overflow-wrap: break-word;
    }
}

// 同儕競爭力
.cohort-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1.5rem;
}

.peer-section {
    display: flex;
    gap: 2rem;

    @media (max-width: 768px) {
        flex-direction: column;
    }
}

.pr-display {
    flex-shrink: 0;
    text-align: center;
    padding-right: 2rem;
    border-right: 1px solid #e2e8f0;

    @media (max-width: 768px) {
        padding-right: 0;
        padding-bottom: 1.5rem;
        border-right: none;
        border-bottom: 1px solid #e2e8f0;
    }

    .pr-value {
        font-size: 3rem;
        font-weight: 700;
        color: #3b82f6;

        @media (max-width: 640px) {
            font-size: 2.25rem;
        }
    }

    .pr-desc {
        font-size: 0.875rem;
        color: #64748b;
        margin: 0;

        @media (max-width: 640px) {
            font-size: 0.8125rem;
        }
    }
}

.position-chart {
    flex: 1;

    .chart-title {
        font-size: 0.875rem;
        font-weight: 600;
        color: #475569;
        margin: 0 0 1rem 0;
    }
}

.position-bar {
    position: relative;
    height: 4rem;
    margin-bottom: 0.5rem;

    .bar-track {
        position: absolute;
        top: 2rem;
        left: 0;
        right: 0;
        height: 0.5rem;
        background: linear-gradient(to right, #fecaca, #fef08a, #bbf7d0);
        border-radius: 0.25rem;
    }

    .marker {
        position: absolute;
        top: 0;
        transform: translateX(-50%);

        .marker-line {
            width: 2px;
            height: 1.5rem;
            background: #94a3b8;
        }

        .marker-label {
            position: absolute;
            top: 1.75rem;
            left: 50%;
            transform: translateX(-50%);
            font-size: 0.75rem;
            color: #64748b;
            white-space: nowrap;
        }

        &.top .marker-line {
            background: #22c55e;
        }

        &.top .marker-label {
            color: #15803d;
        }

        &.user {
            .user-dot {
                width: 2rem;
                height: 2rem;
                background: #f97316;
                border-radius: 50%;
                border: 3px solid white;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
                display: flex;
                align-items: center;
                justify-content: center;
                margin-top: -0.75rem;

                i {
                    color: white;
                    font-size: 0.875rem;
                }
            }

            .user-label {
                top: 2.5rem;
                font-weight: 700;
                color: #f97316;
            }
        }
    }
}

.scale-labels {
    display: flex;
    justify-content: space-between;
    font-size: 0.75rem;
    color: #94a3b8;
    margin-top: 0.5rem;
}

// 統計卡片
.stats-grid {
    display: grid;
    grid-template-columns: repeat(1, 1fr);
    gap: 1rem;
    margin-bottom: 1.5rem;

    @media (min-width: 640px) {
        grid-template-columns: repeat(2, 1fr);
    }

    @media (min-width: 1024px) {
        grid-template-columns: repeat(3, 1fr);
    }
}

.stat-card {
    transition: box-shadow 0.2s;

    &:hover {
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }
}

.stat-content {
    display: flex;
    align-items: center;
    justify-content: space-between;

    .stat-info {
        .stat-label {
            font-size: 0.875rem;
            color: #64748b;
            margin: 0 0 0.25rem 0;

            @media (max-width: 640px) {
                font-size: 0.8125rem;
            }
        }

        .stat-value {
            font-size: 2.5rem;
            font-weight: 700;
            margin: 0;

            @media (max-width: 640px) {
                font-size: 2rem;
            }

            &.orange {
                color: #f97316;
            }

            &.blue {
                color: #3b82f6;
            }

            &.green {
                color: #22c55e;
            }
        }
    }

    .stat-icon {
        font-size: 3rem;
        opacity: 0.3;

        @media (max-width: 640px) {
            font-size: 2.25rem;
        }

        &.orange {
            color: #f97316;
        }

        &.blue {
            color: #3b82f6;
        }

        &.green {
            color: #22c55e;
        }
    }
}

// 近期活動
.activity-list {
    list-style: none;
    padding: 0;
    margin: 0;
}

.activity-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.75rem 0;
    border-bottom: 1px solid #f1f5f9;
    gap: 0.5rem;

    @media (max-width: 480px) {
        flex-direction: column;
        align-items: flex-start;
        gap: 0.25rem;
    }

    &:last-child {
        border-bottom: none;
    }

    .activity-desc {
        font-size: 0.875rem;
        color: #475569;

        @media (max-width: 640px) {
            font-size: 0.8125rem;
        }
    }

    .activity-time {
        font-size: 0.875rem;
        color: #94a3b8;
        white-space: nowrap;
        flex-shrink: 0;

        @media (max-width: 640px) {
            font-size: 0.75rem;
        }
    }
}

@media (prefers-color-scheme: dark) {
    .diagnosis-tab {
        background: white !important;
        background-color: white !important;
    }

    .section-card {
        background: white !important;
        background-color: white !important;
        color: #334155 !important;
    }

    .empty-state,
    .loading-state {
        background: white !important;
        background-color: white !important;
    }
}
</style>
