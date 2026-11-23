<template>
  <div :class="['player-page', { 'fake-fullscreen-mode': isFakeFullscreen }]">
    <!-- 全頁載入中（首次進入頁面） -->
    <div v-if="pageLoading" class="loading-state">
      <ProgressSpinner />
    </div>
    <!-- 全頁錯誤 -->
    <div v-else-if="pageError" class="error-state">
      <Message severity="warn">{{ pageError }}</Message>
    </div>
    <!-- 查無影片（空列表） -->
    <div v-else-if="siblingCourses.length === 0" class="error-state">
      <Message severity="warn">此科目目前暫無影片</Message>
    </div>
    <!-- 主要播放頁面 -->
    <div v-else :class="['player-page', { 'is-theater': isTheaterMode }]">
      <div :class="['player-layout', { 'theater-mode': isTheaterMode }]">
        <div class="main-content">
          <!-- 正在播放提示 bar -->
          <div class="now-playing-bar">
            <div class="pulse-container">
              <span class="pulse-dot" />
              <span class="pulse-ring" />
            </div>
            <span class="label">正在播放：</span>
            <span class="title">{{ activeVideoTitle }}</span>
          </div>

          <!-- 影片播放器區域（含 Loading 遮罩） -->
          <div class="video-player-wrapper">
            <div v-if="videoLoading" class="video-loading-overlay">
              <ProgressSpinner />
              <span class="loading-text">載入影片中...</span>
            </div>
            <Transition name="quality-fade">
              <div v-if="qualitySwitching || videoUnavailable" class="quality-switching-overlay">
                <div v-if="qualitySwitching" class="quality-switching-spinner" />
                <span class="quality-switching-text">{{ videoUnavailable ? '請重新整理' : '畫質切換中...' }}</span>
              </div>
            </Transition>
            <BaseVideoPlayer :key="playerKey" ref="videoPlayerRef" :src="videoPlayUrl" :video-code="activeVideoFile"
              :cour-name="activeVideoTitle" :course-seq="courseseq" :is-theater-mode="isTheaterMode"
              :is-fake-fullscreen="isFakeFullscreen" :active-subtitle="activeSubtitleText"
              :initial-quality="selectedQuality" :resume-state="qualityResumeState"
              :link-expires-at="linkExpiresAt" :refresh-link="refreshPlayLink"
              @link-removed="qualitySwitching = false"
              :watermark-text="authStore.user?.check || authStore.user?.name || '學員預覽'" @timeupdate="handleTimeUpdate"
              @ended="handleEnded" @loadedmetadata="handleLoadedMetadata" @toggle-theater="toggleTheaterMode"
              @open-drawer="openDrawer" @toggle-fake-fullscreen="toggleFakeFullscreen"
              @exit-fake-fullscreen="isFakeFullscreen = false" @quality-change="handleQualityChange"
              @play-error="handlePlayError" />
          </div>

          <!-- AI 問答區塊 -->
          <div class="ai-ask-banner">
            <div class="ai-ask-info">
              <div class="ai-ask-text">
                <span class="ai-ask-title">AI 助教</span>
                <span class="ai-ask-desc">針對本課程提問，AI 助教即時解答</span>
              </div>
            </div>
            <Button label="發問" severity="warn" rounded class="ai-ask-btn" @click="isAiChatOpen = true" />
          </div>

          <!-- 內容 Tabs - 劇院模式時隱藏 -->
          <div v-if="!isTheaterMode" class="content-tabs">
            <Tabs value="0">
              <TabList>
                <Tab value="0">課程大綱</Tab>
                <Tab value="1">隨堂測驗</Tab>
                <Tab value="2">電子筆記</Tab>
                <Tab value="3">搭配教材與課程說明</Tab>
                <Tab value="4">字幕小幫手</Tab>
              </TabList>
              <TabPanels>
                <TabPanel value="0">
                  <CourseOutline :video-name="activeVideoFile" />
                </TabPanel>
                <TabPanel value="1">
                  <QuizPlayer :video-name="activeVideoFile" :subject-string="subjectstring" :course-seq="courseseq"
                    :cour-name="activeVideoTitle" />
                </TabPanel>
                <TabPanel value="2">
                  <NoteTaker :subject-string="subjectstring" :course-seq="courseseq" :video-name="activeVideoFile"
                    :current-time="currentTime" @jump="handleJumpTime" />
                </TabPanel>
                <TabPanel value="3">
                  <CourseDescription :video-name="activeVideoFile" />
                </TabPanel>
                <TabPanel value="4">
                  <SubtitleHelper :current-time="currentTime" @jump="handleJumpTime" />
                </TabPanel>
              </TabPanels>
            </Tabs>
          </div>
        </div>

        <div v-show="!isTheaterMode" :class="['sidebar', { 'sidebar-locked': videoLoading }]">
          <CourseStructure :videos="siblingCourses" :active-video-file="activeVideoFile" :class-id="courseseq"
            :course-title="courseTitle" :total-duration="totalDurationText" :global-progress="computedGlobalProgress"
            :favorite-ids="favoriteIds" :loading="isFavoriteLoading" @navigate="handleVideoSwitch"
            @toggle-favorite="toggleFavorite" />
        </div>
      </div>

      <!-- 行動版課程列表 Drawer -->
      <Drawer v-model:visible="isDrawerVisible" header="課程內容" position="right" class="course-drawer">
        <CourseStructure :videos="siblingCourses" :active-video-file="activeVideoFile" :class-id="courseseq"
          :course-title="courseTitle" :total-duration="totalDurationText" :global-progress="computedGlobalProgress"
          :favorite-ids="favoriteIds" :loading="isFavoriteLoading" @navigate="handleVideoSwitch"
          @toggle-favorite="toggleFavorite" />
      </Drawer>

      <!-- AI 助教彈窗 -->
      <AiAssistantModal :visible="isAiChatOpen" :video-name="activeVideoFile" :course-seq="courseseq"
        @close="isAiChatOpen = false" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ApiVideoItem, ApiVideoListResponse, ApiGenLinkResponse, ApiPlayUrlResponse } from '~/types'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'
