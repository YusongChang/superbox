<template>
    <div class="diagnosis-tab">
        <!-- 標頭卡：學員、班級、統計與列印（載入中與空狀態也顯示） -->
        <section data-testid="report-hero" class="report-hero" aria-labelledby="report-hero-title">
            <div class="report-hero__identity">
                <div data-testid="report-avatar" class="report-hero__avatar" aria-hidden="true">
                    {{ avatarInitial }}
                </div>
                <div class="report-hero__text">
                    <div class="report-hero__title-row">
                        <h2
                            id="report-hero-title" data-testid="report-title"
                            class="report-hero__title">
                            {{ studentName }} 學員學習報告
                        </h2>
                        <span data-testid="report-course-tag" class="report-hero__course">
                            {{ selectedCourseName }}
                        </span>
                    </div>
                    <p class="report-hero__desc">
                        依學習投入、學科掌握度與同儕 PR 值，分析您的學習狀況與強弱項
                    </p>
                </div>
            </div>

            <div class="report-stats" role="group" aria-label="課程統計">
                <div
                    v-for="stat in heroStats" :key="stat.testId" :data-testid="stat.testId"
                    :class="['report-stat', `report-stat--${stat.tone}`]">
                    <span class="report-stat__icon" aria-hidden="true">
                        <i :class="stat.icon" />
                    </span>
                    <span class="report-stat__body">
                        <span class="report-stat__label">{{ stat.label }}</span>
                        <span class="report-stat__value">
                            {{ stat.value }} <small class="report-stat__unit">堂</small>
                        </span>
                    </span>
                </div>

                <button
                    data-testid="report-print" type="button" class="report-stat report-print"
                    @click="printReport">
                    <span class="report-stat__icon" aria-hidden="true">
                        <i class="pi pi-print" />
                    </span>
                    <span class="report-stat__body">
                        <span class="report-stat__label">匯出與列印</span>
                        <span class="report-print__title">列印學習報告</span>
                    </span>
                </button>
            </div>
        </section>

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
            <!-- 分頁列 -->
            <div data-testid="report-tabs" class="report-tabs" role="tablist" aria-label="學習報告分頁">
                <button
                    v-for="(tab, index) in REPORT_TABS" :id="tabId(tab.key)" :key="tab.key"
                    :ref="(el) => setTabButton(el, index)"
                    :data-testid="`report-tab-${tab.key}`" type="button" role="tab"
                    :aria-selected="activeTab === tab.key" :aria-controls="panelId(tab.key)"
                    :tabindex="activeTab === tab.key ? 0 : -1"
                    :class="['report-tab', { 'is-active': activeTab === tab.key }]"
                    @click="activeTab = tab.key" @keydown="onTabKeydown($event, index)">
                    {{ tab.label }}
                </button>
            </div>

            <!-- 診斷分析：學習洞察 -->
            <div
                v-show="activeTab === 'diagnosis'" :id="panelId('diagnosis')"
                data-testid="report-panel-diagnosis" role="tabpanel"
                :aria-labelledby="tabId('diagnosis')" tabindex="0" class="report-panel">
                <section class="report-card">
                    <header class="report-card__header">
                        <h3 class="report-card__title">
                            <i class="pi pi-lightbulb" aria-hidden="true" />
                            學習洞察與改善建議
                        </h3>
                        <span class="report-card__chip">依學習數據分析</span>
                    </header>
                    <div class="report-card__body">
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
                </section>
            </div>

            <!-- 學習診斷：雷達圖與單科要點 -->
            <div
                v-show="activeTab === 'learning'" :id="panelId('learning')"
                data-testid="report-panel-learning" role="tabpanel"
                :aria-labelledby="tabId('learning')" tabindex="0" class="report-panel">
                <div class="learning-grid">
                    <section class="report-card">
                        <header class="report-card__header">
                            <h3 class="report-card__title">全科目能力掌握度</h3>
                        </header>
                        <div class="report-card__body">
                            <div data-testid="report-radar" class="radar-chart">
                                <Chart
                                    ref="radarChartRef" type="radar" :data="radarChartData"
                                    :options="radarChartOptions" />
                            </div>
                        </div>
                    </section>

                    <section data-testid="report-topic-mastery" class="report-card">
                        <header class="report-card__header">
                            <h3 class="report-card__title">單科要點掌握度</h3>
                        </header>
                        <div class="report-card__body coming-soon">
                            <span class="coming-soon__icon" aria-hidden="true">
                                <i class="pi pi-clock" />
                            </span>
                            <p class="coming-soon__title">即將推出</p>
                            <p class="coming-soon__desc">
                                各科目章節要點的申論題與選擇題掌握度分析，將於後續版本提供。
                            </p>
                        </div>
                    </section>
                </div>
            </div>

            <!-- 差距分析：各科 PR 值 -->
            <div
                v-show="activeTab === 'gap'" :id="panelId('gap')"
                data-testid="report-panel-gap" role="tabpanel"
                :aria-labelledby="tabId('gap')" tabindex="0" class="report-panel">
                <section class="report-card">
                    <header class="report-card__header">
                        <h3 class="report-card__title">
                            <i class="pi pi-trophy" aria-hidden="true" />
                            同儕競爭與 PR 值分析
                        </h3>
                        <div class="pr-total">
                            <span class="pr-total__label">全科目合計 PR 值：</span>
                            <span data-testid="report-pr-total" class="pr-total__badge">
                                PR {{ avgPrValue }}
                            </span>
                        </div>
                    </header>
                    <div class="report-card__body">
                        <div class="pr-table-wrap">
                            <table data-testid="report-pr-table" class="pr-table">
                                <thead>
                                    <tr>
                                        <th scope="col">科目</th>
                                        <th scope="col">PR 值</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr
                                        v-for="(row, index) in prRows"
                                        :key="`${index}-${row.subject}`"
                                        data-testid="report-pr-row">
                                        <td>{{ row.subject }}</td>
                                        <td>PR {{ row.pr }}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'
