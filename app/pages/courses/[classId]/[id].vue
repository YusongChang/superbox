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
    <!-- 主要播放頁面：左欄影片與工具按鈕，右欄課堂／字幕／教材或 AI 助教 -->
    <div v-else :class="['player-page', { 'is-theater': isTheaterMode }]">
      <div
        :class="[
          'player-layout',
          { 'theater-mode': isTheaterMode, 'side-collapsed': isSidePanelCollapsed },
        ]"
      >
        <PlayerToolArea
          class="player-main"
          :video-name="activeVideoFile"
          :subject-string="subjectstring"
          :course-seq="courseseq"
          :cour-name="activeVideoTitle"
          :current-time="currentTime"
          :hide-tools="isTheaterMode || isFakeFullscreen"
          @jump="handleJumpTime"
        >
          <!-- 影片播放器區域（含 Loading 遮罩）；模擬全螢幕時本層改為 fixed 蓋滿視窗 -->
          <div class="video-player-wrapper">
            <div v-if="videoLoading" class="video-loading-overlay">
              <ProgressSpinner />
              <span class="loading-text">載入影片中...</span>
            </div>
            <Transition name="quality-fade">
              <div v-if="qualitySwitching || videoUnavailable" class="quality-switching-overlay">
                <div v-if="qualitySwitching" class="quality-switching-spinner" />
                <span class="quality-switching-text">{{
                  videoUnavailable ? '請重新整理' : '畫質切換中...'
                }}</span>
              </div>
            </Transition>
            <BaseVideoPlayer
              :key="playerKey"
              ref="videoPlayerRef"
              :src="videoPlayUrl"
              :video-code="activeVideoFile"
              :cour-name="activeVideoTitle"
              :course-seq="courseseq"
              :is-theater-mode="isTheaterMode"
              :is-fake-fullscreen="isFakeFullscreen"
              :active-subtitle="activeSubtitleText"
              :initial-quality="selectedQuality"
              :resume-state="qualityResumeState"
              :link-expires-at="linkExpiresAt"
              :refresh-link="refreshPlayLink"
              :watermark-text="authStore.user?.check || authStore.user?.name || '學員預覽'"
              @timeupdate="handleTimeUpdate"
              @ended="handleEnded"
              @loadedmetadata="handleLoadedMetadata"
              @toggle-theater="toggleTheaterMode"
              @toggle-fake-fullscreen="toggleFakeFullscreen"
              @exit-fake-fullscreen="isFakeFullscreen = false"
              @quality-change="handleQualityChange"
              @play-error="handlePlayError"
              @link-removed="qualitySwitching = false"
            />
          </div>
        </PlayerToolArea>

        <PlayerSidePanel
          v-show="!isTheaterMode"
          v-model:collapsed="isSidePanelCollapsed"
          class="player-side"
          :videos="siblingCourses"
          :active-video-file="activeVideoFile"
          :class-id="courseseq"
          :course-title="courseTitle"
          :total-duration="totalDurationText"
          :global-progress="computedGlobalProgress"
          :favorite-ids="favoriteIds"
          :favorite-loading="isFavoriteLoading"
          :current-time="currentTime"
          :course-seq="courseseq"
          :subject-name="courseTitle"
          :locked="videoLoading || isSwitchingVideo"
          @navigate="handleVideoSwitch"
          @toggle-favorite="toggleFavorite"
          @jump="handleJumpTime"
          @play-source="handlePlaySource"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ApiVideoItem, ApiVideoListResponse, ApiGenLinkResponse, ApiPlayUrlResponse } from '~/types'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'
import PlayerToolArea from '~/components/player/PlayerToolArea.vue'
import PlayerSidePanel from '~/components/player/PlayerSidePanel.vue'
import { useFavoriteCache } from '~/composables/useFavoriteCache'
import { useProgressCache } from '~/composables/useProgressCache'
import axios from 'axios'
import { API_TIMEOUT, withNetworkRetry } from '~/utils/apiPolicy'
import { playLinkExpiresAt } from '~/utils/playLink'
import { clearKeySupported } from '~/utils/clearKey'
import { hlsEngine } from '~/utils/hlsEngine'
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import { useCourseStore, isSubjectExpired } from '~/stores/course'
import { useUiStore } from '~/stores/ui'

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
const videoDurationSeconds = ref(0)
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