import CourseStructure from '~/components/player/CourseStructure.vue'
import NoteTaker from '~/components/player/NoteTaker.vue'
import QuizPlayer from '~/components/player/QuizPlayer.vue'
import SubtitleHelper from '~/components/player/SubtitleHelper.vue'
import CourseDescription from '~/components/player/CourseDescription.vue'
import CourseOutline from '~/components/player/CourseOutline.vue'
import AiAssistantModal from '~/components/player/AiAssistantModal.vue'
import { useFavoriteCache } from '~/composables/useFavoriteCache'
import { useProgressCache } from '~/composables/useProgressCache'
import { useVideoDuration } from '~/composables/useVideoDuration'
import {
  calculateWatchProgress as calculateProgress,
  formatTotalDuration,
  isDurationMismatch,
  playerDurationToSeconds,
  progressDenominatorSec,
  resolveVideoDurationSec,
  totalLengthForSave,
} from '~/utils/videoDuration'
import axios from 'axios'
import { API_TIMEOUT, withNetworkRetry } from '~/utils/apiPolicy'
import { playLinkExpiresAt } from '~/utils/playLink'
import { clearKeySupported } from '~/utils/clearKey'
import { hlsEngine } from '~/utils/hlsEngine'
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import { useCourseStore, isSubjectExpired } from '~/stores/course'

definePageMeta({
  middleware: 'auth'
})

const route = useRoute()
const router = useRouter()
const toast = useToast()
const backendApi = useBackendApi()
const authStore = useAuthStore()
const courseStore = useCourseStore()
const isSaving = ref(false)

// 從路由取得參數
const courseseq = computed(() => route.params.classId as string) // 班級選課序
const subjectstring = computed(() => route.params.id as string) // 科目代碼

// 狀態管理
const siblingCourses = ref<ApiVideoItem[]>([])
const activeVideoFile = ref('')
const videoPlayUrl = ref('')
const videoPlayUrlHD = ref('') // HD 畫質播放網址
const videoPlayUrlSD = ref('') // SD 畫質播放網址
const linkExpiresAt = ref<number | null>(null) // 目前連結在裝置時鐘上的到期時間（毫秒）
const playerKey = ref(0) // 換課、換畫質時改變以重建播放器；只換連結時不變，沿用同一個 video 元素
let playerVideoFile = '' // 播放器正在播的影片；換課失敗時與 activeVideoFile 不同
const selectedQuality = ref<'HD' | 'SD'>('HD') // 使用者選擇的畫質
const hasTriedFallback = ref(false) // 防止畫質 fallback 無窮迴圈
const courseTitle = ref('') // 課程科目名稱
const pageLoading = ref(true)
const pageError = ref('')
const videoLoading = ref(false)
const qualitySwitching = ref(false) // 畫質切換中的 loading 狀態
const qualityResumeState = ref<{ time: number, playing: boolean } | null>(null) // 畫質切換時暫存的進度與播放狀態，交給新播放器接續
const videoUnavailable = ref(false) // 所有畫質來源皆無法播放 / 未上架狀態
const currentTime = ref(0)
const playerDurationSec = ref(0) // 播放器載入影片後回報的長度（秒）；只當作「已載入」的訊號與備案長度
const videoPlayerRef = ref<any>(null)
const lastSaveTimestamp = ref(Date.now())
const SAVE_INTERVAL = 5 * 60 * 1000 // 5 分鐘 (毫秒)

// 上次成功儲存狀態快照
const lastSavedState = ref<{
  videoFile: string
  nowLength: number
  timestamp: number
}>({
  videoFile: '',
  nowLength: -1,
  timestamp: 0,
})

const MIN_SAVE_TIME_GAP = 5 * 1000 // 5 秒內不重複儲存 (毫秒)
const MIN_SAVE_GAP_SECONDS = 2 // 進度差異小於 2 秒不重複儲存
const isSwitchingVideo = ref(false) // 側邊欄切換課堂防連點鎖

// 字幕功能
const { loadSubtitles, getActiveSubtitleText } = useSubtitles()
const activeSubtitleText = computed(() => getActiveSubtitleText(currentTime.value))

// 劇院模式與行動版 Drawer 狀態
const isTheaterMode = useState('theater-mode', () => false)
const isDrawerVisible = ref(false)
const isAiChatOpen = ref(false)
const isFakeFullscreen = ref(false)
const favoriteIds = ref<string[]>([])
const isFavoriteLoading = ref(false)
const favoriteCache = useFavoriteCache()
const progressCache = useProgressCache()

// 收藏快取於背景同步完成後，重新讀取此科目的收藏狀態
watch(() => favoriteCache.isSyncing.value, (syncing: boolean, wasSyncing: boolean) => {
  if (wasSyncing && !syncing) {
    favoriteIds.value = favoriteCache.getFavoriteVideoNames(
      subjectstring.value,
      Number(courseseq.value),
    )
  }
})

const activeVideoTitle = computed(() => {
  const video = siblingCourses.value.find((c: ApiVideoItem) => c.VideoFile === activeVideoFile.value)
  return video?.CourName || '載入中...'
})

const totalDurationText = computed(() =>
  formatTotalDuration(siblingCourses.value.reduce((sum: number, c: ApiVideoItem) => sum + (c.durationSec ?? 0), 0)),
)

const computedGlobalProgress = computed(() => {
  if (siblingCourses.value.length === 0) return 0
  const sumProgress = siblingCourses.value.reduce((sum: number, v: ApiVideoItem) => sum + (v.progress || 0), 0)
  return Math.round(sumProgress / siblingCourses.value.length)
})

// 依進度快取重算目前課程清單的進度；分母以影片長度優先，沒有才用播放紀錄的 total_length
const refreshProgress = () => {
  siblingCourses.value.forEach((v: ApiVideoItem) => {
    const cacheRecord = progressCache.getVideoProgress(Number(courseseq.value), v.VideoFile)
    if (cacheRecord) {
      v.progress = calculateProgress(cacheRecord.now_length, progressDenominatorSec(v.durationSec, cacheRecord.total_length))
    }
  })
}

// 監視進度快取，自動套用到目前的課程清單（即時進度更新使用暫存計算）
watch(() => progressCache.progressData.value, refreshProgress, { deep: true, immediate: true })