import { useAuthStore } from '~/stores/auth'
import { useCourseCache } from '~/composables/useCourseCache'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import type { LearningStats, RadarItem, RadarDataResponse, CachedCourseItem } from '~/types'

const authStore = useAuthStore()
const courseCache = useCourseCache()
const currentSubjectStore = useCurrentSubjectStore()
const api = useBackendApi()

const courseList = ref<CachedCourseItem[]>([])

const isLoading = ref(true)
const radarItems = ref<RadarItem[]>([])

// 報告的選課序：跟隨頂部列選的班級（只選了班級、尚未選科目時也算）；尚未選定或該班級不在清單內時取第一個班級
const selectedCourseSeq = computed<number | null>(() => {
    const firstCourse = courseList.value[0]
    if (!firstCourse) return null
    const current = courseList.value.find(
        (c: CachedCourseItem) => c.seq === Number(currentSubjectStore.selectedClassId)
    )
    return (current ?? firstCourse).seq
})

// 請求序號：只採用最後一次請求的回應
let radarSeq = 0

// 平均PR值
const avgPrValue = ref<number>(0)
// 統計數據
const totalCoursesSum = ref<number>(0)
const inProgressCoursesSum = ref<number>(0)
const completedCoursesSum = ref<number>(0)

// 偵測螢幕寬度
const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1024)
const isMobile = computed(() => windowWidth.value <= 640)

/** 清空報告資料：雷達清單與標頭卡的四個數值 */
const resetReportData = () => {
    radarItems.value = []
    avgPrValue.value = 0
    totalCoursesSum.value = 0
    inProgressCoursesSum.value = 0
    completedCoursesSum.value = 0
}

// 取得雷達圖資料
const fetchRadarData = async () => {
    const studentpid = authStore.user?.studentpid
    if (!selectedCourseSeq.value) return
    if (!studentpid) {
        // 缺少學員代號：讓進行中的舊請求作廢，並清空資料、結束載入狀態
        radarSeq++
        resetReportData()
        isLoading.value = false
        return
    }

    const seq = ++radarSeq
    isLoading.value = true
    // 載入中不顯示上一個班級的數字
    resetReportData()
    try {
        const response = await api.post<RadarDataResponse>('/radar/data', {
            studentpid,
            course_seq: selectedCourseSeq.value
        })
        if (seq !== radarSeq) return

        if (response.data.success && response.data.data) {
            avgPrValue.value = Number(Number(response.data.data.avg_pr_value || 0).toFixed(1))
            totalCoursesSum.value = response.data.data.total_courses_sum || 0
            inProgressCoursesSum.value = response.data.data.in_progress_courses_sum || 0
            completedCoursesSum.value = response.data.data.completed_courses_sum || 0
            radarItems.value = response.data.data.list || []
        } else {
            console.warn('雷達圖 API error:', response.data.message)
            resetReportData()
        }
    } catch (error) {
        if (seq !== radarSeq) return
        console.error('雷達圖 API error:', error)
        resetReportData()
    } finally {
        if (seq === radarSeq) isLoading.value = false
    }
}