// 劇院模式、右側面板收合與模擬全螢幕狀態
const isTheaterMode = useState('theater-mode', () => false)
const uiStore = useUiStore()
const isSidePanelCollapsed = ref(false) // 右側面板收合（☰），不持久化
const isFakeFullscreen = ref(false)
const favoriteIds = ref<string[]>([])
const isFavoriteLoading = ref(false)
const favoriteCache = useFavoriteCache()
const progressCache = useProgressCache()

// 劇院模式中開啟 AI 助教面板：離開劇院模式，讓面板看得到
watch(() => uiStore.isAiPanelOpen, (open: boolean) => {
  if (open && isTheaterMode.value) isTheaterMode.value = false
})

// 進入劇院模式時收起 AI 助教面板（劇院模式看不到右側面板；對話以 v-show 保留），
// 之後按頂部列的 AI助教 一定是「關→開」，會離開劇院模式並顯示面板
watch(isTheaterMode, (on: boolean) => {
  if (on && uiStore.isAiPanelOpen) uiStore.closeAiPanel()
})

// 收藏快取於背景同步完成後，重新讀取此科目的收藏狀態
watch(() => favoriteCache.isSyncing.value, (syncing: boolean, wasSyncing: boolean) => {
  if (wasSyncing && !syncing) {
    favoriteIds.value = favoriteCache.getFavoriteVideoNames(
      subjectstring.value,
      Number(courseseq.value),
    )
  }
})

// 計算進度百分比 (>= 95% 視為 100%)
const calculateProgress = (now: number, total: number): number => {
  if (!total || total <= 0) return 0
  const progress = Math.round((now / total) * 100)
  return progress >= 95 ? 100 : Math.min(progress, 100)
}

const activeVideoTitle = computed(() => {
  const video = siblingCourses.value.find((c: ApiVideoItem) => c.VideoFile === activeVideoFile.value)
  return video?.CourName || '載入中...'
})

const totalDurationText = computed(() => {
  const totalMinutes = siblingCourses.value.reduce((sum: number, c: ApiVideoItem) => sum + (Number(c.VideoLength) || 0), 0)
  const h = Math.floor(totalMinutes / 60)
  const m = Math.floor(totalMinutes % 60)
  if (h > 0) return `${h}小時${m}分`
  return `${m}分鐘`
})

const computedGlobalProgress = computed(() => {
  if (siblingCourses.value.length === 0) return 0
  const sumProgress = siblingCourses.value.reduce((sum: number, v: ApiVideoItem) => sum + (v.progress || 0), 0)
  return Math.round(sumProgress / siblingCourses.value.length)
})

// 監視進度快取，自動套用到目前的課程清單（即時進度更新使用暫存計算）
watch(() => progressCache.progressData.value, () => {
  if (siblingCourses.value.length > 0) {
    siblingCourses.value.forEach((v: ApiVideoItem) => {
      const cacheRecord = progressCache.getVideoProgress(Number(courseseq.value), v.VideoFile)
      if (cacheRecord) {
        const totalSec = (cacheRecord.total_length && cacheRecord.total_length > 0)
          ? cacheRecord.total_length
          : Number(v.VideoLength || 0) * 60
        v.progress = calculateProgress(cacheRecord.now_length, totalSec)
        if (cacheRecord.total_length && cacheRecord.total_length > 0) {
          v.VideoLength = Math.round(cacheRecord.total_length / 60)
        }
      }
    })
  }
}, { deep: true, immediate: true })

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
 */