// 影片長度（秒）：API 為主，播放器 duration() 為備案
const { fetchVideoDurations } = useVideoDuration()
const apiDurationMap = new Map<string, number>() // 影片編碼 → API 回傳的長度
const playerDurationMap = new Map<string, number>() // 影片編碼 → 播放器回報的長度
let durationsSettled = false // API 已回應（不論成功或失敗）；之前尚無播放器長度的影片，長度顯示為空白
let durationRequestKey = '' // 目前這門課的長度請求；回應回來時若已換課就丟棄

// API 與播放器長度差距過大時記警告（資料庫長度可能沒跟著重新轉檔更新）；不論哪一方先回來都要檢查
const warnIfDurationMismatch = (videoFile: string) => {
  const apiSec = apiDurationMap.get(videoFile)
  const playerSec = playerDurationMap.get(videoFile)
  if (isDurationMismatch(apiSec, playerSec)) {
    console.warn(`影片長度不一致，改用播放器長度: ${videoFile} API=${apiSec}秒, 播放器=${playerSec}秒`)
  }
}

// 把兩種來源合併成每支影片的 durationSec，並重算進度
const applyDurations = () => {
  siblingCourses.value.forEach((v: ApiVideoItem) => {
    const playerSec = playerDurationMap.get(v.VideoFile)
    v.durationSec = !durationsSettled && !playerSec
      ? undefined
      : resolveVideoDurationSec(apiDurationMap.get(v.VideoFile), playerSec)
  })
  refreshProgress()
}

// 背景取得這門課所有影片的長度，不阻擋播放
const loadVideoDurations = async (videoFiles: string[]) => {
  const requestKey = `${courseseq.value}|${subjectstring.value}`
  durationRequestKey = requestKey
  let fetched = new Map<string, number>()
  try {
    fetched = await fetchVideoDurations(videoFiles)
  } catch (err) {
    console.warn('取得影片長度失敗，改用播放器長度:', err)
  }
  if (durationRequestKey !== requestKey) return
  fetched.forEach((seconds, code) => apiDurationMap.set(code, seconds))
  durationsSettled = true
  playerDurationMap.forEach((_seconds, videoFile) => warnIfDurationMismatch(videoFile))
  applyDurations()
}

const requestURL = useRequestURL()

/**
 * 取得當前站點資訊
 * 優先從當前網域 (hostname) 解析站號與品牌，避免 authStore 狀態未就緒時錯誤退回第 1 站
 */
const currentSiteId = computed(() => {
  const hostname = requestURL.hostname
  const hostnamePrefix = hostname.split('.')[0] ?? ''
  const shardMatch = hostnamePrefix.match(/^(superbox|easylearn)(10|[1-9])$/)
  return shardMatch ? shardMatch[2] : String(authStore.assignedSiteId || 1)
})

const currentBrand = computed(() => {
  const hostname = requestURL.hostname
  const hostnamePrefix = hostname.split('.')[0] ?? ''
  const shardMatch = hostnamePrefix.match(/^(superbox|easylearn)(10|[1-9])$/)
  return (shardMatch ? shardMatch[1] : authStore.website) || 'superbox'
})

/**
 * 組合當前分站網域
 * 依據當前子網域站別與品牌組合，確保與所在分站 100% 一致
 */
const currentSiteDomain = computed(() => {
  const siteId = currentSiteId.value
  const brand = currentBrand.value

  if (import.meta.dev && import.meta.client) {
    const portStr = requestURL.port ? `:${requestURL.port}` : ''
    const protocol = requestURL.protocol || 'http:'
    return `${protocol}//${brand}${siteId}.localhost${portStr}`
  }
  return `https://${brand}${siteId}.aivod.com.tw`
})

/**
 * 取得影片列表 (video-list API)
 * 回傳 null 表示 ERP 沒有這個科目的影片（error_code 3，畫面顯示「尚未開課」）。
 * 後端原本用 502 回 error_code 3，之後改成 200；兩種都要認得，前端才能比後端先上線。
 */
const fetchVideoList = async (): Promise<ApiVideoItem[] | null> => { // 須改在 pinia 管理
  const studentpid = authStore.user?.studentpid
  if (!studentpid) {
    throw new Error('無法取得帳號資訊，請重新登入')
  }

  let data: ApiVideoListResponse
  try {
    const response = await withNetworkRetry(() =>
      backendApi.post<ApiVideoListResponse>(
        '/video-list',
        {
          studentpid,
          courseseq: courseseq.value,
          subjectstring: subjectstring.value,
        },
        { timeout: API_TIMEOUT.critical },
      ),
    )
    data = response.data
  } catch (error: any) {
    if (error?.response?.data?.error_code === 3) return null
    throw error
  }

  if (data.error_code === 3) return null
  if (data.error_code !== 0) {
    throw new Error(data.message || '取得影片列表失敗')
  }

  return data.VideoS?.Video || []
}

/**
 * 二階段取得影片播放網址 (HD + SD)
 * 第一階段：gen-link → 取得 gen_path
 * 第二階段：當前網域 + gen_path → 取得 play_url (HD) 與 play_url_sd (SD)
 * 回傳 { hd, sd } 兩組完整播放路徑；若 API 未提供該畫質則為空字串
 * expiresAt 是這批連結在裝置時鐘上的到期時間
 * quiet 時 404 不顯示提示，由呼叫端處理
 */