// 選課序變成新的非 null 值時請求一次；清單載入後仍為 null 則顯示空狀態
watch(selectedCourseSeq, (seq: number | null) => {
    if (seq !== null) fetchRadarData()
})

const selectedCourseName = computed(() => {
    const course = courseList.value.find((c: CachedCourseItem) => c.seq === selectedCourseSeq.value)
    return course ? course.name : '未選擇班級'
})

const loadCourseList = () => {
    courseList.value = courseCache.getCourseList()
    if (selectedCourseSeq.value === null) {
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

// 偵測螢幕寬度變化
const handleResize = () => {
    windowWidth.value = window.innerWidth
}

onMounted(() => {
    loadCourseList()
    window.addEventListener('resize', handleResize)
    window.addEventListener('beforeprint', handleBeforePrint)
    window.addEventListener('afterprint', handleAfterPrint)
})

onUnmounted(() => {
    window.removeEventListener('resize', handleResize)
    window.removeEventListener('beforeprint', handleBeforePrint)
    window.removeEventListener('afterprint', handleAfterPrint)
})

type ReportTab = 'diagnosis' | 'learning' | 'gap'

/** 報告分頁，順序即畫面順序 */
const REPORT_TABS: readonly { key: ReportTab; label: string }[] = [
    { key: 'diagnosis', label: '診斷分析' },
    { key: 'learning', label: '學習診斷' },
    { key: 'gap', label: '差距分析' },
]

const activeTab = ref<ReportTab>('diagnosis')

/** 分頁按鈕與面板的 id，供 aria-controls 與 aria-labelledby 互相指向 */
const tabId = (key: ReportTab) => `report-tab-${key}`
const panelId = (key: ReportTab) => `report-panel-${key}`

// 分頁按鈕元素，依 REPORT_TABS 的順序；鍵盤切換時移動焦點用
const tabButtons: (HTMLElement | null)[] = []
const setTabButton = (el: Element | ComponentPublicInstance | null, index: number) => {
    tabButtons[index] = el instanceof HTMLElement ? el : null
}

/** 分頁的鍵盤操作：←／→ 循環切換，Home／End 到第一個／最後一個，焦點跟著移動 */
const onTabKeydown = (event: KeyboardEvent, index: number) => {
    // 帶修飾鍵的組合（如 Alt+←、Ctrl+Home）交給瀏覽器處理
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const last = REPORT_TABS.length - 1
    let next: number
    switch (event.key) {
        case 'ArrowRight':
            next = index >= last ? 0 : index + 1
            break
        case 'ArrowLeft':
            next = index <= 0 ? last : index - 1
            break
        case 'Home':
            next = 0
            break
        case 'End':
            next = last
            break
        default:
            return
    }
    event.preventDefault()
    const tab = REPORT_TABS[next]
    if (!tab) return
    activeTab.value = tab.key
    tabButtons[next]?.focus()
}

/** 雷達圖的 Chart.js 實例（只用到這幾個成員） */
interface RadarChartInstance {
    /** 取不到 canvas 的繪圖環境時為 null（例如測試環境），此時實例未初始化 */
    ctx: unknown
    stop: () => void
    resize: (width?: number, height?: number) => void
    reset: () => void
    update: () => void
}

/** PrimeVue Chart 元件；以 getChart() 取得 Chart.js 實例 */
const radarChartRef = ref<{ getChart?: () => RadarChartInstance | null } | null>(null)

// 列印時的畫布尺寸；高度與螢幕上的容器相同，寬度大於列印內容欄時由列印 CSS 縮小
const RADAR_PRINT_WIDTH = 600
const RADAR_PRINT_HEIGHT = 420

// beforeprint 時調整過尺寸的雷達圖實例；afterprint 時還原
let printResizedChart: RadarChartInstance | null = null

// Chart.js 不會在列印時自動重排。beforeprint 觸發時版面仍是螢幕版面（實測容器仍為 313／591px），
// 此時呼叫不帶參數的 resize() 量到的還是螢幕尺寸而沒有效果，所以改用明確尺寸。
// 只處理目前可見的學習診斷分頁：其他分頁的雷達圖不會被印出，且在 display: none 的容器內 resize 會量到 0
function handleBeforePrint() {
    if (activeTab.value !== 'learning') return
    const chart = radarChartRef.value?.getChart?.()
    if (!chart?.ctx) return
    chart.stop()
    chart.resize(RADAR_PRINT_WIDTH, RADAR_PRINT_HEIGHT)
    printResizedChart = chart
}

// 列印結束：只還原 beforeprint 時調整過的實例，回到容器尺寸。
// 若列印期間 PrimeVue 因選項或資料變更重建了圖表，舊實例已被銷毀（ctx 為 null），
// 直接略過；新實例會自行依容器尺寸排版。無論如何都先清掉記錄
function handleAfterPrint() {
    const chart = printResizedChart
    printResizedChart = null
    if (chart?.ctx) chart.resize()
}

// 已在可見狀態下重新排版過的實例（資料或設定變更時 PrimeVue 會重建實例）
const revealedCharts = new WeakSet<RadarChartInstance>()

// 雷達圖在隱藏的面板內建立時尺寸為 0，資料點座標無效，切到學習診斷後要等動畫跑完才看得到資料。
// 每個實例第一次顯示時：停掉進行中的動畫（否則 resize 會延後、座標仍是無效值），
// 依實際尺寸重新排版，並從頭播放一次動畫
watch(activeTab, async (tab: ReportTab) => {
    if (tab !== 'learning') return
    await nextTick()
    const chart = radarChartRef.value?.getChart?.()
    if (!chart?.ctx || revealedCharts.has(chart)) return
    revealedCharts.add(chart)
    chart.stop()
    chart.resize()
    chart.reset()
    chart.update()
})

/** 學員姓名；沒有登入資料時顯示「學員」 */
const studentName = computed(() => authStore.user?.name || '學員')

/** 頭像文字：姓名第一個字 */
const avatarInitial = computed(() => studentName.value.charAt(0))

/** 標頭卡的三張統計卡 */
const heroStats = computed(() => [
    {
        testId: 'report-stat-total',
        label: '總課程',
        value: totalCoursesSum.value,
        icon: 'pi pi-book',
        tone: 'primary',
    },
    {
        testId: 'report-stat-in-progress',
        label: '進行中',
        value: inProgressCoursesSum.value,
        icon: 'pi pi-play-circle',
        tone: 'info',
    },
    {
        testId: 'report-stat-completed',
        label: '已完成',
        value: completedCoursesSum.value,
        icon: 'pi pi-check-circle',
        tone: 'success',
    },
])

/** 差距分析表：各科 PR 值（四捨五入為整數） */
const prRows = computed(() =>
    radarItems.value.map((item: RadarItem) => ({
        subject: item.subject_name,
        pr: Math.round(Number(item.pr_value) || 0),
    })),
)

/** 列印目前畫面（瀏覽器可另存 PDF） */
const printReport = () => window.print()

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

/** 讀取設計 token 的實際色值，供無法使用 CSS 變數的圖表套件使用 */
const tokenColor = (name: string, fallback: string): string => {
    if (!import.meta.client) return fallback
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}

/** 把 #rrggbb 轉成帶透明度的 rgba() 字串 */
const withAlpha = (hex: string, alpha: number): string => {
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const readChartColors = () => ({
    success: tokenColor('--c-success-mid', '#4caf50'),
    highlight: tokenColor('--c-highlight', '#ff6b00'),
    surface: tokenColor('--c-surface', '#ffffff'),
    border: tokenColor('--c-border', '#e2e8f0')
})

// 圖表色彩：初始為備援值（SSR 安全），掛載後重新讀取 token 並觸發圖表設定重算
const chartColors = ref(readChartColors())
onMounted(() => {
    chartColors.value = readChartColors()
})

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
                backgroundColor: withAlpha(chartColors.value.success, 0.2),
                borderColor: chartColors.value.success,
                borderWidth: 2,
                pointBackgroundColor: chartColors.value.success,
                pointHoverBackgroundColor: chartColors.value.surface
            },
            {
                label: '學科掌握度',
                data: masteryData,
                backgroundColor: withAlpha(chartColors.value.highlight, 0.2),
                borderColor: chartColors.value.highlight,
                borderWidth: 2,
                pointBackgroundColor: chartColors.value.highlight,
                pointHoverBackgroundColor: chartColors.value.surface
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
                color: chartColors.value.border
            },
            angleLines: {
                color: chartColors.value.border
            }
        }
    }
}))
</script>