const fetchVideoList = async () => { // 須改在 pinia 管理
  const studentpid = authStore.user?.studentpid
  if (!studentpid) {
    throw new Error('無法取得帳號資訊，請重新登入')
  }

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

  const data = response.data
  if (data.error_code === 3) {
    throw new Error('尚未開課')
  } else if (data.error_code !== 0) {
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

  const totalLen = videoDurationSeconds.value > 0 ? Math.floor(videoDurationSeconds.value) : Number(activeVideo.VideoLength || 0) * 60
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
    siblingCourses.value = videoItems.map((v: ApiVideoItem) => {
      const cacheRecord = progressCache.getVideoProgress(Number(courseseq.value), v.VideoFile)
      let progress = 0
      if (cacheRecord) {
        progress = calculateProgress(cacheRecord.now_length, cacheRecord.total_length || Number(v.VideoLength || 0) * 60)
        if (cacheRecord.total_length > 0) {
          v.VideoLength = Math.round(cacheRecord.total_length / 60) // 影片長度從快取中取得
        }
      }

      return {
        CourID: v.CourID, // 課堂 id
        CourName: v.CourName, // 課程中文(課堂名稱)
        VideoFile: v.VideoFile, // 影片編碼
        VideoLength: v.VideoLength,
        VideoPoints: v.VideoPoints,
        progress: progress,
      }
    })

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
    const errCode = e?.response?.data?.error_code
    if (errCode === 3) {
      pageError.value = '尚未開課'
    } else {
      pageError.value = '無法載入影片列表'
    }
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
    videoDurationSeconds.value = 0

    // 保留前一支影片編碼，以便 API 失敗時可回滾
    const previousVideoFile = activeVideoFile.value

    activeVideoFile.value = videoFileId
    courseStore.setActiveVideoFile(videoFileId)
    hasTriedFallback.value = false
    qualityResumeState.value = null
    videoUnavailable.value = false
    qualitySwitching.value = false

    videoLoading.value = true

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
  videoDurationSeconds.value = durationInSeconds
  qualitySwitching.value = false // 新影片已載入，關閉畫質切換遮罩
  qualityResumeState.value = null // 新播放器已於建立時取走接續紀錄
  videoUnavailable.value = false // 載入成功，解除未上架狀態
  const activeVideo = siblingCourses.value.find((c: ApiVideoItem) => c.VideoFile === activeVideoFile.value)
  if (activeVideo && durationInSeconds > 0) {
    activeVideo.VideoLength = Math.round(durationInSeconds / 60)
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
  if (videoDurationSeconds.value > 0) {
    nextTick(() => handleJumpTime(time, options.pause ?? true))
    return
  }
  pendingSeekUnwatch = watch(videoDurationSeconds, (duration: any) => {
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
 * AI 助教出處：播放指定課堂並跳到該秒
 * - 目前這堂：直接跳轉，維持原本的播放／暫停狀態
 * - 其他課堂：先切換課堂（沿用 handleVideoSwitch），切換成功後跳到該秒，蓋過切換時的上次觀看位置
 * - 切換失敗（回滾到原課堂）或切換中無法切換時不跳轉
 * - 課堂切換中（isSwitchingVideo）或影片載入中（videoLoading）：提示稍後再試，不跳轉也不切換
 */
const handlePlaySource = async (videoFile: string, seconds: number) => {
  if (isSwitchingVideo.value || videoLoading.value) {
    toast.add({ severity: 'info', summary: '提示', detail: '課堂切換中，請稍後再試', life: 3000 })
    return
  }
  if (videoFile === activeVideoFile.value) {
    seekWhenReady(seconds, { pause: false })
    return
  }
  if (!siblingCourses.value.some((c: ApiVideoItem) => c.VideoFile === videoFile)) return
  await handleVideoSwitch(videoFile)
  if (activeVideoFile.value === videoFile) {
    seekWhenReady(seconds, { pause: false })
  }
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
  uiStore.closeAiPanel()

  // 離開頁面時儲存進度
  savePlayRecord()
})
</script>

<style scoped lang="scss">
/*
 * 堆疊層限制：.player-page（外層與內層）、.player-layout、PlayerToolArea 都是播放器的祖先，
 * 不得設定 transform、filter、backdrop-filter、perspective、contain、will-change、overflow，
 * 也不得同時設定 position 與 z-index。模擬全螢幕的 position: fixed; z-index: 9999
 * 設在 .video-player-wrapper 本身（見檔尾的 .fake-fullscreen-mode）。
 */
.player-page {
  width: 100%;
  margin: 0 auto;
}

/*
 * 外層 .player-page 是頁面根元素（模擬全螢幕的 class 掛在這裡），內層才是播放頁本體。
 * padding 只放在內層：上下各 0.5rem，與 PlayerToolArea 根元素寬度公式中的 1rem 一致，
 * 兩處必須一起修改。
 */
.player-page > .player-page {
  padding: 0.5rem;
  transition: padding 0.3s ease;

  &.is-theater {
    padding: 0;
  }
}

.player-layout {
  display: grid;
  // 右欄寬度與 PlayerSidePanel 一致：展開 300px、收合 48px
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 0.75rem;

  &.side-collapsed {
    grid-template-columns: minmax(0, 1fr) 48px;
  }

  // 劇院模式：只剩影片，單欄滿版
  &.theater-mode {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }

  // 行動版：單欄（影片 → 按鈕 → 工具面板 → 右側面板卡片）；收合不生效
  @media (max-width: 1023px) {
    &,
    &.side-collapsed {
      grid-template-columns: minmax(0, 1fr);
    }
  }
}

/*
 * 影片區：填滿 PlayerToolArea 的 16:9 影片格，影片大小由該元件根元素的寬度決定。
 * isolation 讓播放器內 z-index 999～1100 的字幕、浮水印與設定選單留在本層，
 * 工具面板（z-index: 20，影片格的兄弟元素）才蓋得住影片；isolation 不會成為 fixed 的
 * 包含區塊，模擬全螢幕時本層照樣改為 fixed／9999。
 *
 * 圓角不用 overflow: hidden 裁切：播放器的設定選單固定在控制列上方，影片較小時（手機、
 * 窄桌面）會超出影片框，裁切會截掉倍速與畫質選項。改為讓鋪滿影片框的幾層各自帶圓角。
 */
.video-player-wrapper {
  --player-radius: var(--r-lg);

  position: relative;
  isolation: isolate;
  width: 100%;
  height: 100%;
  border-radius: var(--player-radius);
  background: #000;

  :deep(.video-js),
  :deep(.vjs-tech) {
    border-radius: var(--player-radius);
  }

  :deep(.vjs-control-bar) {
    border-radius: 0 0 var(--player-radius) var(--player-radius);
  }

  // 原生全螢幕不留圓角
  :deep(.vjs-fullscreen) {
    --player-radius: 0;
  }
}

/*
 * 播放器固定 16:9：Video.js 的 fluid 模式依影片原始比例設定 padding-top，
 * 非 16:9 影片會超出影片格、蓋住下方的工具按鈕。改用 aspect-ratio 固定 16:9，
 * 非 16:9 影片在框內加黑邊（.vjs-tech 絕對定位填滿、object-fit 預設 contain）。
 * 模擬全螢幕的類別在外層 .player-page，開頭的 :not() 讓它不套用、沿用檔尾的規則；
 * :not(.vjs-fullscreen) 排除原生全螢幕。
 */
.player-page:not(.fake-fullscreen-mode) > .player-page .video-player-wrapper :deep(.video-js.vjs-fluid:not(.vjs-fullscreen)) {
  height: auto !important;
  padding-top: 0 !important;
  aspect-ratio: 16 / 9;
}

/*
 * 桌面（≥ 1024px）且不是劇院模式：影片框不是 16:9（見 PlayerToolArea），播放器改為填滿影片框，
 * 影片在框內加黑邊。:not(.is-theater) 讓劇院模式沿用上方的 16:9；模擬全螢幕與原生全螢幕
 * 由開頭的 :not(.fake-fullscreen-mode) 與 :not(.vjs-fullscreen) 排除。
 */
@media (min-width: 1024px) {
  .player-page:not(.fake-fullscreen-mode) > .player-page:not(.is-theater) .video-player-wrapper {
    :deep(.video-wrapper) {
      height: 100%;
    }

    :deep(.video-js.vjs-fluid:not(.vjs-fullscreen)) {
      height: 100% !important;
      aspect-ratio: auto;
    }
  }
}

// 劇院模式：影片貼齊版面，不留圓角
.is-theater .video-player-wrapper {
  --player-radius: 0;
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
  border-radius: var(--player-radius);
  background: rgba(0, 0, 0, 0.7);

  .loading-text {
    color: var(--c-text-inverse);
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
  border-radius: var(--player-radius);
  background: #000;
}

.quality-switching-spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(255, 255, 255, 0.2);
  border-top-color: var(--c-text-inverse);
  border-radius: 50%;
  animation: quality-spin 0.8s linear infinite;
}

.quality-switching-text {
  color: var(--c-text-inverse);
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

.loading-state,
.error-state {
  display: flex;
  justify-content: center;
  padding: 4rem;
}

// 模擬全螢幕模式（Apple 裝置）
.fake-fullscreen-mode {
  // 隱藏最上方導航列
  :deep(.layout-header) {
    display: none !important;
  }

  // 隱藏右側面板（工具按鈕與工具面板由 PlayerToolArea 的 hideTools 隱藏）
  .player-side {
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
    --player-radius: 0;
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