const fetchVideoPlayUrl = async (
  videoFile: string,
  { quiet = false }: { quiet?: boolean } = {},
): Promise<{ hd: string; sd: string; expiresAt: number | null }> => {
  const siteId = currentSiteId.value

  // 第一階段：取得 gen_path
  let genPath = ''
  try {
    const response = await withNetworkRetry(() =>
      backendApi.post<ApiGenLinkResponse>(
        '/vod/gen-link',
        {
          file: videoFile,
          site_id: siteId,
        },
        { timeout: API_TIMEOUT.critical },
      ),
    )

    const data = response.data
    // 優先處理 API 回傳的邏輯錯誤
    if (data.error_code !== 0 || !data.gen_path) {
      throw new Error(data.message || '產生播放連結失敗')
    }
    genPath = data.gen_path || ''
  } catch (error: any) {
    // 處理 HTTP 網路錯誤 (例如 404)
    if (error.response?.status === 404 && !quiet) {
      const errorCode = error.response?.data?.error_code
      toast.add({
        severity: 'warn',
        summary: '提示',
        detail: '影片可能未上架，請稍後再試',
        life: 3000,
      })
      // error_code 5 表示影片未上架，標記讓呼叫端可回滾狀態
      if (errorCode === 5) {
        error.genLinkNotFound = true
      }
    }
    throw error
  }

  // 第二階段：取得實際播放位址（不帶 Authorization，僅靠 URL 金鑰驗證）
  // 瀏覽器能播 ClearKey 時才要 DASH；伺服器只對要 DASH 的 Windows 桌機給 DASH
  // hls 告訴伺服器播 HLS 用哪一種播放器，Windows、iPhone 與 iPad 以外的裝置靠它決定拿哪一種切片
  const engine = hlsEngine()
  const hints = [
    ...((await clearKeySupported()) ? ['dash=1'] : []),
    ...(engine ? [`hls=${engine}`] : []),
  ]
  const playUrlPath = hints.length
    ? `${genPath}${genPath.includes('?') ? '&' : '?'}${hints.join('&')}`
    : genPath
  const playUrlRes = await withNetworkRetry(() =>
    axios.get<ApiPlayUrlResponse>(`${currentSiteDomain.value}${playUrlPath}`, {
      timeout: API_TIMEOUT.critical,
    }),
  )

  if (playUrlRes.data.error_code !== 0 || !playUrlRes.data.play_url) {
    throw new Error(playUrlRes.data.message || '取得播放位址失敗')
  }

  // 組合最終播放路徑 (HD 與 SD)
  const hdUrl = playUrlRes.data.play_url
    ? `${currentSiteDomain.value}${playUrlRes.data.play_url}`
    : ''
  const sdUrl = playUrlRes.data.play_url_sd
    ? `${currentSiteDomain.value}${playUrlRes.data.play_url_sd}`
    : ''

  const serverDate = playUrlRes.headers?.date as string | undefined
  return {
    hd: hdUrl,
    sd: sdUrl,
    expiresAt: playLinkExpiresAt(playUrlRes.data.play_url, serverDate, Date.now()),
  }
}

// 換課或換畫質：重建播放器並載入新網址
const rebuildPlayer = (url: string) => {
  videoPlayUrl.value = url
  playerKey.value++
}

/**
 * 換新目前影片的播放連結，由播放器在連結快到期或閒置太久時呼叫
 * 只換網址、不重建播放器；失敗時把錯誤交給播放器，由它決定重試或提示學員
 */
const refreshPlayLink = async () => {
  if (isSwitchingVideo.value) return
  if (!playerVideoFile) throw new Error('播放器沒有影片，無法換連結')

  const keyBefore = playerKey.value
  const urls = await fetchVideoPlayUrl(playerVideoFile, { quiet: true })
  // 等待期間換了課或畫質：播放器已重建，這批連結不再適用
  if (isSwitchingVideo.value || playerKey.value !== keyBefore) return

  videoPlayUrlHD.value = urls.hd
  videoPlayUrlSD.value = urls.sd
  linkExpiresAt.value = urls.expiresAt
  videoPlayUrl.value = resolvePlayUrl(urls.hd, urls.sd, selectedQuality.value)
}

/**
 * 根據使用者選擇的畫質解析實際播放網址
 * 預設使用 HD (play_url)；若選擇 SD 則使用 play_url_sd
 * 若所選畫質無對應來源，則自動切換至另一畫質並以 Toast 提示
 */
const resolvePlayUrl = (hd: string, sd: string, preferQuality: 'HD' | 'SD'): string => {
  if (preferQuality === 'HD') {
    if (hd) return hd
    // HD 不存在，自動降級 SD
    if (sd) {
      selectedQuality.value = 'SD'
      toast.add({
        severity: 'info',
        summary: '畫質切換',
        detail: '暫未提供 HD 畫質，已為您自動切換 SD',
        life: 3000,
      })
      return sd
    }
  } else {
    // 使用者選擇 SD
    if (sd) return sd
    // SD 不存在，自動升級 HD
    if (hd) {
      selectedQuality.value = 'HD'
      toast.add({
        severity: 'info',
        summary: '畫質切換',
        detail: '尚未提供 SD 畫質，已為您自動切換 HD',
        life: 3000,
      })
      return hd
    }
  }

  // 兩者都不存在
  throw new Error('無可用的播放來源')
}

/**
 * 儲存播放紀錄 API
 */
const savePlayRecord = async () => {
  if (isSaving.value) return

  const activeVideo = siblingCourses.value.find((c: ApiVideoItem) => c.VideoFile === activeVideoFile.value)
  if (!activeVideo) return
  if (Number(Math.floor(currentTime.value)) <= 0) return

  // 長度未知時至少傳 1 給後端；學員專區與課程頁都把 total_length <= 1 視為長度未知（進度 0%）
  const totalLen = totalLengthForSave(activeVideo.durationSec)
  const nowLen = Number(Math.floor(currentTime.value))

  // 🛡️ 防重複儲存過濾
  const isSameVideo = lastSavedState.value.videoFile === activeVideo.VideoFile
  const timeSinceLastSave = Date.now() - lastSavedState.value.timestamp
  const isTooFrequent = timeSinceLastSave <= MIN_SAVE_TIME_GAP
  const isProgressUnchanged = Math.abs(nowLen - lastSavedState.value.nowLength) < MIN_SAVE_GAP_SECONDS

  if (isSameVideo && (isTooFrequent || isProgressUnchanged)) {
    return
  }

  // 同步更新本地端進度百分比，以便 CourseStructure.vue 即時顯示最新進度與打勾狀態
  activeVideo.progress = calculateProgress(nowLen, totalLen)

  isSaving.value = true
  try {
    await backendApi.post('/play-record/save', {
      subject_string: subjectstring.value,
      course_seq: Number(courseseq.value),
      video_name: activeVideo.VideoFile,
      course_name: activeVideo.CourName,
      total_length: totalLen,
      now_length: nowLen // 目前播放秒數
    })
    const nowTimestamp = Date.now()
    lastSaveTimestamp.value = nowTimestamp
    lastSavedState.value = {
      videoFile: activeVideo.VideoFile,
      nowLength: nowLen,
      timestamp: nowTimestamp
    }

    // 同步更新本地快取，以便其他組件即時反應
    progressCache.updateVideoProgress(courseseq.value, activeVideo.VideoFile, totalLen, nowLen)

    console.log(`播放進度已儲存: ${nowLen}秒, 進度: ${activeVideo.progress}%`)
  } catch (err) {
    // 儲存失敗時仍更新時間戳，避免 timeupdate (~4次/秒) 持續重打 API
    lastSaveTimestamp.value = Date.now()
    console.error('儲存播放紀錄失敗:', err)
  } finally {
    isSaving.value = false
  }
}