<style scoped lang="scss">
// 卡片共用外觀：白底、細邊框、淡陰影
@mixin report-surface {
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--r-lg);
    box-shadow: var(--sh-card);
}

.diagnosis-tab {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;

    @media (max-width: 640px) {
        gap: 1rem;
    }

    // 空 / 錯誤狀態
    .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 3rem;
        color: var(--c-text-2);
        background: var(--c-surface);
        border-radius: var(--r-lg);
        border: 1px solid var(--c-border);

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
        color: var(--c-text-2);
        background: var(--c-surface);
        border-radius: var(--r-lg);
        border: 1px solid var(--c-border);

        p {
            margin-top: 1rem;
            font-size: 0.875rem;
            font-weight: 500;
        }
    }
}

// ===== 標頭卡 =====
.report-hero {
    @include report-surface;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    padding: 1.5rem;

    // ≥ 1024px：左側學員資訊、右側小卡同列
    @media (min-width: 1024px) {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 1.5rem;
        padding: 1.25rem 1.5rem;
    }

    @media (max-width: 640px) {
        gap: 1rem;
        padding: 1rem;
    }
}

.report-hero__identity {
    display: flex;
    align-items: center;
    gap: 1rem;
    min-width: 0;

    @media (max-width: 640px) {
        align-items: flex-start;
        gap: 0.75rem;
    }
}