/**
 * 初始化頁面：取得影片列表並載入第一支影片
 */
const initPage = async () => {
  pageLoading.value = true
  pageError.value = ''

  try {
    // 取得影片列表
    const videoItems = await fetchVideoList()
    if (videoItems === null) {
      pageError.value = '尚未開課'
      return
    }

    // 查無影片：Toast 提示並導回儀表板
    if (videoItems.length === 0) {
      toast.add({
        severity: 'warn',
        summary: '提示',
        detail: '此科目目前暫無影片',
        life: 3000,
      })
      setTimeout(() => navigateTo('/myCourses'), 2000)
      pageLoading.value = false
      return
    }

    // 將 API 返回的 CourName 中的分號取代為空白
    videoItems.forEach((v: ApiVideoItem) => {
      if (v.CourName) {
        v.CourName = v.CourName.replace(/;/g, ' ')
      }
    })

    // 科目標題（僅取科目與老師）
    const firstVideo = videoItems[0]
    if (firstVideo && firstVideo.CourName) {
      const parts = firstVideo.CourName.split(' ')
      courseTitle.value = parts.slice(0, 2).join(' ')
    } else {
      courseTitle.value = '課程目錄'
    }

    // 將 API 資料轉換為 Course[] 格式，並配對快取進度
    // 影片長度（durationSec）要等影片長度 API 回應，先以 undefined 表示尚未取得
    apiDurationMap.clear()
    playerDurationMap.clear()
    durationsSettled = false
    siblingCourses.value = videoItems.map((v: ApiVideoItem) => {
      const cacheRecord = progressCache.getVideoProgress(Number(courseseq.value), v.VideoFile)
      const progress = cacheRecord
        ? calculateProgress(cacheRecord.now_length, progressDenominatorSec(undefined, cacheRecord.total_length))
        : 0

      return {
        CourID: v.CourID, // 課堂 id
        CourName: v.CourName, // 課程中文(課堂名稱)
        VideoFile: v.VideoFile, // 影片編碼
        VideoLength: v.VideoLength, // video-list 原始值（分），不當作長度來源
        VideoPoints: v.VideoPoints,
        progress: progress,
        durationSec: undefined,
      }
    })

    // 背景取得影片長度（不 await，不阻擋播放）
    loadVideoDurations(videoItems.map((v: ApiVideoItem) => v.VideoFile))

    // 從收藏快取中取得此科目+選課序下已收藏的影片
    favoriteIds.value = favoriteCache.getFavoriteVideoNames(
      subjectstring.value,
      Number(courseseq.value)
    )

    // 取得目標影片編碼：優先讀取 URL v 參數，若無則讀取 Pinia 紀錄
    const queryV = route.query.v as string
    let targetVideo = ''

    if (queryV && videoItems.some((v: ApiVideoItem) => v.VideoFile === queryV)) {
      targetVideo = queryV
      // 清除 URL 中的 v 參數
      const newQuery = { ...route.query }
      delete newQuery.v
      router.replace({ query: newQuery })
    } else {
      const storedVideo = courseStore.activeVideoFile
      if (storedVideo && videoItems.some((v: ApiVideoItem) => v.VideoFile === storedVideo)) {
        targetVideo = storedVideo
      } else {
        targetVideo = videoItems[0]!.VideoFile
      }
    }

    activeVideoFile.value = targetVideo
    courseStore.setActiveVideoFile(targetVideo)

    // 載入目標影片的播放網址（播放優先：只等待播放網址）
    videoLoading.value = true
    try {
      const urls = await fetchVideoPlayUrl(activeVideoFile.value)
      videoPlayUrlHD.value = urls.hd
      videoPlayUrlSD.value = urls.sd
      linkExpiresAt.value = urls.expiresAt
      qualityResumeState.value = null
      playerVideoFile = activeVideoFile.value
      rebuildPlayer(resolvePlayUrl(urls.hd, urls.sd, selectedQuality.value))

      // 播放網址取得成功後，才於背景載入字幕與播放進度，失敗時略過，不阻擋播放
      loadSubtitles(activeVideoFile.value)
      resumeFromProgressInBackground(activeVideoFile.value)
    } catch (err: any) {
      console.error('載入影片播放網址失敗:', err)
    } finally {
      videoLoading.value = false
    }

  } catch (e: any) {
    pageError.value = '無法載入影片列表'
    console.error('頁面初始化失敗:', e)
  } finally {
    pageLoading.value = false
  }
}

/**
 * 切換影片（側邊欄點擊）
 * 不改變網址，僅重新取得播放網址並更新播放器
 */
const handleVideoSwitch = async (videoFileId: string) => {
  if (videoFileId === activeVideoFile.value || isSwitchingVideo.value) return

  isSwitchingVideo.value = true
  try {
    // 切換影片前儲存目前進度
    await savePlayRecord()

    // 立即重置播放秒數與時長，避免換頁時殘留舊秒數污染新影片
    currentTime.value = 0
    playerDurationSec.value = 0

    // 保留前一支影片編碼，以便 API 失敗時可回滾
    const previousVideoFile = activeVideoFile.value

    activeVideoFile.value = videoFileId
    courseStore.setActiveVideoFile(videoFileId)
    hasTriedFallback.value = false
    qualityResumeState.value = null
    videoUnavailable.value = false
    qualitySwitching.value = false

    videoLoading.value = true
    isDrawerVisible.value = false

    try {
      const urls = await fetchVideoPlayUrl(videoFileId)
      videoPlayUrlHD.value = urls.hd
      videoPlayUrlSD.value = urls.sd
      linkExpiresAt.value = urls.expiresAt
      // 等待播放網址期間，舊播放器仍可能因切換畫質而寫入接續紀錄，或因播放失敗觸發自動切換；新課堂不得沿用
      qualityResumeState.value = null
      hasTriedFallback.value = false
      videoUnavailable.value = false
      playerVideoFile = videoFileId
      rebuildPlayer(resolvePlayUrl(urls.hd, urls.sd, selectedQuality.value))

      // 背景載入該影片的字幕，不阻擋播放
      loadSubtitles(videoFileId)

      const cacheRecord = progressCache.getVideoProgress(Number(courseseq.value), videoFileId)
      seekWhenReady(cacheRecord?.now_length || 0)
    } catch (err: any) {
      console.error('切換影片失敗:', err)
      if (err.genLinkNotFound) {
        activeVideoFile.value = previousVideoFile
        courseStore.setActiveVideoFile(previousVideoFile)
      }
    } finally {
      videoLoading.value = false
    }
  } finally {
    isSwitchingVideo.value = false
  }
}

const toggleTheaterMode = () => {
  isTheaterMode.value = !isTheaterMode.value
}

const toggleFavorite = async (videoFile: string) => {
  const isFavorited = favoriteIds.value.includes(videoFile)

  // Optimistic update：立即切換 UI 狀態
  if (isFavorited) {
    favoriteIds.value = favoriteIds.value.filter((fId: string) => fId !== videoFile)
  } else {
    favoriteIds.value.push(videoFile)
  }

  const endpoint = isFavorited ? '/favorite-list/remove' : '/favorite-list/save'

  isFavoriteLoading.value = true
  try {
    const response = await backendApi.post(endpoint, {
      subject_string: subjectstring.value,
      course_seq: Number(courseseq.value),
      video_name: videoFile
    })

    const data = response.data
    if (data.error_code !== 0) {
      throw new Error(data.message || '操作失敗')
    }

    // API 成功後，強制重新同步收藏快取（使用靜默模式，避免觸發全域 Loading 遮罩）
    await favoriteCache.forceRefresh(true)

    toast.add({
      severity: 'success',
      summary: '提示',
      detail: isFavorited ? '已取消收藏' : '已加入收藏',
      life: 2000
    })
  } catch (err: any) {
    // API 失敗，還原 UI 狀態
    if (isFavorited) {
      favoriteIds.value.push(videoFile)
    } else {
      favoriteIds.value = favoriteIds.value.filter((fId: string) => fId !== videoFile)
    }

    toast.add({
      severity: 'error',
      summary: '錯誤',
      detail: '收藏操作失敗，請稍後再試',
      life: 3000
    })
    console.error('收藏操作失敗:', err)
  } finally {
    isFavoriteLoading.value = false
  }
}

const openDrawer = () => {
  isDrawerVisible.value = true
}

/**
 * 處理畫質切換事件 (來自 BaseVideoPlayer 設定選單)
 * 切換時保留當前播放進度，並在無該畫質來源時自動 fallback
 */
const handleQualityChange = (quality: 'HD' | 'SD') => {
  if (quality === selectedQuality.value) return

  selectedQuality.value = quality
  hasTriedFallback.value = false // 手動切換時重置 fallback 狀態
  videoUnavailable.value = false

  // 連結已過舊就不能交給新播放器；換新時會依 selectedQuality 一併換畫質
  if (videoPlayerRef.value?.refreshIfStale?.()) return

  try {
    const newUrl = resolvePlayUrl(videoPlayUrlHD.value, videoPlayUrlSD.value, quality)
    if (newUrl !== videoPlayUrl.value) {
      qualitySwitching.value = true // 顯示切換中遮罩
      qualityResumeState.value = videoPlayerRef.value?.getPlaybackState?.() ?? null
      rebuildPlayer(newUrl)
    }
  } catch (err: any) {
    console.error('畫質切換失敗:', err)
    qualitySwitching.value = false
    videoUnavailable.value = true // 無可用播放來源時顯示未上架遮罩
    toast.add({
      severity: 'error',
      summary: '錯誤',
      detail: '無可用的播放來源',
      life: 3000,
    })
  }
}

/**
 * 處理播放失敗事件 (來自 BaseVideoPlayer)
 * 當當前畫質的影片無法播放時，自動嘗試切換到另一畫質
 * 使用 hasTriedFallback 防止無窮迴圈
 */
const handlePlayError = () => {
  // 已經嘗試過 fallback，不再重複切換（避免無窮迴圈）
  if (hasTriedFallback.value) {
    qualitySwitching.value = false
    videoUnavailable.value = true // 所有畫質均失敗，遮罩繼續顯示但停止 loading，文字為「影片未上架」
    toast.add({
      severity: 'warn',
      summary: '播放失敗',
      detail: '所有畫質來源皆無法播放，請重新整理再試。',
      life: 5000,
    })
    return
  }

  const alternateQuality: 'HD' | 'SD' = selectedQuality.value === 'HD' ? 'SD' : 'HD'
  const alternateUrl = alternateQuality === 'HD' ? videoPlayUrlHD.value : videoPlayUrlSD.value

  if (!alternateUrl) {
    qualitySwitching.value = false
    videoUnavailable.value = true // 無替代畫質，遮罩繼續顯示但停止 loading，文字為「影片未上架」
    toast.add({
      severity: 'error',
      summary: '播放失敗',
      detail: '當前影片無其他可用畫質，請稍後再試',
      life: 5000,
    })
    return
  }

  hasTriedFallback.value = true
  selectedQuality.value = alternateQuality
  videoUnavailable.value = false
  qualitySwitching.value = true // 顯示切換中遮罩
  qualityResumeState.value = videoPlayerRef.value?.getPlaybackState?.() ?? null
  rebuildPlayer(alternateUrl)

  toast.add({
    severity: 'warn',
    summary: '畫質自動切換',
    detail: `尚未提供 ${alternateQuality === 'HD' ? 'SD' : 'HD'} 畫質，已為您自動切換 ${alternateQuality}`,
    life: 3000,
  })
  console.warn(`播放失敗，自動從 ${alternateQuality === 'HD' ? 'SD' : 'HD'} 切換至 ${alternateQuality}`)
}

const toggleFakeFullscreen = () => {
  isFakeFullscreen.value = !isFakeFullscreen.value
}