.report-hero__avatar {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 50%;
    background: var(--c-primary);
    color: var(--c-text-inverse);
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1;

    @media (max-width: 640px) {
        width: 2.75rem;
        height: 2.75rem;
        font-size: 1.125rem;
    }
}

.report-hero__text {
    min-width: 0;
}

.report-hero__title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem 0.75rem;
}

.report-hero__title {
    margin: 0;
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--c-text);
    // 只在空白處換行（姓名與「學員學習報告」不拆開），放不下時才任意斷開
    word-break: keep-all;
    overflow-wrap: anywhere;

    @media (max-width: 640px) {
        font-size: 1.125rem;
    }
}

.report-hero__course {
    display: inline-block;
    max-width: 100%;
    padding: 0.125rem 0.625rem;
    border: 1px solid rgba(var(--c-info-rgb), 0.3);
    border-radius: var(--r-sm);
    background: var(--c-info-light);
    color: var(--c-info);
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.6;
    // 班級名稱在「-」等標點處換行，放不下時才任意斷開
    word-break: keep-all;
    overflow-wrap: anywhere;
}

.report-hero__desc {
    margin: 0.375rem 0 0;
    font-size: 0.875rem;
    line-height: 1.6;
    color: var(--c-text-2);
    text-wrap: pretty;
}

// 小卡：< 640px 每列一張；640–1023px 每列兩張；≥ 1024px 在右側 2×2，夠寬時四張一列
.report-stats {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;

    @media (min-width: 640px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (min-width: 1536px) {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

.report-stat {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    padding: 0.75rem 1rem;
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    background: var(--c-bg);
    text-align: left;

    &--primary .report-stat__icon {
        background: rgba(var(--c-primary-rgb), 0.08);
        color: var(--c-primary);
    }

    &--info .report-stat__icon {
        background: var(--c-info-light);
        color: var(--c-info);
    }

    &--success .report-stat__icon {
        background: var(--c-success-light);
        color: var(--c-success);
    }
}

.report-stat__icon {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--r-md);

    i {
        font-size: 1.125rem;
    }
}

.report-stat__body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 0.125rem;

    @media (min-width: 1024px) {
        white-space: nowrap;
    }
}

.report-stat__label {
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.4;
    color: var(--c-text-2);
}

.report-stat__value {
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1.2;
    color: var(--c-text);
    font-variant-numeric: tabular-nums;
}

.report-stat__unit {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--c-text-2);
}