const handleTimeUpdate = (time: number) => {
  currentTime.value = time

  // 每 5 分鐘自動儲存一次
  if (Date.now() - lastSaveTimestamp.value >= SAVE_INTERVAL) {
    savePlayRecord()
  }
}

const handleJumpTime = (time: number, pause = true) => {
  if (pause && videoPlayerRef.value?.pause) {
    videoPlayerRef.value.pause()
  }
  if (videoPlayerRef.value?.seek) {
    videoPlayerRef.value.seek(time)
  }
  // 立即更新目前時間，避免字幕顯示延遲或短暫顯示舊字幕
  currentTime.value = time
}

const handleEnded = () => {
  //影片播放結束
  savePlayRecord()
}

const handleLoadedMetadata = (durationInSeconds: number) => {
  playerDurationSec.value = durationInSeconds
  qualitySwitching.value = false // 新影片已載入，關閉畫質切換遮罩
  qualityResumeState.value = null // 新播放器已於建立時取走接續紀錄
  videoUnavailable.value = false // 載入成功，解除未上架狀態
  const activeVideo = siblingCourses.value.find((c: ApiVideoItem) => c.VideoFile === activeVideoFile.value)
  const playerSec = playerDurationToSeconds(durationInSeconds)
  if (activeVideo && playerSec > 0) {
    // 影片長度 API 與實際檔案差距過大時，resolveVideoDurationSec 會以播放器為準
    playerDurationMap.set(activeVideo.VideoFile, playerSec)
    warnIfDurationMismatch(activeVideo.VideoFile)
    applyDurations()
  }
}

// 監聽 Session 過期狀態，若過期則導向 myCourses
watch(() => authStore.isSessionExpired, (isExpired: any) => {
  if (isExpired) {
    navigateTo('/myCourses')
  }
}, { immediate: true })

let pendingSeekUnwatch: (() => void) | null = null
const seekWhenReady = (time: number, options: { pause?: boolean } = {}) => {
  // 如果影片已載入或載入中有總時長則跳轉


  // 如果有還在等待的舊監聽器，先取消它（避免多個影片同時觸發跳轉）
  if (pendingSeekUnwatch) {
    pendingSeekUnwatch()
    pendingSeekUnwatch = null
  }
  if (playerDurationSec.value > 0) {
    nextTick(() => handleJumpTime(time, options.pause ?? true))
    return
  }
  pendingSeekUnwatch = watch(playerDurationSec, (duration: any) => {
    if (duration > 0) {
      nextTick(() => handleJumpTime(time, options.pause ?? true))
      if (pendingSeekUnwatch) {
        pendingSeekUnwatch()
        pendingSeekUnwatch = null
      }
    }
  })
}

/**
 * 背景同步播放紀錄後，跳轉到上次觀看位置
 * - 網址帶有 ?t= 時不處理（由 onMounted 立即跳轉）
 * - 使用者已切換影片，或已觀看／跳轉超過 5 秒時不處理，避免打斷使用者
 * - 播放紀錄取得失敗時略過，從頭播放
 */
const RESUME_MAX_CURRENT_TIME = 5
const resumeFromProgressInBackground = async (videoFile: string) => {
  if (Number(route.query.t) > 0) return

  await progressCache.checkAndRefreshCache()

  if (activeVideoFile.value !== videoFile) return
  if (currentTime.value >= RESUME_MAX_CURRENT_TIME) return

  const record = progressCache.getVideoProgress(Number(courseseq.value), videoFile)
  if (record && record.now_length > 0) {
    seekWhenReady(record.now_length, { pause: false })
  }
}

// 頁面初始化
onMounted(async () => {
  // 課程過期檢查：過期科目直接導回課程列表，不發任何影片 API
  if (courseStore.courses.length === 0) {
    try {
      await courseStore.fetchCourses()
    } catch (e) {
      // 載入失敗視為無法判定，放行不擋
      console.warn('[CoursePage] 過期檢查前載入課程清單失敗:', e)
    }
  }
  if (isSubjectExpired(courseStore.courses, courseseq.value, subjectstring.value)) {
    toast.add({ severity: 'warn', summary: '提示', detail: '此課程已過期，無法觀看', life: 3000 })
    await navigateTo('/myCourses')
    return
  }

  await initPage()

  // 讀取 URL 參數 ?t=秒數，立即跳轉播放進度
  // 未帶 t 參數時，由 resumeFromProgressInBackground 在播放紀錄同步後處理
  const jumpTime = Number(route.query.t)
  if (jumpTime > 0) {
    seekWhenReady(jumpTime)
  }
})

onUnmounted(() => {
  isTheaterMode.value = false
  isFakeFullscreen.value = false

  // 離開頁面時儲存進度
  savePlayRecord()
})
</script>

<style scoped lang="scss">
.player-page {
  width: 100%;
  max-width: 1300px;
  margin: 0 auto;
  padding: 1rem;
  transition: all 0.3s ease;

  &.is-theater {
    max-width: 100%;
    padding: 0;
  }
}

.player-layout {
  display: grid;
  grid-template-columns: 1fr 350px;
  gap: 2rem;

  // 行動版：單欄佈局
  @media (max-width: 1023px) {
    grid-template-columns: 1fr;
  }

  // 劇院模式：滿版單欄
  &.theater-mode {
    grid-template-columns: 1fr;
    gap: 0;
  }
}

.main-content {
  min-width: 0;
}

.video-player-wrapper {
  position: relative;
}

.video-loading-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  background: rgba(0, 0, 0, 0.7);
  border-radius: 8px;

  .loading-text {
    color: #f1f5f9;
    font-size: 0.875rem;
    font-weight: 500;
  }
}

.quality-switching-overlay {
  position: absolute;
  inset: 0;
  z-index: 11;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  background: #000;
  border-radius: 8px;
}

.quality-switching-spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(255, 255, 255, 0.2);
  border-top-color: #fff;
  border-radius: 50%;
  animation: quality-spin 0.8s linear infinite;
}

.quality-switching-text {
  color: #fff;
  font-size: 0.9rem;
  font-weight: 500;
  letter-spacing: 0.05em;
}

@keyframes quality-spin {
  to {
    transform: rotate(360deg);
  }
}

.quality-fade-enter-active,
.quality-fade-leave-active {
  transition: opacity 0.3s ease;
}

.quality-fade-enter-from,
.quality-fade-leave-to {
  opacity: 0;
}

.content-tabs {
  background: white;
  border-radius: 8px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  overflow: hidden;

  --p-tabs-tabpanel-background: #ffffff;
  --p-tabs-tabpanel-color: #334155;
  --p-card-background: #ffffff;
  --p-card-color: #334155;
  --p-content-background: #ffffff;
  --p-content-color: #334155;

  :deep(.p-tablist) {
    background-color: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
  }

  :deep(.p-tab) {
    padding: 0.875rem 1.25rem;
    font-weight: 500;
    color: #64748b;
    border: none;
    background: transparent;
    transition: all 0.2s;

    &:hover {
      color: #f97316;
      background: rgba(249, 115, 22, 0.05);
    }

    &[data-p-active="true"] {
      color: #f97316;
      background: white;
    }
  }

  :deep(.p-tabpanels) {
    background: white !important;
    background-color: white !important;
    color: #334155;
  }

  :deep(.p-tabpanel) {
    background: white !important;
    background-color: white !important;
    color: #334155;
  }

  :deep(.p-tablist-active-bar) {
    background-color: #f97316;
  }

  // 瀏覽器外觀設定深色時，強制維持分頁與內容區塊白色背景
  @media (prefers-color-scheme: dark) {
    background: white !important;
    background-color: white !important;
    --p-tabs-tabpanel-background: #ffffff !important;
    --p-tabs-tabpanel-color: #334155 !important;
    --p-card-background: #ffffff !important;
    --p-card-color: #334155 !important;
    --p-content-background: #ffffff !important;
    --p-content-color: #334155 !important;

    :deep(.p-tablist) {
      background-color: #f8fafc !important;
      border-bottom: 1px solid #e2e8f0 !important;
    }

    :deep(.p-tab) {
      color: #64748b !important;
      background: transparent !important;

      &:hover {
        color: #f97316 !important;
        background: rgba(249, 115, 22, 0.05) !important;
      }

      &[data-p-active="true"] {
        color: #f97316 !important;
        background: white !important;
      }
    }

    :deep(.p-tabpanels) {
      background: white !important;
      background-color: white !important;
      color: #334155 !important;
    }

    :deep(.p-tabpanel) {
      background: white !important;
      background-color: white !important;
      color: #334155 !important;
    }

    :deep(.p-card) {
      background: white !important;
      background-color: white !important;
      color: #334155 !important;
    }
  }
}

.mt-4 {
  margin-top: 1rem;
}

.loading-state,
.error-state {
  display: flex;
  justify-content: center;
  padding: 4rem;
}

.sidebar {
  display: none;

  @media (min-width: 1024px) {
    display: block;
    position: sticky;
    top: 1rem;
    align-self: start;
    height: calc(100vh - 2rem);
  }

  &.sidebar-locked {
    pointer-events: none;
    opacity: 0.6;
    transition: opacity 0.2s ease;
  }
}

.now-playing-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border-bottom: 1px solid #27272a;
  background: #18181b;
  padding: 0.75rem 1.5rem;
  font-size: 1rem;
  color: white;

  .pulse-container {
    display: flex;
    position: relative;
    width: 0.5rem;
    height: 0.5rem;
  }

  .pulse-dot {
    position: relative;
    display: inline-flex;
    border-radius: 9999px;
    height: 0.5rem;
    width: 0.5rem;
    background-color: #f97316;
  }

  .pulse-ring {
    position: absolute;
    display: inline-flex;
    height: 100%;
    width: 100%;
    border-radius: 9999px;
    background-color: #fb923c;
    opacity: 0.75;
    animation: ping 1s cubic-bezier(0, 0, 0.2, 1) infinite;
  }

  @keyframes ping {

    75%,
    100% {
      transform: scale(2);
      opacity: 0;
    }
  }

  .label {
    color: #a1a1aa;
  }

  .title {
    font-weight: 500;
    color: #fb923c;
  }
}

// Drawer 樣式覆寫
:deep(.course-drawer) {
  .p-drawer-content {
    padding: 0;
  }
}

// AI 問答區塊
.ai-ask-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
  padding: 0.75rem 1.25rem;
  transition: filter 0.2s ease;

  &:hover {
    filter: brightness(1.05);
  }

  .ai-ask-info {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .ai-ask-icon {
    font-size: 1.75rem;
    color: white;
  }

  .ai-ask-text {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }

  .ai-ask-title {
    font-size: 1rem;
    font-weight: 600;
    color: white;
  }

  .ai-ask-desc {
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.85);
  }

  .ai-ask-btn {
    border: none !important;
    color: white !important;
    font-weight: 600;
    padding: 0.5rem 1.5rem;
  }
}

// 模擬全螢幕模式（Apple 裝置）
.fake-fullscreen-mode {

  // 隱藏最上方導航列
  :deep(.layout-header) {
    display: none !important;
  }

  // 隱藏正在播放提示列
  .now-playing-bar {
    display: none !important;
  }

  // 隱藏側邊欄
  .sidebar {
    display: none !important;
  }

  // 隱藏 AI 問答區塊
  .ai-ask-banner {
    display: none !important;
  }

  // 隱藏下方 Tabs
  .content-tabs {
    display: none !important;
  }

  // 隱藏播放器上的課程列表按鈕
  :deep(.vjs-drawer-button) {
    display: none !important;
  }

  // 播放器填滿視窗
  .player-layout {
    grid-template-columns: 1fr !important;
    gap: 0 !important;
  }

  .video-player-wrapper {
    position: fixed !important;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100dvh;
    /* 使用 dvh 解決 iOS 動態視窗高度問題 */
    z-index: 9999;
    background: #000;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
  }

  .video-player-wrapper :deep(.video-wrapper) {
    width: 100%;
    max-height: 100dvh;
  }

  .video-player-wrapper :deep(.video-js) {
    width: 100% !important;
    height: 100% !important;
    max-height: 100dvh !important;
    /* 覆寫 vjs-fluid 的 padding-top 行為 */
    padding-top: 0 !important;
    aspect-ratio: 16 / 9;
  }

  // 取消頁面限制
  &.player-page {
    max-width: 100% !important;
    padding: 0 !important;
  }
}
</style>