// 列印卡：可點擊的小卡
.report-print {
    background: var(--c-surface);
    border-color: var(--c-border-strong);
    color: var(--c-text);
    cursor: pointer;
    transition: var(--tr-fast);

    .report-stat__icon {
        background: rgba(var(--c-primary-rgb), 0.08);
        color: var(--c-primary);
    }

    &:hover {
        border-color: var(--c-primary);
        box-shadow: var(--sh-sm);
    }

    &:focus-visible {
        outline: 2px solid var(--c-primary);
        outline-offset: 2px;
    }
}

.report-print__title {
    font-size: 0.9375rem;
    font-weight: 700;
    line-height: 1.4;
    color: var(--c-text);
}

// ===== 分頁列 =====
.report-tabs {
    @include report-surface;
    display: flex;
    overflow: hidden;
}

.report-tab {
    flex: 1 1 0;
    min-width: 0;
    padding: 0.875rem 0.5rem 0.75rem;
    border-bottom: 3px solid transparent;
    color: var(--c-text-2);
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.5;
    white-space: nowrap;
    text-align: center;
    cursor: pointer;
    transition: var(--tr-fast);

    &:hover {
        background: var(--c-bg);
        color: var(--c-text);
    }

    &.is-active {
        border-bottom-color: var(--c-primary);
        color: var(--c-text);
        font-weight: 700;
    }

    &:focus-visible {
        outline: 2px solid var(--c-primary);
        outline-offset: -2px;
    }

    @media (max-width: 640px) {
        padding: 0.75rem 0.25rem 0.625rem;
        font-size: 0.875rem;
    }
}

// ===== 面板與卡片 =====
.report-panel {
    border-radius: var(--r-lg);

    &:focus-visible {
        outline: 2px solid var(--c-primary);
        outline-offset: 2px;
    }
}

.report-card {
    @include report-surface;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
}

.report-card__header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--c-border);
    background: var(--c-primary-xl);

    @media (max-width: 640px) {
        padding: 0.875rem 1rem;
    }
}

.report-card__title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 700;
    line-height: 1.4;
    color: var(--c-text);

    i {
        color: var(--c-primary);
        font-size: 1rem;
    }

    @media (max-width: 640px) {
        font-size: 1rem;
    }
}

.report-card__chip {
    padding: 0.125rem 0.75rem;
    border-radius: var(--r-pill);
    background: var(--c-info-light);
    color: var(--c-info);
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.6;
    white-space: nowrap;
}

.report-card__body {
    flex: 1;
    padding: 1.25rem;

    @media (max-width: 640px) {
        padding: 1rem;
    }
}

// 診斷分析：學習洞察
.insight-cards {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.insight-card {
    padding: 0.875rem 1rem;
    border: 1px solid;
    border-left-width: 4px;
    border-radius: var(--r-md);

    &.success {
        background: var(--c-success-xl);
        border-color: rgba(var(--c-success-rgb), 0.3);
        border-left-color: var(--c-success);

        .insight-header {
            color: var(--c-success);
        }
    }

    &.warning {
        background: var(--c-warning-xl);
        border-color: rgba(var(--c-warning-rgb), 0.3);
        border-left-color: var(--c-warning);

        .insight-header {
            color: var(--c-warning-dark);
        }
    }

    &.danger {
        background: var(--c-danger-xl);
        border-color: rgba(var(--c-danger-rgb), 0.3);
        border-left-color: var(--c-danger);

        .insight-header {
            color: var(--c-danger);
        }
    }

    .insight-header {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        margin-bottom: 0.375rem;
        font-size: 0.9375rem;
        font-weight: 700;

        i {
            font-size: 0.9375rem;
        }
    }

    .insight-text {
        margin: 0;
        font-size: 0.9375rem;
        line-height: 1.75;
        color: var(--c-text);
        overflow-wrap: anywhere;
    }
}

.no-insights {
    padding: 2rem;
    border: 1px dashed var(--c-border);
    border-radius: var(--r-md);
    background: var(--c-bg);
    text-align: center;

    p {
        margin: 0;
        font-size: 0.875rem;
        color: var(--c-text-2);
        text-wrap: balance;
    }

    @media (max-width: 640px) {
        padding: 1.5rem 1rem;
    }
}

// 學習診斷：格線放得下兩個 ≥ 512px 的欄（雷達圖容器 ≥ 470px，半徑達上限）時兩欄，否則單欄；列印（A4 直、橫）都是單欄
// 512 = 雷達圖半徑達上限時的容器寬度 + 卡片邊框與內距 42px；改 .radar-chart 高度、圖表選項或卡片內距時要重算
.learning-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 512px), 1fr));
    gap: 1.25rem;

    @media (max-width: 640px) {
        gap: 1rem;
    }
}

.radar-chart {
    position: relative;
    height: 420px;

    :deep(.p-chart) {
        width: 100%;
        height: 100%;
    }

    @media (max-width: 640px) {
        height: 300px;
    }
}

.coming-soon {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 12rem;
    text-align: center;
}

.coming-soon__icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 3.5rem;
    height: 3.5rem;
    margin-bottom: 0.25rem;
    border-radius: 50%;
    background: var(--c-bg-deep);
    color: var(--c-text-2);

    i {
        font-size: 1.5rem;
    }
}

.coming-soon__title {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 700;
    color: var(--c-text);
}

.coming-soon__desc {
    max-width: 24rem;
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.7;
    color: var(--c-text-2);
    text-wrap: balance;
}

// 差距分析：PR 值表
.pr-total {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.pr-total__label {
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--c-text-2);
}

.pr-total__badge {
    padding: 0.25rem 0.875rem;
    border: 1px solid rgba(var(--c-info-rgb), 0.4);
    border-radius: var(--r-md);
    background: var(--c-info-light);
    color: var(--c-info);
    font-size: 1.125rem;
    font-weight: 700;
    line-height: 1.4;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.pr-table-wrap {
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    overflow: hidden;
}

.pr-table {
    width: 100%;
    border-collapse: collapse;

    th,
    td {
        padding: 0.875rem 1.25rem;
        text-align: left;
        line-height: 1.5;

        @media (max-width: 640px) {
            padding: 0.75rem 1rem;
        }
    }

    // PR 值欄
    th:last-child,
    td:last-child {
        width: 30%;
        text-align: center;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;

        @media (max-width: 640px) {
            width: auto;
            text-align: right;
        }
    }

    th {
        background: var(--c-primary);
        color: var(--c-text-inverse);
        font-size: 0.9375rem;
        font-weight: 700;
    }

    td {
        border-top: 1px solid var(--c-border-light);
        color: var(--c-text);
        font-size: 1rem;
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    tbody tr:hover td {
        background: var(--c-bg);
    }
}

// ===== 列印：不印列印卡與分頁列；其他面板已由 v-show 隱藏 =====
// 卡片可以跨頁（整張不跨頁會讓高卡片被推到下一頁，留下近乎空白的頁面），
// 但單張洞察卡、表格列與雷達圖不跨頁
@media print {
    .diagnosis-tab {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }

    .report-print,
    .report-tabs {
        display: none;
    }

    .report-hero {
        box-shadow: none;
        break-inside: avoid;
    }

    .report-card {
        box-shadow: none;
        // 卡片為 flex column 時，Chromium 的分頁切割會丟失不可斷開的內容（「即將推出」區塊在 PDF 中消失）；
        // 列印為單欄，本文不需要 flex: 1，改回 block 即可
        display: block;
    }

    .learning-grid {
        // 列印一律單欄：橫式 A4 無邊界時寬度可能放得下兩個 512px 的欄
        grid-template-columns: minmax(0, 1fr);
    }

    .report-card__header {
        break-after: avoid;
    }

    .insight-card,
    .pr-table tr,
    .radar-chart,
    .coming-soon {
        break-inside: avoid;
    }

    .radar-chart :deep(canvas) {
        // 畫布在子元件 Chart 內，需用 :deep；Chart.js 在畫布上設了 inline 寬高，所以要 !important
        max-width: 100% !important;
        height: auto !important;
        margin: 0 auto;
    }

    .report-stats {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}
</style>
