<template>
  <div class="video-wrapper">
    <div data-vjs-player class="relative-container">
      <video ref="videoPlayer" class="video-js vjs-big-play-centered vjs-fluid" playsinline webkit-playsinline
        controlslist="nodownload" disablepictureinpicture />

      <!-- Custom Overlays - Teleported into Video.js player for Fullscreen compatibility -->
      <Teleport v-if="isPlayerReady" to=".video-js">
        <!-- Subtitle Overlay -->
        <div v-if="activeSubtitle && subtitlesVisible" class="custom-subtitle-overlay"
          :style="{ fontSize: `${scaledSubtitleFontSize}px`, '--subtitle-picture-bottom': `${subtitlePictureBottom}px` }">
          <span class="subtitle-text" :style="subtitleComputedStyle" v-html="activeSubtitle" />
        </div>

        <!-- Settings Menu Overlay -->
        <Transition name="settings-fade">
          <div v-if="isSettingsOpen" ref="settingsMenuRef" class="settings-menu-container" :style="settingsMenuStyle"
            @click.stop>
            <!-- Main Menu -->
            <div v-if="currentMenu === 'main'" class="settings-menu">
              <!-- Quality Item -->
              <div class="settings-item" @click="currentMenu = 'quality'">
                <div class="settings-item-left">
                  <svg class="settings-item-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <polygon points="12 2 2 7 12 12 22 7 12 2" />
                    <polyline points="2 17 12 22 22 17" />
                    <polyline points="2 12 12 17 22 12" />
                  </svg>
                  <span>畫質</span>
                </div>
                <div class="settings-item-right">
                  <span class="settings-value-badge">{{ selectedQuality }}</span>
                  <svg class="chevron-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>

              <!-- Playback Speed Item -->
              <div class="settings-item" @click="currentMenu = 'playbackRate'">
                <div class="settings-item-left">
                  <svg class="settings-item-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <span>播放速度</span>
                </div>
                <div class="settings-item-right">
                  <span class="settings-value-badge">{{ currentPlaybackRate === 1 ? '正常' : `${currentPlaybackRate}x`
                  }}</span>
                  <svg class="chevron-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>

              <!-- Subtitle Item -->
              <div class="settings-item" @click="toggleSubtitles">
                <div class="settings-item-left">
                  <svg class="settings-item-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <rect width="18" height="14" x="3" y="5" rx="2" ry="2" />
                    <path d="M7 15h4M15 15h2M7 11h2M13 11h4" />
                  </svg>
                  <span>字幕</span>
                </div>
                <div class="settings-item-right">
                  <span :class="['settings-toggle-badge', { active: subtitlesVisible }]">
                    {{ subtitlesVisible ? '開啟' : '關閉' }}
                  </span>
                </div>
              </div>

              <!-- Subtitle Settings Item -->
              <div class="settings-item" @click="currentMenu = 'subtitleSettings'">
                <div class="settings-item-left">
                  <svg class="settings-item-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <path d="M4 7V4h16v3" />
                    <path d="M9 20h6" />
                    <path d="M12 4v16" />
                  </svg>
                  <span>字體設定</span>
                </div>
                <div class="settings-item-right">
                  <svg class="chevron-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>

              <!-- Subtitle Issue Report Item -->
              <div class="settings-item" @click="openSubtitleReport">
                <div class="settings-item-left">
                  <svg class="settings-item-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>字幕問題回報</span>
                </div>
                <div class="settings-item-right">
                  <svg class="chevron-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>
            </div>

            <!-- Quality Submenu -->
            <div v-else-if="currentMenu === 'quality'" class="settings-menu submenu">
              <div class="settings-header" @click="currentMenu = 'main'">
                <svg class="back-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>畫質</span>
              </div>
              <div class="settings-divider" />
              <div class="settings-item" :class="{ active: selectedQuality === 'HD' }" @click="selectQuality('HD')">
                <span>HD</span>
                <svg v-if="selectedQuality === 'HD'" class="check-icon" xmlns="http://www.w3.org/2000/svg" width="16"
                  height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
                  stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <div class="settings-item" :class="{ active: selectedQuality === 'SD' }" @click="selectQuality('SD')">
                <span>SD</span>
                <svg v-if="selectedQuality === 'SD'" class="check-icon" xmlns="http://www.w3.org/2000/svg" width="16"
                  height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
                  stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
            </div>

            <!-- Playback Rate Submenu -->
            <div v-else-if="currentMenu === 'playbackRate'" class="settings-menu submenu">
              <div class="settings-header" @click="currentMenu = 'main'">
                <svg class="back-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>播放速度</span>
              </div>
              <div class="settings-divider" />
              <div v-for="rate in playbackRates" :key="rate" class="settings-item"
                :class="{ active: currentPlaybackRate === rate }" @click="selectPlaybackRate(rate)">
                <span>{{ rate === 1 ? '1.0x (正常)' : `${rate}x` }}</span>
                <svg v-if="currentPlaybackRate === rate" class="check-icon" xmlns="http://www.w3.org/2000/svg"
                  width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
                  stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
            </div>

            <!-- Subtitle Settings Submenu -->
            <div v-else-if="currentMenu === 'subtitleSettings'" class="settings-menu submenu">
              <div class="settings-header" @click="currentMenu = 'main'">
                <svg class="back-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>字體設定</span>
              </div>
              <div class="settings-divider" />
              <!-- Font Size -->
              <div class="settings-item" @click="currentMenu = 'subtitleFontSize'">
                <div class="settings-item-left">
                  <span>字體大小</span>
                </div>
                <div class="settings-item-right">
                  <span class="settings-value-badge">{{ currentFontSizeLabel }}</span>
                  <svg class="chevron-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>
              <!-- Font Color -->
              <div class="settings-item" @click="currentMenu = 'subtitleFontColor'">
                <div class="settings-item-left">
                  <span>字體顏色</span>
                </div>
                <div class="settings-item-right">
                  <span class="settings-value-badge">{{ currentFontColorLabel }}</span>
                  <svg class="chevron-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14"
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>
            </div>

            <!-- Subtitle Font Size Submenu -->
            <div v-else-if="currentMenu === 'subtitleFontSize'" class="settings-menu submenu">
              <div class="settings-header" @click="currentMenu = 'subtitleSettings'">
                <svg class="back-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>字體大小</span>
              </div>
              <div class="settings-divider" />
              <div v-for="option in fontSizeOptions" :key="option.value" class="settings-item"
                :class="{ active: subtitleCustomFontSize === option.value }"
                @click="selectSubtitleFontSize(option.value)">
                <span>{{ option.label }}</span>
                <svg v-if="subtitleCustomFontSize === option.value" class="check-icon"
                  xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <div class="settings-slider-row">
                <div class="settings-slider-head">
                  <span>自訂</span>
                  <span class="settings-value-badge">{{ subtitleCustomFontSize }}px</span>
                </div>
                <input type="range" :min="SUBTITLE_FONT_SIZE_MIN" :max="SUBTITLE_FONT_SIZE_MAX" step="0.5"
                  :value="subtitleCustomFontSize" aria-label="字幕字體大小" @input="onSubtitleFontSizeInput">
              </div>
            </div>

            <!-- Subtitle Font Color Submenu -->
            <div v-else-if="currentMenu === 'subtitleFontColor'" class="settings-menu submenu">
              <div class="settings-header" @click="currentMenu = 'subtitleSettings'">
                <svg class="back-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>字體顏色</span>
              </div>
              <div class="settings-divider" />
              <div v-for="option in fontColorOptions" :key="option.value" class="settings-item"
                :class="{ active: subtitleFontColor === option.value }" @click="selectSubtitleFontColor(option.value)">
                <div class="settings-item-left">
                  <span class="color-swatch" :style="{ backgroundColor: option.value }" />
                  <span>{{ option.label }}</span>
                </div>
                <svg v-if="subtitleFontColor === option.value" class="check-icon" xmlns="http://www.w3.org/2000/svg"
                  width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
                  stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
            </div>
          </div>
        </Transition>

        <!-- Volume OSD Overlay -->
        <Transition name="volume-osd-fade">
          <div v-if="showVolumeOSD" class="volume-osd-overlay" :style="{ color: subtitleFontColor }">
            <div class="volume-osd-inner">
              <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <template v-if="currentVolume === 0">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </template>
                <template v-else-if="currentVolume <= 50">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </template>
                <template v-else>
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </template>
              </svg>
              <span class="volume-osd-value">{{ currentVolume }}%</span>
            </div>
            <div class="volume-osd-bar-track">
              <div class="volume-osd-bar-fill" :style="{ width: `${currentVolume}%` }" />
            </div>
          </div>
        </Transition>

        <!-- Watermark Overlay -->
        <div v-if="watermarkText && watermarkVisible" ref="watermarkEl" :class="['notranslate', watermarkClass]"
          translate="no" :style="watermarkStyle">
          {{ watermarkText }}
        </div>

        <!-- Network Error Reconnect Overlay -->
        <div v-if="isNetworkReconnecting" class="network-error-overlay">
          <div class="network-error-content">
            <div class="network-error-spinner" />
            <p class="network-error-text">網路不穩定，正嘗試取得影片資源，若還是無法播放請檢查網路。</p>
          </div>
        </div>

        <!-- Subtitle Issue Report Modal -->
        <Transition name="subtitle-report-fade">
          <div v-if="isSubtitleReportOpen" class="subtitle-report-overlay" @click.stop>
            <div class="subtitle-report-modal" @click.stop>
              <!-- Header -->
              <div class="report-header">
                <div class="report-header-title">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>字幕問題回報</span>
                </div>
                <button class="report-close-btn" type="button" aria-label="關閉" @click="closeSubtitleReport">
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
              <p class="report-description">
                若你發現影片字幕有誤或缺少字幕，歡迎提供正確內容，平台人員將進行審核確認。
              </p>

              <!-- Form Body -->
              <div class="report-body">
                <!-- 問題時間軸 -->
                <div class="report-field">
                  <label class="report-label">
                    問題時間軸
                    <span class="required-mark">*</span>
                  </label>
                  <div class="report-time-row">
                    <!-- 上一段按鈕 -->
                    <button type="button" class="segment-nav-btn" :disabled="!hasPrevSubtitle" title="切換至上一段原字幕"
                      @click="goToPrevSubtitle">
                      <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24"
                        fill="currentColor">
                        <polygon points="19 20 9 12 19 4 19 20" />
                      </svg>
                      <span>上一段</span>
                    </button>

                    <!-- 開始時間 -->
                    <div class="time-input-group">
                      <span class="time-label">開始時間</span>
                      <input v-model="reportForm.startTime" type="text" class="report-input time-input"
                        :class="{ 'input-warning': isTimeBothZero }" placeholder="00:00:00:000" maxlength="12"
                        @input="formatTimeInput($event, 'startTime')" @blur="onTimeInputBlur('startTime')">
                    </div>

                    <span class="time-separator">至</span>

                    <!-- 結束時間 -->
                    <div class="time-input-group">
                      <span class="time-label">結束時間</span>
                      <input v-model="reportForm.endTime" type="text" class="report-input time-input"
                        :class="{ 'input-warning': isTimeBothZero }" placeholder="00:00:00:000" maxlength="12"
                        @input="formatTimeInput($event, 'endTime')" @blur="onTimeInputBlur('endTime')">
                    </div>

                    <!-- 下一段按鈕 -->
                    <button type="button" class="segment-nav-btn" :disabled="!hasNextSubtitle" title="切換至下一段原字幕"
                      @click="goToNextSubtitle">
                      <span>下一段</span>
                      <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24"
                        fill="currentColor">
                        <polygon points="5 4 15 12 5 20 5 4" />
                      </svg>
                    </button>

                    <button class="use-current-time-btn" type="button" @click="fillCurrentTime">
                      使用目前播放時間
                    </button>
                  </div>

                  <!-- 00:00:00 警告訊息 -->
                  <div v-if="isTimeBothZero" class="time-warning-msg">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                    <span>開始與結束時間不可皆為 00:00:00:000，請填寫或使用上下段按鈕選擇</span>
                  </div>
                  <div v-else-if="isTimeInvalid === 'reversed'" class="time-warning-msg">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                    <span>結束時間不可早於開始時間</span>
                  </div>
                </div>

                <!-- 原字幕內容 -->
                <div class="report-field">
                  <label class="report-label">原字幕內容</label>
                  <div class="original-subtitle-box">
                    <span v-if="originalSubtitleText" class="original-subtitle-text">{{ originalSubtitleText }}</span>
                    <span v-else class="original-subtitle-empty">（此時間區間無字幕）</span>
                  </div>
                </div>

                <!-- 問題類型 -->
                <div class="report-field">
                  <label class="report-label">問題類型</label>
                  <div class="report-radio-group">
                    <label class="report-radio">
                      <input v-model="reportForm.issueType" type="radio" name="issueType" value="content_error">
                      <span class="radio-custom" />
                      <span>字幕內容有誤</span>
                    </label>
                    <label class="report-radio">
                      <input v-model="reportForm.issueType" type="radio" name="issueType" value="missing">
                      <span class="radio-custom" />
                      <span>此段沒有字幕</span>
                    </label>
                  </div>
                </div>

                <!-- 你認為正確的字幕 -->
                <div class="report-field">
                  <label class="report-label">
                    你認為正確的字幕
                    <span v-if="reportForm.issueType === 'content_error'" class="required-mark">*</span>
                    <span v-else class="optional-mark">（選填）</span>
                  </label>
                  <div class="report-textarea-wrapper">
                    <textarea v-model="reportForm.correctText" class="report-textarea"
                      :placeholder="reportForm.issueType === 'content_error' ? '請輸入你認為正確的字幕內容（必填）' : '請輸入你認為正確的字幕內容（選填）'"
                      rows="3" maxlength="500" />
                    <span class="char-count">{{ reportForm.correctText.length }} / 500</span>
                  </div>
                </div>

                <!-- 補充說明 -->
                <div class="report-field">
                  <label class="report-label">補充說明（選填）</label>
                  <div class="report-textarea-wrapper">
                    <textarea v-model="reportForm.description" class="report-textarea" placeholder="可補充說明錯誤原因或相關依據"
                      rows="3" maxlength="500" />
                    <span class="char-count">{{ reportForm.description.length }} / 500</span>
                  </div>
                </div>
              </div>

              <!-- Footer Info -->
              <div class="report-footer-info">
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path
                    d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <span>感謝同學的細心回饋！你的建議將由平台人員審核，確認字幕準確性後再進行更新。</span>
              </div>

              <!-- Action Buttons -->
              <div class="report-actions">
                <button class="report-btn report-btn-cancel" type="button" :disabled="isSubmittingReport"
                  @click="closeSubtitleReport">
                  取消
                </button>
                <button class="report-btn report-btn-submit" type="button"
                  :disabled="!isReportFormValid || isSubmittingReport" @click="submitSubtitleReport">
                  {{ isSubmittingReport ? '送出中...' : '送出字幕回報' }}
                </button>
              </div>
            </div>
          </div>
        </Transition>
      </Teleport>
      <Teleport v-if="showOrientationPrompt" to="body">
        <!-- 行動裝置直向提示覆蓋層 -->
        <div class="orientation-prompt-overlay">
          <i class="pi pi-mobile rotate-icon" />
          <span class="prompt-text">請旋轉裝置以獲得最佳體驗</span>
        </div>
      </Teleport>
    </div>
  </div>
</template>

<script setup lang="ts">
import videojs from 'video.js'
import 'video.js/dist/video-js.css'
import { useAuthStore } from '~/stores/auth'
import type Player from 'video.js/dist/types/player'
import { useToast } from 'primevue/usetoast'
import { useSubtitles } from '~/composables/useSubtitles'
import { useBackendApi } from '~/composables/useBackendApi'
import { ERROR_REFRESH_INTERVAL_MS, LINK_CHECK_INTERVAL_MS, isPlayLinkStale } from '~/utils/playLink'
import { installKeyTokenHooks, takeKeyRejection } from '~/utils/hlsKeyToken'
import { sourceFor, streamKind } from '~/utils/streamSource'
import { vhsFeedsSourceElements, vhsOptions } from '~/utils/hlsEngine'
import { createClearKey, type ClearKey } from '~/utils/clearKey'
import { deferSeekWhileDragging } from '~/utils/seekBarDrag'
import type { CaptionReportRequest, ReportApiResponse } from '~/types'
import {
  inspectWatermark,
  expectedWatermarkState,
  randomHideMs,
  type WatermarkExpectation,
  type WatermarkTamperReason,
} from '~/composables/useWatermarkGuard'
import { getSettingsMenuMaxHeight } from '~/utils/settingsMenu'
import { getPictureBottomInset } from '~/utils/subtitlePosition'
import { getPictureBox, pictureBoxToPercent, type PictureBox } from '~/utils/videoPicture'

const toast = useToast()
const authStore = useAuthStore()
const backendApi = useBackendApi()

const props = defineProps<{
  src: string
  poster?: string
  isTheaterMode?: boolean
  isFakeFullscreen?: boolean
  activeSubtitle?: string // Receive active subtitle text
  watermarkText?: string
  initialQuality?: 'HD' | 'SD' // 父層同步的畫質狀態（自動 fallback 後更新）
  videoCode?: string // 影片編碼
  courName?: string // 課程中文(課堂名稱)
  courseName?: string // 相容傳入之課程名稱
  courseSeq?: number | string // 選課序
  resumeState?: { time: number, playing: boolean } | null // 畫質切換時由父層傳入、供新播放器接續的進度與播放狀態
  linkExpiresAt?: number | null // 目前連結在裝置時鐘上的到期時間（毫秒），null 為未知
  refreshLink?: () => Promise<void> // 取得新連結並更新 src 與 linkExpiresAt；失敗時 reject
}>()

const emit = defineEmits([
  'link-removed',
  'timeupdate',
  'ended',
  'loadedmetadata',
  'toggle-theater',
  'toggle-fake-fullscreen',
  'exit-fake-fullscreen',
  'quality-change',
  'play-error'
])

const videoPlayer = ref<HTMLVideoElement | null>(null)

let player: Player | null = null
// DASH 連結的 ClearKey；同一個 <video> 只建一次（見 utils/clearKey.ts）
let clearKey: ClearKey | null = null
const isPlayerReady = ref(false)
const subtitleFontSize = ref(22) // 字幕 font size
const subtitlesVisible = ref(true) // 字幕預設顯示
const isNativeFullscreen = ref(false) // Video.js 原生全螢幕狀態

// 字幕等比例縮放：以 500px 為基準高度。看課頁已取消 1300px 的版面上限，
// 一般模式的播放器也可能高於 500px，字幕隨播放器高度等比放大
const SUBTITLE_SCALE_REFERENCE_HEIGHT = 500
const playerHeight = ref(0) // 能放進播放器的 16:9 畫面高度（px），0 表示尚未量測
const subtitlePictureBottom = ref(0) // 影片畫面下方黑邊高度（px），字幕依此上移
let playerResizeObserver: ResizeObserver | null = null

// 量測能放進播放器的 16:9 畫面高度；取不到或非正數時保留舊值
// 不直接用根元素高度：直向全螢幕時播放器高度等於整個螢幕、非 16:9 影片會改變播放器高度，
// 以 16:9 畫面高度為基準才不會讓字幕被誤放大
// 同時算出影片畫面下方的黑邊高度，字幕依此上移，不落在黑邊
const measurePlayerHeight = () => {
  const el = player?.el?.()
  const height = el?.clientHeight
  const width = el?.clientWidth
  if (typeof height === 'number' && height > 0 && typeof width === 'number' && width > 0) {
    playerHeight.value = Math.min(height, (width * 9) / 16)
    const video = el?.querySelector('video')
    subtitlePictureBottom.value = getPictureBottomInset(
      width,
      height,
      video?.videoWidth ?? 0,
      video?.videoHeight ?? 0,
    )
    // 浮水印可放置的範圍：影片實際畫面（播放器的百分比），顯示中的浮水印立即夾回
    watermarkArea = pictureBoxToPercent(
      getPictureBox(width, height, video?.videoWidth ?? 0, video?.videoHeight ?? 0),
      width,
      height,
    )
    if (isProtectionActive && watermarkVisible.value && clampWatermarkPosition()) {
      markClamped(Date.now())
    }
  }
}
const scaledSubtitleFontSize = computed(() => {
  const scale = Math.max(1, playerHeight.value / SUBTITLE_SCALE_REFERENCE_HEIGHT)
  return Math.round(subtitleFontSize.value * scale * 10) / 10
})

// 設定選單與子選單狀態
const isSettingsOpen = ref(false)
const currentMenu = ref<'main' | 'quality' | 'playbackRate' | 'subtitleSettings' | 'subtitleFontSize' | 'subtitleFontColor'>('main')
const selectedQuality = ref<'HD' | 'SD'>(props.initialQuality || 'HD')
const playbackRates = [0.75, 1, 1.25, 1.5, 1.75, 2]
const currentPlaybackRate = ref<number>(1)
let settingsActivityInterval: ReturnType<typeof setInterval> | null = null

// 字幕設定：字體大小與顏色
const fontSizeOptions = [
  { label: '小', value: 22 },
  { label: '中', value: 27.5 },
  { label: '特大', value: 38.5 }
]
const fontColorOptions = [
  { label: '白', value: '#ffffff' },
  { label: '黃', value: '#FFD600' },
  { label: '藍', value: '#1565C0' }
]
// 自訂字體大小滑桿範圍（px）
const SUBTITLE_FONT_SIZE_MIN = 8
const SUBTITLE_FONT_SIZE_MAX = 40
const subtitleCustomFontSize = ref(22) // 預設：小 22px
const subtitleFontColor = ref('#ffffff') // 預設：白色

// 根據字幕字體顏色計算對應的背景色與文字陰影
const subtitleComputedStyle = computed(() => {
  const color = subtitleFontColor.value
  switch (color) {
    case '#FFD600': // 黃色字：深黑背景
      return {
        color,
        backgroundColor: 'rgba(0, 0, 0, 0.85)',
        textShadow: '1px 1px 3px rgba(0, 0, 0, 0.9)'
      }
    case '#1565C0': // 藍色字：白色半透明背景
      return {
        color,
        backgroundColor: 'rgba(255, 255, 255, 0.88)',
        textShadow: '1px 1px 2px rgba(0, 0, 0, 0.1)'
      }
    default: // 白色字：深色半透明背景
      return {
        color,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        textShadow: '2px 2px 4px rgba(0, 0, 0, 0.8)'
      }
  }
})

const currentFontSizeLabel = computed(() => {
  return fontSizeOptions.find(o => o.value === subtitleCustomFontSize.value)?.label ?? `${subtitleCustomFontSize.value}px`
})
const currentFontColorLabel = computed(() => {
  return fontColorOptions.find(o => o.value === subtitleFontColor.value)?.label ?? '白'
})

const selectSubtitleFontSize = (size: number) => {
  subtitleCustomFontSize.value = size
}

// 滑桿拖曳時即時更新字幕字體大小（限制在 MIN~MAX 範圍內）
const onSubtitleFontSizeInput = (e: Event) => {
  const value = Number((e.target as HTMLInputElement).value)
  if (Number.isNaN(value)) return
  subtitleCustomFontSize.value = Math.min(
    SUBTITLE_FONT_SIZE_MAX,
    Math.max(SUBTITLE_FONT_SIZE_MIN, value)
  )
}

const selectSubtitleFontColor = (color: string) => {
  subtitleFontColor.value = color
}

const toggleSubtitles = () => {
  subtitlesVisible.value = !subtitlesVisible.value
}

// === 字幕問題回報 ===
const isSubtitleReportOpen = ref(false)
const isSubmittingReport = ref(false)
const { parsedSubtitles, getActiveSubtitleIndex } = useSubtitles()
const originalSubtitleText = ref('')
const currentSubtitleIndex = ref(-1)
const skipSubtitleLookup = ref(false)

const reportForm = reactive({
  startTime: '00:00:00',
  endTime: '00:00:00',
  issueType: 'content_error' as 'content_error' | 'missing',
  correctText: '',
  description: ''
})

/** 將秒數轉為 HH:MM:SS:mmm 格式 */
const secondsToHMS = (totalSeconds: number): string => {
  const safeSec = Math.max(0, totalSeconds)
  const totalMs = Math.round(safeSec * 1000)
  const ms = totalMs % 1000
  const totalS = Math.floor(totalMs / 1000)
  const s = totalS % 60
  const totalM = Math.floor(totalS / 60)
  const m = totalM % 60
  const h = Math.floor(totalM / 60)
  const timeStr = [h, m, s].map(v => String(v).padStart(2, '0')).join(':')
  const msStr = String(ms).padStart(3, '0')
  return `${timeStr}:${msStr}`
}

/** 將時間字串標準化為 HH:MM:SS:mmm 格式（如未含毫秒則自動補上 :000） */
const normalizeTimeToHMSMs = (timeStr: string): string => {
  if (!timeStr) return '00:00:00:000'
  const trimmed = timeStr.trim().replace('.', ':')
  if (!trimmed) return '00:00:00:000'

  const parts = trimmed.split(':')
  if (parts.length === 4) {
    const [h = '00', m = '00', s = '00', ms = '000'] = parts
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}:${s.padStart(2, '0')}:${ms.slice(0, 3).padEnd(3, '0')}`
  }

  // 標準 3 段 HH:MM:SS，自動補上 :000
  if (parts.length === 3) {
    const [h = '00', m = '00', s = '00'] = parts
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}:${s.padStart(2, '0')}:000`
  }

  // 2 段 MM:SS，自動補上 00: 與 :000
  if (parts.length === 2) {
    const [m = '00', s = '00'] = parts
    return `00:${m.padStart(2, '0')}:${s.padStart(2, '0')}:000`
  }

  // 若為純秒數或其他格式，透過 hmsToSeconds 計算後轉回 HH:MM:SS:mmm
  const sec = hmsToSeconds(trimmed)
  return secondsToHMS(sec)
}

/** 將時間字串轉為毫秒字串 */
const hmsToMs = (timeStr: string): string => {
  const sec = hmsToSeconds(timeStr)
  return String(Math.round(sec * 1000))
}

/** 當輸入框失去焦點時，若未含毫秒則自動補齊 :000 */
const onTimeInputBlur = (field: 'startTime' | 'endTime') => {
  const val = reportForm[field]?.trim()
  if (val && val.length >= 5) {
    reportForm[field] = normalizeTimeToHMSMs(val)
  }
}

/** 將 HH:MM:SS.mmm、HH:MM:SS 或 MM:SS 格式轉為秒數 */
const hmsToSeconds = (timeStr: string): number => {
  if (!timeStr) return 0
  const parts = timeStr.trim().split(':').map(Number)
  if (parts.length === 4 && parts.every(n => !isNaN(n))) {
    return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0) + ((parts[3] ?? 0) / 1000)
  }
  if (parts.length === 3 && parts.every(n => !isNaN(n))) {
    return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0)
  }
  if (parts.length === 2 && parts.every(n => !isNaN(n))) {
    return (parts[0] ?? 0) * 60 + (parts[1] ?? 0)
  }
  return 0
}

/** 判斷問題時間軸是否未填寫或兩個時間皆為 00:00:00 */
const isTimeBothZero = computed(() => {
  const s = reportForm.startTime?.trim() || ''
  const e = reportForm.endTime?.trim() || ''
  if (!s || !e) return true
  return hmsToSeconds(s) === 0 && hmsToSeconds(e) === 0
})

/** 判斷問題時間軸是否無效（如未填、皆為 0 或結束早於開始） */
const isTimeInvalid = computed(() => {
  if (isTimeBothZero.value) return 'zero'
  if (reportForm.startTime.length >= 8 && reportForm.endTime.length >= 8) {
    if (hmsToSeconds(reportForm.endTime) < hmsToSeconds(reportForm.startTime)) {
      return 'reversed'
    }
  }
  return null
})

const isReportFormValid = computed(() => {
  // 若兩個時間都為 00:00:00 則視為未填寫不得送出
  if (isTimeBothZero.value) return false
  if (reportForm.startTime.length < 8 || reportForm.endTime.length < 8) return false
  if (hmsToSeconds(reportForm.endTime) < hmsToSeconds(reportForm.startTime)) return false
  // 若為字幕內容有誤，正確字幕為必填
  if (reportForm.issueType === 'content_error' && !reportForm.correctText.trim()) return false
  return true
})

/** 套用特定索引的字幕至表單與原字幕欄位 */
const applySubtitleByIndex = (index: number) => {
  if (!parsedSubtitles.value || !parsedSubtitles.value[index]) return
  currentSubtitleIndex.value = index
  const sub = parsedSubtitles.value[index]!
  reportForm.startTime = secondsToHMS(sub.startTime)
  reportForm.endTime = secondsToHMS(sub.endTime)
  originalSubtitleText.value = sub.text
}

/** 依據輸入的時間區間自動尋找並顯示對應的原字幕 */
const findSubtitleByCurrentTimes = () => {
  if (!parsedSubtitles.value || parsedSubtitles.value.length === 0) {
    originalSubtitleText.value = ''
    currentSubtitleIndex.value = -1
    return
  }

  const startSec = hmsToSeconds(reportForm.startTime)
  const endSec = hmsToSeconds(reportForm.endTime)

  if (startSec === 0 && endSec === 0) {
    originalSubtitleText.value = ''
    currentSubtitleIndex.value = -1
    return
  }

  // 1. 優先尋找開始時間落入的字幕
  const idx = parsedSubtitles.value.findIndex(s => startSec >= s.startTime && startSec < s.endTime)

  // 2. 若無，且結束時間大於開始時間，尋找時間區間內重疊的所有字幕
  if (idx === -1 && endSec > startSec) {
    const overlapping = parsedSubtitles.value.filter(s => s.endTime > startSec && s.startTime < endSec)
    if (overlapping.length > 0) {
      originalSubtitleText.value = overlapping.map(s => s.text).join('\n')
      currentSubtitleIndex.value = parsedSubtitles.value.indexOf(overlapping[0]!)
      return
    }
  }

  if (idx !== -1) {
    currentSubtitleIndex.value = idx
    originalSubtitleText.value = parsedSubtitles.value[idx]!.text
  } else {
    currentSubtitleIndex.value = -1
    originalSubtitleText.value = ''
  }
}

/** 是否有上一段字幕 */
const hasPrevSubtitle = computed(() => {
  if (!parsedSubtitles.value || parsedSubtitles.value.length === 0) return false
  if (currentSubtitleIndex.value > 0) return true
  const startSec = hmsToSeconds(reportForm.startTime)
  return parsedSubtitles.value.some(s => s.startTime < startSec)
})

/** 是否有下一段字幕 */
const hasNextSubtitle = computed(() => {
  if (!parsedSubtitles.value || parsedSubtitles.value.length === 0) return false
  if (currentSubtitleIndex.value >= 0 && currentSubtitleIndex.value < parsedSubtitles.value.length - 1) return true
  const startSec = hmsToSeconds(reportForm.startTime)
  return parsedSubtitles.value.some(s => s.startTime > startSec)
})

/** 切換至上一段字幕 */
const goToPrevSubtitle = () => {
  if (!parsedSubtitles.value || parsedSubtitles.value.length === 0) return
  let targetIndex = -1
  if (currentSubtitleIndex.value > 0) {
    targetIndex = currentSubtitleIndex.value - 1
  } else {
    const startSec = hmsToSeconds(reportForm.startTime)
    for (let i = parsedSubtitles.value.length - 1; i >= 0; i--) {
      if (parsedSubtitles.value[i]!.startTime < startSec) {
        targetIndex = i
        break
      }
    }
  }

  if (targetIndex >= 0) {
    applySubtitleByIndex(targetIndex)
  }
}

/** 切換至下一段字幕 */
const goToNextSubtitle = () => {
  if (!parsedSubtitles.value || parsedSubtitles.value.length === 0) return
  let targetIndex = -1
  if (currentSubtitleIndex.value >= 0 && currentSubtitleIndex.value < parsedSubtitles.value.length - 1) {
    targetIndex = currentSubtitleIndex.value + 1
  } else {
    const startSec = hmsToSeconds(reportForm.startTime)
    for (let i = 0; i < parsedSubtitles.value.length; i++) {
      if (parsedSubtitles.value[i]!.startTime > startSec) {
        targetIndex = i
        break
      }
    }
  }

  if (targetIndex >= 0) {
    applySubtitleByIndex(targetIndex)
  }
}

/** 格式化時間輸入，自動補零與冒號 (HH:MM:SS:mmm) */
const formatTimeInput = (e: Event, field: 'startTime' | 'endTime') => {
  const input = e.target as HTMLInputElement
  const raw = input.value.replace(/[^0-9]/g, '').slice(0, 9)
  let formatted = ''
  for (let i = 0; i < raw.length; i++) {
    if (i === 2 || i === 4 || i === 6) formatted += ':'
    formatted += raw[i]
  }
  reportForm[field] = formatted
}

// 監聽時間輸入變化，自動更新原字幕內容
watch(
  [() => reportForm.startTime, () => reportForm.endTime],
  ([newStart, newEnd]) => {
    if (skipSubtitleLookup.value) return
    if (newStart && newStart.length >= 8) {
      findSubtitleByCurrentTimes()
    } else if (hmsToSeconds(newStart) === 0 && hmsToSeconds(newEnd) === 0) {
      originalSubtitleText.value = ''
      currentSubtitleIndex.value = -1
    }
  }
)

const openSubtitleReport = () => {
  // 關閉設定選單
  isSettingsOpen.value = false
  // 暫停影片
  if (player) player.pause()

  // 重置表單
  reportForm.issueType = 'content_error'
  reportForm.correctText = ''
  reportForm.description = ''

  // 取得當前播放時間並自動帶入當前段落字幕
  const curTime = player ? (player.currentTime() ?? 0) : 0
  const activeIdx = getActiveSubtitleIndex(curTime)

  if (activeIdx !== -1 && parsedSubtitles.value[activeIdx]) {
    applySubtitleByIndex(activeIdx)
    reportForm.issueType = 'content_error'
  } else {
    currentSubtitleIndex.value = -1
    originalSubtitleText.value = ''
    reportForm.issueType = 'missing'
    if (curTime > 0) {
      const timeStr = secondsToHMS(curTime)
      reportForm.startTime = timeStr
      reportForm.endTime = timeStr
    } else {
      reportForm.startTime = '00:00:00:000'
      reportForm.endTime = '00:00:00:000'
    }
  }

  // 開啟 Modal
  isSubtitleReportOpen.value = true
}

const closeSubtitleReport = () => {
  isSubtitleReportOpen.value = false
}

/** 填入目前播放時間及對應字幕 */
const fillCurrentTime = () => {
  if (!player) return
  const curTime = player.currentTime() ?? 0
  const activeIdx = getActiveSubtitleIndex(curTime)

  if (activeIdx !== -1 && parsedSubtitles.value[activeIdx]) {
    applySubtitleByIndex(activeIdx)
    reportForm.issueType = 'content_error'
  } else {
    currentSubtitleIndex.value = -1
    originalSubtitleText.value = ''
    reportForm.issueType = 'missing'
    const timeStr = secondsToHMS(curTime)
    reportForm.startTime = timeStr
    reportForm.endTime = timeStr
  }
}

const submitSubtitleReport = async () => {
  if (!isReportFormValid.value || isSubmittingReport.value) return

  // 送出前自動標準化時間格式，若未填毫秒自動補上 :000
  reportForm.startTime = normalizeTimeToHMSMs(reportForm.startTime)
  reportForm.endTime = normalizeTimeToHMSMs(reportForm.endTime)

  isSubmittingReport.value = true
  try {
    const issueTypeStr = reportForm.issueType === 'content_error' ? '字幕內容有誤' : '此段沒有字幕'
    const captionText = reportForm.correctText.trim() || (reportForm.issueType === 'missing' ? '此段沒有字幕' : '')

    const payload: CaptionReportRequest = {
      type: 'caption',
      video_code: props.videoCode || '',
      course_name: props.courName || props.courseName || '',
      student_id: authStore.user?.studentpid || '',
      course_seq: Number(props.courseSeq) || 0,
      caption_start_ms: hmsToMs(reportForm.startTime),
      caption_end_ms: hmsToMs(reportForm.endTime),
      caption_issue_type: issueTypeStr,
      caption_text: captionText,
      ...(reportForm.description.trim() ? { caption_note: reportForm.description.trim() } : {})
    }

    const response = await backendApi.post<ReportApiResponse>('/reports', payload)

    if (response.data?.success) {
      toast.add({
        severity: 'success',
        summary: '回報已送出',
        detail: response.data.message || '感謝您的字幕回饋，我們將盡快進行審核。',
        life: 4000
      })
      closeSubtitleReport()
    } else {
      // 後端原始訊息僅輸出至 console，不顯示給使用者
      console.warn('[SubtitleReport] 送出失敗:', response.data)
      toast.add({
        severity: 'error',
        summary: '回報失敗',
        detail: '送出失敗，請稍後再試。',
        life: 4000
      })
    }
  } catch (error: any) {
    console.error('[SubtitleReport] 送出失敗:', error)
    toast.add({
      severity: 'error',
      summary: '回報失敗',
      detail: '送出失敗，請稍後再試。',
      life: 4000
    })
  } finally {
    isSubmittingReport.value = false
  }
}

// 監聽父層 initialQuality 變更（自動 fallback 後同步 UI）
watch(() => props.initialQuality, (newQ: 'HD' | 'SD' | undefined) => {
  if (newQ && newQ !== selectedQuality.value) {
    selectedQuality.value = newQ
  }
})

const selectQuality = (quality: 'HD' | 'SD') => {
  selectedQuality.value = quality
  emit('quality-change', quality)
  isSettingsOpen.value = false
}

const selectPlaybackRate = (rate: number) => {
  currentPlaybackRate.value = rate
  if (player) {
    player.playbackRate(rate)
  }
  isSettingsOpen.value = false
}

// 點擊選單外部時關閉選單
const handleGlobalClick = (e: MouseEvent) => {
  if (!isSettingsOpen.value) return
  const target = e.target as HTMLElement
  if (target.closest('.settings-menu-container') || target.closest('.vjs-settings-button')) {
    return
  }
  isSettingsOpen.value = false
}

// 監聽 isSettingsOpen 控制使用者活躍度回報與按鈕樣式同步
watch(isSettingsOpen, (open: boolean) => {
  const settingsBtn = document.querySelector('.vjs-settings-button')
  if (settingsBtn) {
    if (open) {
      settingsBtn.classList.add('vjs-settings-active')
    } else {
      settingsBtn.classList.remove('vjs-settings-active')
    }
  }

  if (open && player) {
    player.reportUserActivity({} as any)
    settingsActivityInterval = setInterval(() => {
      player?.reportUserActivity({} as any)
    }, 2000)
  } else {
    if (settingsActivityInterval) {
      clearInterval(settingsActivityInterval)
      settingsActivityInterval = null
    }
  }
})

// 設定選單的高度上限：小螢幕上選單比影片高，標題列不得跑出畫面上方
const settingsMenuRef = ref<HTMLElement | null>(null)
const settingsMenuMaxHeight = ref<number | null>(null)
const settingsMenuStyle = computed(() => {
  const maxHeight = settingsMenuMaxHeight.value
  return maxHeight === null ? undefined : { maxHeight: `${maxHeight}px` }
})
let settingsMenuResizeObserver: ResizeObserver | null = null

// 只量播放器的矩形與選單的 CSS bottom，不量選單本身的矩形（開啟動畫有 transform）
const updateSettingsMenuMaxHeight = () => {
  const menuEl = settingsMenuRef.value
  const playerEl = menuEl?.closest('.video-js')
  if (!menuEl || !playerEl) return
  const offset = parseFloat(getComputedStyle(menuEl).bottom) || 0
  settingsMenuMaxHeight.value = getSettingsMenuMaxHeight(
    playerEl.getBoundingClientRect().bottom,
    offset,
  )
}

const stopTrackingSettingsMenu = () => {
  window.removeEventListener('scroll', updateSettingsMenuMaxHeight)
  window.removeEventListener('resize', updateSettingsMenuMaxHeight)
  settingsMenuResizeObserver?.disconnect()
  settingsMenuResizeObserver = null
  settingsMenuMaxHeight.value = null
}

watch(isSettingsOpen, async (open: boolean) => {
  if (!open) {
    stopTrackingSettingsMenu()
    return
  }
  await nextTick()
  // 開啟後同一個 tick 內關閉或卸載時，不再加上監聽
  if (!isSettingsOpen.value || isUnmounted) return
  updateSettingsMenuMaxHeight()
  window.addEventListener('scroll', updateSettingsMenuMaxHeight, { passive: true })
  window.addEventListener('resize', updateSettingsMenuMaxHeight)
  const playerEl = settingsMenuRef.value?.closest('.video-js')
  if (playerEl && typeof ResizeObserver !== 'undefined') {
    settingsMenuResizeObserver?.disconnect()
    settingsMenuResizeObserver = new ResizeObserver(updateSettingsMenuMaxHeight)
    settingsMenuResizeObserver.observe(playerEl)
  }
})

onUnmounted(stopTrackingSettingsMenu)

// 合併判斷：原生全螢幕或模擬全螢幕
const isAnyFullscreen = computed(() => isNativeFullscreen.value || !!props.isFakeFullscreen)

// 音量 OSD 相關
const showVolumeOSD = ref(false)
const currentVolume = ref(100)
let volumeOSDTimer: ReturnType<typeof setTimeout> | null = null

const showVolumeIndicator = () => {
  showVolumeOSD.value = true
  if (volumeOSDTimer) clearTimeout(volumeOSDTimer)
  volumeOSDTimer = setTimeout(() => {
    showVolumeOSD.value = false
  }, 1500)
}

// 網路錯誤自動重連相關
const isNetworkReconnecting = ref(false)
const networkRetryCount = ref(0)
const MAX_NETWORK_RETRIES = 5
let networkRetryTimeout: ReturnType<typeof setTimeout> | null = null
// 待接續的進度與播放狀態（一次性、非響應式）
// time 為 0 但曾按下播放（playing: true）時也要接續，否則切換畫質後會停在暫停狀態
let pendingResume: { time: number, playing: boolean } | null =
  typeof props.resumeState?.time === 'number'
    && Number.isFinite(props.resumeState.time)
    && (props.resumeState.time > 0 || (props.resumeState.time === 0 && props.resumeState.playing === true))
    ? { time: props.resumeState.time, playing: !!props.resumeState.playing }
    : null
// 使用者最近一次的播放意圖，由 play/pause 事件追蹤（錯誤當下 paused() 已為 true，不能拿來判斷）
// 接手畫質切換的新播放器沿用待接續紀錄的播放狀態
let userWantsPlay = pendingResume?.playing ?? false
// 是否處於網路重連序列（期間以 userWantsPlay 決定要不要接續播放）
let inRetrySequence = false
// 網路錯誤後瀏覽器會補送 pause 事件，在使用者再次按下播放前忽略它
let suppressPauseUntilPlay = false

// 防呆機制相關
const watermarkVisible = ref(true)
const isFirstShow = ref(true)
const watermarkEl = ref<HTMLElement | null>(null)
/** 每次掛載隨機產生的 class，讓外部既成的 CSS 選擇器失效 */
const watermarkClass = `wm-${Math.random().toString(36).slice(2, 10)}`
let watermarkObserver: MutationObserver | null = null
let watermarkInterval: ReturnType<typeof setInterval> | null = null
let watermarkHighlightTimeout: ReturnType<typeof setTimeout> | null = null

// 浮水印時程與偵測門檻
const WATERMARK_SHOW_MS = 3 * 60 * 1000 // 顯示 3 分鐘
const WATERMARK_HIDE_MIN_MS = 6 * 60 * 1000 // 隱藏最短 6 分鐘
const WATERMARK_HIDE_MAX_MS = 10 * 60 * 1000 // 隱藏最長 10 分鐘
const WATERMARK_GRACE_MS = 2000 // 切換點前後不判定
const WATERMARK_SETTLE_MS = 2000 // 顯示後穩定時間，之後才開始偵測
const WATCHDOG_STALL_MS = 5000 // 偵測迴圈停止超過此時間即列為可疑
const WATCHDOG_CONFIRM_MS = 5000 // 可疑狀態持續超過此時間即判定竄改

// 偵測狀態（刻意使用非響應式變數，避免被 Vue DevTools 修改）
let watermarkContainer: HTMLElement | null = null
let watermarkArea: PictureBox = { left: 0, top: 0, width: 100, height: 100 } // 浮水印可放置的範圍（播放器的百分比）：影片實際畫面
/** 上次夾回位置的時間；top/left 的 CSS transition 為 1s，故 1500ms 內不判定超出範圍 */
let lastClampAt = 0
/** 連續夾回開始的時間；連續夾回超過 WATERMARK_CLAMP_BURST_MAX_MS 後不再略過超出範圍的判定 */
let clampBurstStartedAt = 0
const WATERMARK_CLAMP_BURST_MAX_MS = 10000
const WATERMARK_CLAMP_SETTLE_MS = 1500
/** 記錄一次夾回；與上次夾回相隔 1.5 秒以上時，連續夾回從這次重新起算 */
const markClamped = (now: number) => {
  if (now - lastClampAt >= WATERMARK_CLAMP_SETTLE_MS) clampBurstStartedAt = now
  lastClampAt = now
}
let isUnmounted = false

/**
 * DASH 連結向 ClearKey 授權。拿不到授權時瀏覽器只會一直等金鑰、不會報錯，
 * 所以當成網路錯誤，交給既有的換連結與重試。換成 HLS 或 mp4 連結時，關掉還在進行的 DASH 授權。
 */
const licenseFor = (src: string) => {
  if (streamKind(src) !== 'dash') {
    clearKey?.close()
    return
  }
  if (!videoPlayer.value) return
  clearKey ??= createClearKey(videoPlayer.value)
  clearKey.setLink(src).catch((err: unknown) => {
    console.warn('[ClearKey] 授權失敗', err)
    if (!isUnmounted && player && !player.error()) player.error({ code: 2, message: '影片授權失敗' } as any)
  })
}
let watermarkExpectation: WatermarkExpectation | null = null
let isProtectionActive = false
let isProtectionReady = false
let cycleStartedAt = 0
/** 當輪隱藏時間（每輪重抽；驅動與偵測共用同一數值，避免誤判） */
let currentHideMs = randomHideMs(WATERMARK_HIDE_MIN_MS, WATERMARK_HIDE_MAX_MS)
let shownByGuardAt = 0
let lastIntervalTickAt = 0
let stallSuspectedAt = 0

// 浮水印顏色相關
const WATERMARK_COLOR_DEFAULT = 'rgba(255, 255, 255, 0.38)'
const WATERMARK_COLOR_HIGHLIGHT = 'rgba(255, 163, 3, 0.61)'
const watermarkColor = ref(WATERMARK_COLOR_DEFAULT)

// 浮水印動態位置
const watermarkPosition = ref({ top: '3%', left: '3%' })

// 浮水印樣式以 inline style 綁定（不依賴固定 class，配合隨機 class 防止外部 CSS 覆寫）
const watermarkStyle = computed(() => ({
  position: 'absolute' as const,
  top: watermarkPosition.value.top,
  left: watermarkPosition.value.left,
  color: watermarkColor.value,
  fontSize: '1.5rem',
  fontWeight: 'bold',
  pointerEvents: 'none' as const,
  zIndex: 999,
  userSelect: 'none' as const,
  whiteSpace: 'nowrap' as const,
  forcedColorAdjust: 'none',
  transition: 'top 1s ease-in-out, left 1s ease-in-out',
}))

// 偵測是否為行動裝置尺寸與方向
const isMobile = ref(false)
const isPortrait = ref(false)
let portraitMediaQuery: MediaQueryList | null = null
let mobileMediaQuery: MediaQueryList | null = null

// const showOrientationPrompt = computed(() => isMobile.value && isPortrait.value)
const showOrientationPrompt = computed(() => false) // 暫時關閉直向轉橫向提示遮罩
const wasPlayingBeforeOrientation = ref(false)

watch(showOrientationPrompt, (show: boolean) => {
  if (import.meta.client) {
    if (show) {
      document.body.style.overflow = 'hidden'
      if (player && !player.paused()) {
        wasPlayingBeforeOrientation.value = true
        player.pause()
      } else {
        wasPlayingBeforeOrientation.value = false
      }
    } else {
      document.body.style.overflow = ''
      if (wasPlayingBeforeOrientation.value && player) {
        player.play()
        wasPlayingBeforeOrientation.value = false
      }
    }
  }
})

const checkMobileAndOrientation = () => {
  isMobile.value = window.innerWidth < 1024
  // 判斷是否為直向 (高度大於寬度視為直向)
  isPortrait.value = window.innerHeight > window.innerWidth
}

// matchMedia 變化處理：使用 requestAnimationFrame 確保視窗尺寸與佈局已完全更新
const handleMediaChange = () => {
  requestAnimationFrame(() => {
    checkMobileAndOrientation()
  })
}

// 偵測是否為 Apple 裝置（macOS / iOS）
const isAppleDevice = computed(() => {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /Macintosh|MacIntel|iPhone|iPad|iPod/.test(ua)
})

// === 鍵盤快捷鍵控制 ===
const handleKeydown = (e: KeyboardEvent) => {
  // 避免在輸入框內觸發快捷鍵
  const tag = (e.target as HTMLElement)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return
  if (!player) return

  switch (e.key) {
    case 'ArrowLeft':
      e.preventDefault()
      player.currentTime(Math.max((player.currentTime() ?? 0) - 10, 0))
      break
    case 'ArrowRight':
      e.preventDefault()
      player.currentTime(Math.min((player.currentTime() ?? 0) + 10, player.duration() ?? Infinity))
      break
    case 'ArrowUp': {
      e.preventDefault()
      const volUp = Math.min((player.volume() ?? 1) + 0.05, 1)
      player.volume(volUp)
      player.muted(false)
      currentVolume.value = Math.round(volUp * 100)
      showVolumeIndicator()
      break
    }
    case 'ArrowDown': {
      e.preventDefault()
      const volDown = Math.max((player.volume() ?? 1) - 0.05, 0)
      player.volume(volDown)
      currentVolume.value = Math.round(volDown * 100)
      showVolumeIndicator()
      break
    }
    case ' ':
      e.preventDefault()
      if (player.paused()) {
        player.play()
      } else {
        player.pause()
      }
      break
  }
}

onMounted(() => {
  checkMobileAndOrientation()
  // 使用 matchMedia 監控方向與裝置尺寸變化，比 resize/orientationchange 更精準
  portraitMediaQuery = window.matchMedia('(orientation: portrait)')
  mobileMediaQuery = window.matchMedia('(max-width: 1023px)')
  portraitMediaQuery.addEventListener('change', handleMediaChange)
  mobileMediaQuery.addEventListener('change', handleMediaChange)
  // 保留 resize 作為 fallback
  window.addEventListener('resize', checkMobileAndOrientation)

  // 註冊鍵盤快捷鍵
  window.addEventListener('keydown', handleKeydown)
  // 註冊點擊外部關閉設定選單
  window.addEventListener('click', handleGlobalClick)

  if (videoPlayer.value) {
    // 切片金鑰要帶清單回應給的一次性 token（見 utils/hlsKeyToken.ts）
    installKeyTokenHooks((videojs as unknown as { Vhs?: Parameters<typeof installKeyTokenHooks>[0] }).Vhs)
    // MediaKeys 要在 Video.js 開始放入加密段落前就掛上
    licenseFor(props.src)
    player = videojs(videoPlayer.value, {
      controls: true,
      playbackRates: [0.75, 1, 1.25, 1.5, 1.75, 2],
      controlBar: {
        playbackRateMenuButton: false,
        skipButtons: {
          forward: 10,
          backward: 10
        },
        pictureInPictureToggle: false
      },
      fluid: true,
      // 拖曳進度條時重畫進度條，讓它跟著滑鼠（見 utils/seekBarDrag.ts）
      enableSmoothSeeking: true,
      sources: [sourceFor(props.src)],
      poster: props.poster,
      html5: {
        vhs: vhsOptions(navigator.userAgent)
      }
    }, () => {
      // Player ready - 新增自訂按鈕
      isPlayerReady.value = true
      addCustomButtons()

      // 拖曳進度條時只移動進度條，放開才跳轉一次
      const progressControl = player?.getDescendant('ControlBar', 'ProgressControl')
      if (progressControl) deferSeekWhileDragging(progressControl as unknown as Parameters<typeof deferSeekWhileDragging>[0])

      // 啟動浮水印防竄改保護
      if (props.watermarkText) {
        // 使用 nextTick 確保 Teleport 已經將浮水印掛載到 DOM 上
        nextTick(() => {
          initWatermarkProtection()
        })
      }
    })

    // 監聽 Video.js 全螢幕狀態變更
    player.on('fullscreenchange', () => {
      isNativeFullscreen.value = player?.isFullscreen() ?? false
      measurePlayerHeight()
    })

    // 建立後先量測一次，並監聽播放器根元素尺寸變化（不使用 contentRect，fluid 播放器的高度來自 padding-top）
    measurePlayerHeight()
    const playerRootEl = player.el?.()
    if (playerRootEl && typeof ResizeObserver !== 'undefined') {
      playerResizeObserver = new ResizeObserver(() => measurePlayerHeight())
      playerResizeObserver.observe(playerRootEl, { box: 'border-box' })
    }
    // 影片原始比例要到載入中繼資料後才知道（切換畫質時也會再觸發），重算字幕的黑邊位移
    player.on('loadedmetadata', () => measurePlayerHeight())

    if (props.refreshLink) {
      // 控制列、大播放鈕與快捷鍵都呼叫 player.play()，在這裡攔下才能搶在 video 元素之前換連結
      const startPlayback = player.play.bind(player)
      player.play = () => (isLinkStale() ? requestNewLink(true).then(() => undefined) : startPlayback())
      linkCheckTimer = setInterval(checkLinkOnTimer, LINK_CHECK_INTERVAL_MS)
      document.addEventListener('visibilitychange', handleVisibilityChange)
      // VHS 的事件送在 tech 上，不會轉給 player；tech 要等 ready 才建好
      player.ready(() => player?.tech({ IWillNotUseThisInPlugins: true })?.on('retryplaylist', handleRetryPlaylist))
      player.on('loadedmetadata', () => { keyRejectionRefreshes = 0 })
    }

    player.on('play', () => {
      // 耳機、鎖定畫面的播放不經過 player.play()，要在這裡補攔
      if (isLinkStale()) {
        player?.pause()
        void requestNewLink(true)
        return
      }
      idleSince = null
    })
    player.on(['pause', 'ended'], () => {
      idleSince ??= Date.now()
    })
    player.on('seeking', refreshIfStale)

    player.on('timeupdate', () => {
      // 等待接續時元素的時間會是 0，頁面拿來存進度就會把真正的進度丟掉
      emit('timeupdate', pendingResume?.time ?? player?.currentTime())
      checkWatermarkWatchdog()
    })

    player.on('ended', () => {
      emit('ended')
    })

    player.on('loadedmetadata', () => {
      // 🔍 Debug: 印出影片原始解析度與播放器顯示尺寸，用於排查畫質模糊問題
      const videoEl = player?.tech?.({ IWillNotUseThisInPlugins: true })?.el() as HTMLVideoElement | undefined
      if (videoEl) {
        console.log(
          `[VideoPlayer] 影片原始解析度: ${videoEl.videoWidth} x ${videoEl.videoHeight}`,
          `| 播放器顯示尺寸: ${videoEl.clientWidth} x ${videoEl.clientHeight}`,
          `| 縮放比: ${(videoEl.clientWidth / videoEl.videoWidth).toFixed(2)}x`
        )
      }
      // 接續畫質切換前的進度與播放狀態（僅一次）
      if (pendingResume && player) {
        const resume = pendingResume
        pendingResume = null
        const duration = player.duration()
        const target =
          typeof duration === 'number' && Number.isFinite(duration) && duration > 0
            ? Math.min(resume.time, duration)
            : resume.time
        // 進度為 0 時不需要 seek
        if (resume.time > 0) player.currentTime(target)
        // 目標已在片尾時不呼叫 play()，否則已結束的媒體會從 0:00 重新播放
        const atEnd =
          typeof duration === 'number' && Number.isFinite(duration) && duration > 0 && target >= duration
        const shouldPlay = inRetrySequence ? userWantsPlay : resume.playing
        if (shouldPlay && !atEnd) {
          player.play()?.catch(() => { })
        }
      }
      emit('loadedmetadata', player?.duration() || 0)
    })

    // 追蹤使用者的播放意圖
    player.on('play', () => {
      userWantsPlay = true
      suppressPauseUntilPlay = false
    })

    player.on('pause', () => {
      if (!suppressPauseUntilPlay) userWantsPlay = false
    })

    // 強化 play/pause 狀態同步，避免圖示卡住無法切換
    player.on(['play', 'playing'], () => {
      if (player) {
        player.removeClass('vjs-paused')
        player.addClass('vjs-playing')
      }
    })

    player.on(['pause', 'ended'], () => {
      if (player) {
        player.removeClass('vjs-playing')
        player.addClass('vjs-paused')
      }
    })

    // 監聽影片錯誤並啟動自動重連或通知父層
    player.on('error', () => {
      const error = player?.error()
      if (!error) return
      // 連結可能已失效（到期，或 session 先被清掉），重試同一條或切到同批的另一畫質都不會成功，先換一次新連結
      if (props.refreshLink && (isLinkExpired() || Date.now() - errorRefreshAt >= ERROR_REFRESH_INTERVAL_MS)) {
        errorRefreshAt = Date.now()
        // 錯誤當下 paused() 已是 true，瀏覽器也會補送 pause，要不要接續播放得看使用者的意圖
        inRetrySequence = true
        suppressPauseUntilPlay = true
        void requestNewLink(false).then((swapped) => {
          if (!swapped && !isUnmounted && player?.error()) handleMediaError(error.code)
        })
        return
      }
      handleMediaError(error.code)
    })

    // 字幕字體大小：直接使用使用者選擇的 subtitleCustomFontSize
    // 使用 watchEffect 自動同步
    watchEffect(() => {
      subtitleFontSize.value = subtitleCustomFontSize.value
    })

  }
})

/**
 * 新增自訂控制列按鈕
 */
//播放器全螢幕 icon
const fullscreenSvg = `
  <span class="vjs-icon-placeholder" aria-hidden="true">
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="15 3 21 3 21 9"/>
      <polyline points="9 21 3 21 3 15"/>
      <line x1="21" x2="14" y1="3" y2="10"/>
      <line x1="3" x2="10" y1="21" y2="14"/>
    </svg>
  </span>`

const addCustomButtons = () => {
  if (!player) return

  const controlBar = player.getChild('controlBar')
  if (!controlBar) return

  // 建立劇院模式按鈕（電腦版顯示）
  const theaterBtn = document.createElement('button')
  theaterBtn.className = 'vjs-control vjs-button vjs-theater-button vjs-desktop-only'
  theaterBtn.setAttribute('type', 'button')
  theaterBtn.setAttribute('title', '劇院模式')
  theaterBtn.setAttribute('aria-label', '劇院模式')
  // 使用 RectangleHorizontal SVG
  theaterBtn.innerHTML = `
    <span class="vjs-icon-placeholder" aria-hidden="true">
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect width="20" height="12" x="2" y="6" rx="2"/>
      </svg>
    </span>`
  theaterBtn.addEventListener('click', () => {
    emit('toggle-theater')
  })

  // 建立設定按鈕（齒輪圖示）
  const settingsBtn = document.createElement('button')
  settingsBtn.className = 'vjs-control vjs-button vjs-settings-button'
  if (isSettingsOpen.value) {
    settingsBtn.classList.add('vjs-settings-active')
  }
  settingsBtn.setAttribute('type', 'button')
  settingsBtn.setAttribute('title', '設定')
  settingsBtn.setAttribute('aria-label', '設定')
  // 使用 Settings / Gear SVG
  settingsBtn.innerHTML = `
    <span class="vjs-icon-placeholder" aria-hidden="true">
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>
        <circle cx="12" cy="12" r="3"/>
      </svg>
    </span>`

  settingsBtn.addEventListener('click', (e: Event) => {
    e.preventDefault()
    e.stopPropagation()
    isSettingsOpen.value = !isSettingsOpen.value
    if (isSettingsOpen.value) {
      currentMenu.value = 'main'
    }
  })

  // 將按鈕加入控制列
  const controlBarEl = controlBar.el()
  const fullscreenBtn = controlBarEl.querySelector('.vjs-fullscreen-control')
  if (fullscreenBtn) {
    // 插入到全螢幕按鈕前
    controlBarEl.insertBefore(settingsBtn, fullscreenBtn)
    controlBarEl.insertBefore(theaterBtn, fullscreenBtn)

    // Apple 裝置：攔截全螢幕按鈕，改為模擬全螢幕
    if (isAppleDevice.value) {
      const clonedBtn = fullscreenBtn.cloneNode(true) as HTMLElement
      // 替換為模擬全螢幕圖示（Maximize SVG）
      clonedBtn.innerHTML = fullscreenSvg
      clonedBtn.setAttribute('title', '全螢幕')
      clonedBtn.setAttribute('aria-label', '全螢幕')
      clonedBtn.classList.add('vjs-fake-fullscreen-button')
      fullscreenBtn.parentNode?.replaceChild(clonedBtn, fullscreenBtn)
      clonedBtn.addEventListener('click', (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        emit('toggle-fake-fullscreen')
      })
    }
  } else {
    // 否則直接附加到最後
    controlBarEl.appendChild(theaterBtn)
    controlBarEl.appendChild(settingsBtn)
  }

  // 點擊控制列按鈕後自動移除焦點，避免 Video.js 攔截鍵盤事件（如音量上下鍵）
  controlBarEl.addEventListener('mouseup', () => {
    requestAnimationFrame(() => {
      const focused = document.activeElement as HTMLElement
      if (focused && controlBarEl.contains(focused)) {
        focused.blur()
      }
    })
  })
}

/**
 * 網路錯誤自動重連機制
 * 當偵測到網路錯誤 (MediaError code 2) 時，自動嘗試重新載入影片
 * 使用指數退避策略：2s, 4s, 8s, 16s, 32s
 */
const handleNetworkError = () => {
  // 重試會重新載入來源，先保留錯誤前的進度與播放狀態
  if (!pendingResume && player && (player.currentTime() ?? 0) > 0) {
    pendingResume = { time: player.currentTime() ?? 0, playing: userWantsPlay }
  }

  inRetrySequence = true

  if (networkRetryCount.value >= MAX_NETWORK_RETRIES) {
    // 已達最大重試次數，通知父層嘗試其他畫質
    isNetworkReconnecting.value = true
    emit('play-error')
    return
  }

  isNetworkReconnecting.value = true
  networkRetryCount.value++

  const delay = Math.pow(2, networkRetryCount.value) * 1000 // 指數退避: 2s, 4s, 8s...

  networkRetryTimeout = setTimeout(() => {
    if (!player) return

    // 等待期間連結到期了，不再重新載入舊連結
    if (isLinkExpired()) {
      void requestNewLink(false)
      return
    }

    // 記住當前播放位置以便重連後恢復
    const currentTime = player.currentTime() ?? 0

    // 清除 error 狀態以便重新載入
    player.error(null as any)

    // 重新載入影片來源
    switchSource(props.src)
    licenseFor(props.src)

    // 等待影片載入成功後恢復播放位置
    player.one('loadedmetadata', () => {
      if (player && currentTime > 0) {
        player.currentTime(currentTime)
      }
    })

    // 成功載入後清除重連狀態
    player.one('canplay', () => {
      isNetworkReconnecting.value = false
      networkRetryCount.value = 0
      if (userWantsPlay) {
        player?.play()?.catch(() => {
          // 忽略自動播放限制
        })
      }
      inRetrySequence = false
    })

    // 若再次失敗，error 事件會再觸發 handleNetworkError
    if (!feedsSourceElements(props.src)) player.load()
  }, delay)
}

const feedsSourceElements = (src: string) =>
  vhsFeedsSourceElements(videojs.browser, navigator.userAgent, streamKind(src))

// 連結在 src 屬性上，Safari 走 MSE 時則在 <source> 裡，兩種都拿掉，load() 之後元素才會放掉舊的媒體
const emptyMediaElement = (videoEl: HTMLVideoElement) => {
  videoEl.querySelectorAll('source').forEach(source => source.remove())
  videoEl.removeAttribute('src')
  videoEl.load()
}

// 已經載入過的 <video> 不會改選後來加的 <source>，VHS 用 <source> 時要先清空元素，否則會卡在舊的 MediaSource。
// 之後也不能 player.load()：有 VHS 時它只是用同一個來源再 src() 一次，會再加一組 <source>，元素就退回原生播放清單網址
const switchSource = (src: string) => {
  if (!player) return
  if (feedsSourceElements(src)) {
    emptyMediaElement(player.tech({ IWillNotUseThisInPlugins: true }).el() as HTMLVideoElement)
  }
  player.src(sourceFor(src))
}

const cleanUpNetworkRetry = () => {
  if (networkRetryTimeout) {
    clearTimeout(networkRetryTimeout)
    networkRetryTimeout = null
  }
  inRetrySequence = false
  suppressPauseUntilPlay = false
}

const handleMediaError = (code?: number) => {
  // MediaError.MEDIA_ERR_NETWORK === 2
  if (code === 2) {
    // 錯誤後瀏覽器會補送 pause 事件，先擋住以免誤判成使用者暫停
    suppressPauseUntilPlay = true
    handleNetworkError()
  } else {
    // 非網路錯誤（解碼失敗、格式不支援等），直接通知父層嘗試其他畫質
    emit('play-error')
  }
}

/**
 * 播放連結換新：連結快到期或閒置太久時先換，不讓瀏覽器碰到過期連結。
 * Safari 碰到過期連結會每分鐘重試數千次，頁面也不一定收得到 error，所以不能等出錯才處理。
 * 只換 src、沿用同一個 video 元素，才不會跳出全螢幕；iOS 上播放過的元素也不會失去播放許可。
 */
let idleSince: number | null = Date.now() // 開始閒置（暫停或還沒播放）的時間，播放中為 null
let linkRefresh: Promise<boolean> | null = null // 進行中的換新，同一時間只會有一個
let playAfterLinkRefresh = false // 換好連結後要開始播放（學員已按下播放）
let errorRefreshAt = -Infinity // 上次因出錯而換連結的時間
let keyRejectionRefreshes = 0 // 金鑰被拒而換連結、之後還沒載入成功的次數
const MAX_KEY_REJECTION_REFRESHES = 3
let linkCheckTimer: ReturnType<typeof setInterval> | null = null

const isLinkExpired = () => props.linkExpiresAt != null && Date.now() >= props.linkExpiresAt

// 已播完的影片重新載入後不再是結束狀態，接續片尾會不播放，所以要從頭開始
const resumeTimeOf = (state: { time: number }) => (player?.ended() ? 0 : state.time)

const isLinkStale = () =>
  !!props.refreshLink
  && isPlayLinkStale({ expiresAt: props.linkExpiresAt ?? null, idleSince, now: Date.now() })

// 拿掉過期連結並記住進度，之後按播放時 player.play() 會先取新連結再接續
const stopUsingExpiredLink = () => {
  const videoEl = player?.tech?.({ IWillNotUseThisInPlugins: true })?.el() as HTMLVideoElement | undefined
  const state = getPlaybackState()
  if (!player || !state || !videoEl) return
  if (!videoEl.hasAttribute('src') && !videoEl.querySelector('source')) return // 元素上已經沒有連結
  pendingResume = { time: resumeTimeOf(state), playing: false }
  emit('link-removed')

  // 出錯畫面與重新連線遮罩會藏起播放鈕
  cleanUpNetworkRetry()
  isNetworkReconnecting.value = false
  networkRetryCount.value = 0
  if (player.error()) player.error(null as any)

  const removeLink = () => {
    emptyMediaElement(videoEl)
    player?.hasStarted(false) // load() 後控制列的時間會歸零，改顯示中央的大播放鈕
  }
  // load() 會丟棄還沒送出的 pause 事件，Video.js 會以為還在播放而藏起控制列，所以要等暫停完成
  if (player.paused()) {
    removeLink()
  } else {
    player.one('pause', removeLink)
    player.pause()
  }
}

const handleLinkRefreshFailed = () => {
  const expired = isLinkExpired()
  // 連結還能用，學員也沒有在等：之後再試，不打擾學員
  if (!expired && !playAfterLinkRefresh) return

  if (expired) stopUsingExpiredLink()
  toast.add({
    severity: 'warn',
    summary: '無法更新播放連結',
    detail: '請確認網路連線後，再按一次播放。',
    life: 5000
  })
}

// 回傳是否換上了不同的連結。同一秒內產生的連結與原本相同，src 沒變就不會重新載入
const fetchNewLink = async (): Promise<boolean> => {
  const oldSrc = props.src
  try {
    await props.refreshLink?.()
    await nextTick() // 等 src 的 watcher 執行，它要讀 linkRefresh 與 playAfterLinkRefresh
    return props.src !== oldSrc
  } catch (err) {
    console.error('更新播放連結失敗:', err)
    if (!isUnmounted) handleLinkRefreshFailed()
    return false
  } finally {
    // iOS 上沒有手勢的元素可能不會載入媒體，不能等 canplay 才收，否則讀取圖示會一直轉
    if (!isUnmounted) player?.removeClass('vjs-waiting')
    linkRefresh = null
    playAfterLinkRefresh = false
  }
}

const requestNewLink = (playAfter: boolean) => {
  playAfterLinkRefresh ||= playAfter
  if (playAfter) player?.addClass('vjs-waiting')
  linkRefresh ??= fetchNewLink()
  return linkRefresh
}

const refreshIfStale = () => {
  if (!isLinkStale()) return false
  void requestNewLink(false)
  return true
}

/**
 * 只有一條播放清單時，VHS 載入失敗不會送 error，只會每隔幾秒重試同一條清單。
 * 金鑰的一次性 token 用過就失效（見 utils/hlsKeyToken.ts）：第一段沒載完就被打斷時，重試帶的是用過的 token，會一直被拒，
 * 要換一條新連結，重新取清單才拿得到新的 token。金鑰沒被拒（切片暫時失敗）時 VHS 自己重試就會好，不換。
 * 換了幾次還是被拒就不是 token 的問題（例如 Referer 被擋），交給頁面切換畫質，只通知一次。
 * 新連結還沒回來時，舊清單還會再被拒幾次，這些不算。
 */
const handleRetryPlaylist = () => {
  if (!takeKeyRejection() || linkRefresh || keyRejectionRefreshes > MAX_KEY_REJECTION_REFRESHES) return
  keyRejectionRefreshes++
  if (keyRejectionRefreshes > MAX_KEY_REJECTION_REFRESHES) {
    emit('play-error')
    return
  }
  void requestNewLink(false)
}

// 卡住緩衝時沒有 timeupdate、暫停時沒有任何事件，所以不能只靠媒體事件檢查
const checkLinkOnTimer = () => {
  if (!player) return
  if (!player.paused()) {
    refreshIfStale()
  } else if (isLinkExpired()) {
    // 暫停中不取新連結，頁面開著不會一直發請求；等學員回來再取
    stopUsingExpiredLink()
  }
}

const handleVisibilityChange = () => {
  if (!document.hidden) refreshIfStale()
}

// 只換連結時，接續目前的進度、速度與畫面狀態（換 src 會讓元素回到暫停、速度回到預設，且不送 pause 事件）
const keepPlaybackAcrossLinkSwap = () => {
  if (!player) return
  const state = getPlaybackState()
  if (state) {
    pendingResume = {
      time: resumeTimeOf(state),
      playing: state.playing || playAfterLinkRefresh
    }
  }
  // 之後的 play() 可能被瀏覽器擋下，控制列的按鈕只聽 pause 事件，要補送才會顯示成可以按播放
  player.trigger('pause')
  idleSince = Date.now()

  player.one('loadedmetadata', () => player?.playbackRate(currentPlaybackRate.value))
  // 暫停中的 loadstart 會讓 Video.js 回到尚未開始的畫面，大播放鈕會蓋在畫面上
  const started = player.hasClass('vjs-has-started')
  player.one(['loadstart', 'loadedmetadata'], () => {
    if (started) player?.hasStarted(true)
  })
}

const pause = () => {
  if (player) {
    player.pause()
  }
  // 換連結途中要求暫停（例如跳到筆記）：換好後不自動播放
  playAfterLinkRefresh = false
  userWantsPlay = false
  if (pendingResume) pendingResume.playing = false
}

const seek = (time: number) => {
  if (player) {
    player.currentTime(time)
  }
  if (pendingResume) pendingResume.time = time
}

// 取得目前播放進度與狀態（尚未套用待接續進度時，回傳該待接續紀錄）
const getPlaybackState = (): { time: number, playing: boolean } | null => {
  if (!player) return null
  // 重試期間 src()+load() 會讓 paused() 變回 true，故改採事件追蹤的播放意圖
  if (pendingResume) {
    return { time: pendingResume.time, playing: inRetrySequence ? userWantsPlay : pendingResume.playing }
  }
  return { time: player.currentTime() ?? 0, playing: inRetrySequence ? userWantsPlay : !player.paused() }
}

defineExpose({
  pause,
  seek,
  getPlaybackState,
  refreshIfStale
})

onUnmounted(() => {
  isUnmounted = true
  window.removeEventListener('resize', checkMobileAndOrientation)
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('click', handleGlobalClick)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  if (linkCheckTimer) clearInterval(linkCheckTimer)
  portraitMediaQuery?.removeEventListener('change', handleMediaChange)
  mobileMediaQuery?.removeEventListener('change', handleMediaChange)
  // 離開播放器時恢復全域 touch-action 為預設值
  if (import.meta.client) {
    document.body.style.touchAction = 'manipulation'
    document.body.style.overflow = ''
  }
  if (settingsActivityInterval) {
    clearInterval(settingsActivityInterval)
    settingsActivityInterval = null
  }
  if (volumeOSDTimer) {
    clearTimeout(volumeOSDTimer)
    volumeOSDTimer = null
  }
  cleanUpNetworkRetry()
  cleanUpWatermarkProtection()
  playerResizeObserver?.disconnect()
  playerResizeObserver = null
  clearKey?.close()
  clearKey = null
  if (player) {
    player.dispose()
  }
})

watch(() => props.src, (newSrc: string) => {
  if (player) {
    // 換課與換畫質由頁面重建播放器，只有換連結會在同一個實例走到這裡
    const isSwappingLink = linkRefresh !== null
    if (isSwappingLink) keepPlaybackAcrossLinkSwap()

    // 切換影片來源時，清除網路重連狀態
    cleanUpNetworkRetry()
    userWantsPlay = isSwappingLink && !!pendingResume?.playing
    isNetworkReconnecting.value = false
    networkRetryCount.value = 0

    // 影片若曾載入失敗會進入 error 狀態，需先清除才能正常載入新影片並恢復控制列功能
    if (player.error()) {
      player.error(null as any)
    }
    switchSource(newSrc)
    licenseFor(newSrc)
    // src 要 1 毫秒後才生效，load() 會先用舊網址重新載入；換連結時絕不能再碰舊連結，src 生效後本來就會載入
    if (!isSwappingLink && !feedsSourceElements(newSrc)) player.load() // 確保載入新來源並重置播放器內部狀態
  }
})

// 模擬全螢幕或劇院模式切換後，等 DOM 更新完再重新量測播放器高度（字幕縮放用）
watch(() => [props.isFakeFullscreen, props.isTheaterMode], () => {
  nextTick(() => measurePlayerHeight())
})

// 監聽劇院模式變化，更新按鈕樣式
watch(() => props.isTheaterMode, (isActive: boolean | undefined) => {
  const theaterBtn = document.querySelector('.vjs-theater-button')
  if (theaterBtn) {
    if (isActive) {
      theaterBtn.classList.add('vjs-theater-active')
    } else {
      theaterBtn.classList.remove('vjs-theater-active')
    }
  }
})

// === 浮水印防竄改保護邏輯 ===
const handleTamperingDetected = (reason: WatermarkTamperReason) => {
  // 發現竄改，立即停止監聽避免無窮迴圈
  cleanUpWatermarkProtection()

  // 停止影片、解除全螢幕
  if (player) {
    player.pause()
    if (player.isFullscreen()) {
      player.exitFullscreen()
    }
  }

  // 通知父元件解除模擬全螢幕
  emit('exit-fake-fullscreen')

  console.error(`偵測到竄改行為 (${reason}), 強制登出!`)
  toast.add({
    severity: 'error',
    summary: '警告',
    detail: '偵測到非法行為, 強制登出!',
    life: 5000
  })
  // 直接觸發 Token 過期流程 (會清除資料並導向登入頁)
  authStore.handleTokenExpired()
}

// 登出（token 被清除）時立即停止保護，避免登出流程中誤判
watch(() => authStore.token, (t) => {
  if (!t) cleanUpWatermarkProtection()
})

const cleanUpWatermarkProtection = () => {
  isProtectionActive = false
  if (watermarkObserver) {
    watermarkObserver.disconnect()
    watermarkObserver = null
  }
  if (watermarkInterval) {
    clearInterval(watermarkInterval)
    watermarkInterval = null
  }
  if (watermarkHighlightTimeout) {
    clearTimeout(watermarkHighlightTimeout)
    watermarkHighlightTimeout = null
  }
}

/**
 * 隨機更新浮水印位置
 * 在影片實際畫面（watermarkArea）內產生 top / left 百分比（相對於播放器）
 */
const updateWatermarkPosition = () => {
  // 預留 15% 邊距避免貼邊或遮擋控制列
  const maxTop = 80 // 畫面內最大 top 百分比 (留底部空間給控制列)
  const maxLeft = 80 // 畫面內最大 left 百分比 (留右側空間給浮水印寬度)
  const minOffset = 2 // 最小偏移百分比

  const randomTop = Math.floor(Math.random() * (maxTop - minOffset)) + minOffset
  const randomLeft = Math.floor(Math.random() * (maxLeft - minOffset)) + minOffset

  // randomTop / randomLeft 是畫面內的百分比位置，換算成播放器的百分比
  const top = watermarkArea.top + (watermarkArea.height * randomTop) / 100
  const left = watermarkArea.left + (watermarkArea.width * randomLeft) / 100

  watermarkPosition.value = {
    top: `${Math.round(top * 10) / 10}%`,
    left: `${Math.round(left * 10) / 10}%`
  }
}

/**
 * 把浮水印位置夾回影片實際畫面內（窄螢幕下 80% 的 left 可能讓文字溢出）
 * 浮水印放不進畫面的軸改用整個播放器（與修改前相同），避免可放範圍縮成一點而反覆夾回
 * 有調整位置時回傳 true
 */
const clampWatermarkPosition = (): boolean => {
  const el = watermarkEl.value
  const container = watermarkContainer
  if (!el || !container) return false
  const cRect = container.getBoundingClientRect()
  if (cRect.width <= 0 || cRect.height <= 0) return false
  const nRect = el.getBoundingClientRect()
  const nw = nRect.right - nRect.left
  const nh = nRect.bottom - nRect.top
  const nwPct = (nw / cRect.width) * 100
  const nhPct = (nh / cRect.height) * 100
  const fitsX = nwPct <= watermarkArea.width
  const fitsY = nhPct <= watermarkArea.height
  // 放得進畫面的軸限於畫面內；放不進的軸改用整個播放器（與修改前相同），避免範圍縮成一點而反覆夾回
  const minLeftPct = fitsX ? watermarkArea.left : 0
  const minTopPct = fitsY ? watermarkArea.top : 0
  const maxLeftPct = fitsX
    ? watermarkArea.left + watermarkArea.width - nwPct
    : Math.max(0, 100 - nwPct)
  const maxTopPct = fitsY
    ? watermarkArea.top + watermarkArea.height - nhPct
    : Math.max(0, 100 - nhPct)
  const curLeft = parseFloat(watermarkPosition.value.left)
  const curTop = parseFloat(watermarkPosition.value.top)
  let left = watermarkPosition.value.left
  let top = watermarkPosition.value.top
  let changed = false
  if (curLeft > maxLeftPct) {
    left = `${Math.floor(maxLeftPct * 10) / 10}%`
    changed = true
  } else if (curLeft < minLeftPct) {
    left = `${Math.round(minLeftPct * 10) / 10}%`
    changed = true
  }
  if (curTop > maxTopPct) {
    top = `${Math.floor(maxTopPct * 10) / 10}%`
    changed = true
  } else if (curTop < minTopPct) {
    top = `${Math.round(minTopPct * 10) / 10}%`
    changed = true
  }
  if (changed) watermarkPosition.value = { top, left }
  return changed
}

/** 目前時程下是否應該執行偵測：應顯示、且迴圈顯示後已穩定 */
const shouldInspectWatermark = (now: number): boolean => {
  if (!isProtectionReady || shownByGuardAt === 0) return false
  const phase = expectedWatermarkState(cycleStartedAt, now, WATERMARK_SHOW_MS, currentHideMs, WATERMARK_GRACE_MS)
  return phase === 'visible' && now - shownByGuardAt >= WATERMARK_SETTLE_MS
}

/** 進入顯示階段：顯示、換位置（非首次）、前 5 秒橘色高亮 */
const showWatermarkPhase = (now: number) => {
  if (!isFirstShow.value) {
    updateWatermarkPosition()
  }
  watermarkVisible.value = true
  shownByGuardAt = now
  nextTick(() => {
    if (clampWatermarkPosition()) markClamped(Date.now())
  })

  watermarkColor.value = WATERMARK_COLOR_HIGHLIGHT
  if (watermarkHighlightTimeout) clearTimeout(watermarkHighlightTimeout)
  watermarkHighlightTimeout = setTimeout(() => {
    watermarkColor.value = WATERMARK_COLOR_DEFAULT
  }, 5 * 1000)
}

/**
 * 單一驅動迴圈：先偵測、再依獨立時程驅動顯示／隱藏
 * 由 setInterval 每秒呼叫；watchdog 在迴圈停擺時也會代為呼叫
 */
const runWatermarkTick = () => {
  if (!authStore.isAuthenticated) return
  if (!isProtectionActive || !watermarkContainer || !watermarkExpectation) return
  const now = Date.now()

  // 1. 偵測前先把位置夾回容器內
  if (clampWatermarkPosition()) markClamped(now)

  if (shouldInspectWatermark(now)) {
    const reason = inspectWatermark(watermarkEl.value, watermarkContainer, watermarkExpectation)
    // 夾回後 1.5 秒（位置 transition 期間）只略過超出範圍的判定，其他竄改照常偵測；連續夾回（例如播放器尺寸被反覆改變）超過 10 秒後不再略過
    const settling =
      now - lastClampAt < WATERMARK_CLAMP_SETTLE_MS &&
      now - clampBurstStartedAt < WATERMARK_CLAMP_BURST_MAX_MS
    if (reason && !(reason === 'out-of-bounds' && settling)) {
      handleTamperingDetected(reason)
      return
    }
  }

  // 2. 驅動顯示／隱藏
  if (!isProtectionReady) return
  const phase = expectedWatermarkState(cycleStartedAt, now, WATERMARK_SHOW_MS, currentHideMs, WATERMARK_GRACE_MS)
  if (phase === 'visible' && shownByGuardAt === 0) {
    // 新一輪開始：重新錨定起點並重抽隱藏時間，使每輪長度不同且偵測與驅動一致
    cycleStartedAt = now
    currentHideMs = randomHideMs(WATERMARK_HIDE_MIN_MS, WATERMARK_HIDE_MAX_MS)
    showWatermarkPhase(now)
  } else if (phase === 'hidden' && shownByGuardAt !== 0) {
    watermarkVisible.value = false
    shownByGuardAt = 0
    isFirstShow.value = false
  }
}

/**
 * Watchdog：由影片 timeupdate 觸發
 * 偵測迴圈停擺（例如計時器被全部清除）時先代為執行偵測；
 * 停擺持續超過 WATCHDOG_CONFIRM_MS 仍未恢復，才判定為竄改
 * （休眠喚醒、背景分頁恢復時迴圈約 1 秒內就會恢復，不會誤判）
 */
const checkWatermarkWatchdog = () => {
  if (!authStore.isAuthenticated) return
  if (!isProtectionActive || !isProtectionReady) return
  if (document.visibilityState !== 'visible') return
  if (!player || player.paused()) return

  const now = Date.now()
  if (now - lastIntervalTickAt <= WATCHDOG_STALL_MS) return

  if (stallSuspectedAt === 0) {
    stallSuspectedAt = now
  } else if (now - stallSuspectedAt > WATCHDOG_CONFIRM_MS) {
    handleTamperingDetected('stalled')
    return
  }
  runWatermarkTick()
}

const initWatermarkProtection = () => {
  if (isUnmounted || player?.isDisposed?.()) return
  const container = (player?.el() as HTMLElement | undefined) ?? document.querySelector<HTMLElement>('.video-js')
  if (!container || !props.watermarkText) return

  const now = Date.now()
  watermarkContainer = container
  watermarkExpectation = {
    text: props.watermarkText,
    allowedColors: [WATERMARK_COLOR_DEFAULT, WATERMARK_COLOR_HIGHLIGHT],
  }
  isProtectionActive = true
  isProtectionReady = false
  cycleStartedAt = now
  currentHideMs = randomHideMs(WATERMARK_HIDE_MIN_MS, WATERMARK_HIDE_MAX_MS) // 每次初始化重抽
  lastIntervalTickAt = now
  stallSuspectedAt = 0

  // 首次顯示（初始 watermarkVisible 已為 true）
  showWatermarkPhase(now)

  // 影片可播放後才正式啟動偵測，給予影片與 CSS 初始動畫充分的讀取時間
  if (player) {
    if (player.readyState() >= 2) {
      isProtectionReady = true
    } else {
      player.one('canplay', () => {
        isProtectionReady = true
      })
    }
  } else {
    setTimeout(() => { isProtectionReady = true }, 3000)
  }

  // 1. 監聽浮水印節點被移除
  watermarkObserver = new MutationObserver((mutations: MutationRecord[]) => {
    if (!authStore.isAuthenticated) return
    if (!shouldInspectWatermark(Date.now())) return // 隱藏階段由迴圈自行移除，不視為竄改

    const removed = mutations.some((mutation: MutationRecord) =>
      mutation.type === 'childList' &&
      Array.from(mutation.removedNodes).some((node: Node) =>
        (node as HTMLElement).classList?.contains(watermarkClass),
      ),
    )
    if (removed) {
      handleTamperingDetected('missing')
    }
  })
  watermarkObserver.observe(container, { childList: true, subtree: true })

  // 2. 每秒執行偵測與顯示驅動
  watermarkInterval = setInterval(() => {
    lastIntervalTickAt = Date.now()
    stallSuspectedAt = 0
    runWatermarkTick()
  }, 1000)
}

// === 全螢幕時切換全域 touch-action 與更新按鈕圖示 ===
const exitFullscreenSvg = `
  <span class="vjs-icon-placeholder" aria-hidden="true">
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="4 14 10 14 10 20"/>
      <polyline points="20 10 14 10 14 4"/>
      <line x1="14" x2="21" y1="10" y2="3"/>
      <line x1="3" x2="10" y1="21" y2="14"/>
    </svg>
  </span>`

watch(isAnyFullscreen, (fullscreen: boolean) => {
  // 1. 切換全域 touch-action
  if (import.meta.client) {
    document.body.style.touchAction = fullscreen ? 'none' : 'manipulation'
  }

  // 2. 更新 Apple 裝置模擬全螢幕按鈕圖示
  const fakeBtn = document.querySelector('.vjs-fullscreen-control') as HTMLElement | null
  if (fakeBtn && isAppleDevice.value) {
    fakeBtn.innerHTML = fullscreen ? exitFullscreenSvg : fullscreenSvg
    fakeBtn.setAttribute('title', fullscreen ? '離開全螢幕' : '模擬全螢幕')
    fakeBtn.setAttribute('aria-label', fullscreen ? '離開全螢幕' : '模擬全螢幕')
  }
})

</script>

<style scoped>
.video-wrapper {
  width: 100%;
  max-width: 100%;
}

/* iOS 長按影片時不顯示系統選單（儲存、分享影片）；搭配上方的右鍵攔截 */
.video-wrapper :deep(video) {
  -webkit-touch-callout: none;
}

.relative-container {
  position: relative;
  width: 100%;
  height: 100%;
}

/* 字幕以影片畫面（不是播放器）的底邊為準，--subtitle-picture-bottom 由 script 設定 */
.custom-subtitle-overlay {
  position: absolute;
  bottom: max(10%, calc(var(--subtitle-picture-bottom, 0px) + 12px));
  left: 0;
  width: 100%;
  text-align: center;
  pointer-events: none;
  z-index: 999;
  padding: 0 20px;
}

.subtitle-text {
  color: white;
  padding: 4px 14px;
  border-radius: 8px;
  display: inline-block;
  line-height: 1.5;
  transition: background-color 0.3s ease, color 0.3s ease;
}

/* ============================
   音量 OSD 覆蓋層
   ============================ */
.volume-osd-overlay {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 1000;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 14px 24px;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  min-width: 120px;
  user-select: none;
}

.volume-osd-inner {
  display: flex;
  align-items: center;
  gap: 10px;
}

.volume-osd-value {
  font-size: 1.4rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.volume-osd-bar-track {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 2px;
  overflow: hidden;
}

.volume-osd-bar-fill {
  height: 100%;
  background: currentColor;
  border-radius: 2px;
  transition: width 0.15s ease;
}

/* 音量 OSD 淡入/淡出動畫 */
.volume-osd-fade-enter-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.volume-osd-fade-leave-active {
  transition: opacity 0.4s ease, transform 0.4s ease;
}

.volume-osd-fade-enter-from,
.volume-osd-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.92);
}

.volume-osd-fade-enter-to,
.volume-osd-fade-leave-from {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
}

/* 直向提示覆蓋層 - 使用 :global() 確保 Teleported 至 body 的內容樣式正確套用 */
:global(.orientation-prompt-overlay) {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  background-color: rgba(0, 0, 0, 0.8);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  z-index: 99999;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  color: white;
  pointer-events: auto;
}

:global(.orientation-prompt-overlay .rotate-icon) {
  font-size: 4rem;
  margin-bottom: 1.5rem;
  animation: rotate-phone 2s infinite ease-in-out;
}

:global(.orientation-prompt-overlay .prompt-text) {
  font-size: 1.4rem;
  font-weight: bold;
}

@keyframes rotate-phone {
  0% {
    transform: rotate(0deg);
  }

  50% {
    transform: rotate(-90deg);
  }

  100% {
    transform: rotate(0deg);
  }
}

/* Video.js 自訂樣式*/
.video-js :deep(.vjs-current-time),
.video-js :deep(.vjs-time-control),
.video-js :deep(.vjs-time-divider) {
  display: block !important;
}

.video-js :deep(.vjs-remaining-time) {
  display: none !important;
}

/* 設定、劇院模式按鈕共通置中樣式 (僅對齊，不包含顯隱) */
.video-js :deep(.vjs-settings-button),
.video-js :deep(.vjs-theater-button) {
  justify-content: center;
  align-items: center;
}

/* 設定按鈕始終顯示並置中 */
.video-js :deep(.vjs-settings-button) {
  display: flex !important;
}

.video-js :deep(.vjs-settings-button .vjs-icon-placeholder),
.video-js :deep(.vjs-theater-button .vjs-icon-placeholder),
.video-js :deep(.vjs-fake-fullscreen-button .vjs-icon-placeholder) {
  display: flex !important;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
}

.video-js :deep(.vjs-settings-button svg),
.video-js :deep(.vjs-theater-button svg),
.video-js :deep(.vjs-fake-fullscreen-button svg) {
  transition: color 0.2s, transform 0.2s;
}

/* 清除 Video.js 預設圖示內容，避免擠壓自訂 SVG */
.video-js :deep(.vjs-settings-button .vjs-icon-placeholder:before),
.video-js :deep(.vjs-theater-button .vjs-icon-placeholder:before),
.video-js :deep(.vjs-fake-fullscreen-button .vjs-icon-placeholder:before) {
  content: none !important;
}

.video-js :deep(.vjs-settings-button.vjs-settings-active svg),
.video-js :deep(.vjs-theater-button.vjs-theater-active svg) {
  color: var(--c-accent-vivid);
  /* 高亮表示開啟狀態 */
}

/* 全螢幕時隱藏劇院模式按鈕 */
.video-js.vjs-fullscreen :deep(.vjs-theater-button) {
  display: none !important;
}

/* 響應式顯隱與排版控制 */
.video-js :deep(.vjs-desktop-only) {
  display: none !important;
}

.video-js :deep(.vjs-mobile-only) {
  display: flex !important;
  justify-content: center;
  align-items: center;
}

@media (min-width: 1024px) {
  .video-js :deep(.vjs-desktop-only) {
    display: flex !important;
    justify-content: center;
    align-items: center;
  }

  .video-js :deep(.vjs-mobile-only) {
    display: none !important;
  }
}

/* ============================
   設定選單（毛玻璃風格）
   ============================ */
/* 高度上限由 script 依選單底邊到視窗頂端的距離設定，超出時在 .settings-menu 內捲動 */
.settings-menu-container {
  position: absolute;
  bottom: 50px;
  right: 12px;
  z-index: 1001;
  width: 210px;
  background: rgba(24, 24, 28, 0.92);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  color: #fff;
  font-size: 13px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.6);
  user-select: none;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  pointer-events: auto;
}

.settings-menu {
  display: flex;
  flex-direction: column;
  padding: 6px 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.3) transparent;
}

.settings-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 600;
  color: #f1f5f9;
  cursor: pointer;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  transition: background 0.15s;
}

.settings-header:hover {
  background: rgba(255, 255, 255, 0.08);
}

.settings-header .back-icon {
  stroke: #94a3b8;
}

.settings-divider {
  height: 0;
  margin: 0;
}

.settings-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 14px;
  cursor: pointer;
  transition: background 0.15s;
  color: #e2e8f0;
}

.settings-item:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}

.settings-item.active {
  color: var(--c-accent-vivid);
  font-weight: 500;
}

.settings-item-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.settings-item-icon {
  stroke: #94a3b8;
  flex-shrink: 0;
}

.settings-item:hover .settings-item-icon {
  stroke: #fff;
}

.settings-item-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.settings-value-badge {
  font-size: 12px;
  color: #94a3b8;
}

.settings-slider-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 14px;
  margin-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  color: #e2e8f0;
}

.settings-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.settings-slider-row input[type='range'] {
  width: 100%;
  margin: 0;
  accent-color: var(--c-accent-vivid);
  cursor: pointer;
}

.chevron-icon {
  stroke: #64748b;
}

.settings-item:hover .chevron-icon {
  stroke: #cbd5e1;
}

.settings-toggle-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.1);
  color: #94a3b8;
  font-weight: 500;
  transition: all 0.2s;
}

.settings-toggle-badge.active {
  background: rgba(var(--c-accent-rgb), 0.2);
  color: var(--c-accent-vivid);
  border: 1px solid rgba(var(--c-accent-rgb), 0.4);
}

.check-icon {
  stroke: var(--c-accent-vivid);
}

.color-swatch {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.4);
  flex-shrink: 0;
}

/* 設定選單淡入/滑動動畫 */
.settings-fade-enter-active,
.settings-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.settings-fade-enter-from,
.settings-fade-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.96);
}

/* 網路錯誤重連遮罩 */
.network-error-overlay {
  position: absolute;
  inset: 0;
  background-color: rgba(0, 0, 0, 0.75);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
  pointer-events: none;
}

.network-error-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.25rem;
  padding: 1.5rem 2rem;
  max-width: 80%;
}

.network-error-spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(255, 255, 255, 0.25);
  border-top-color: var(--c-accent-vivid);
  border-radius: 50%;
  animation: network-spin 0.8s linear infinite;
}

.network-error-text {
  color: rgba(255, 255, 255, 0.9);
  font-size: 0.95rem;
  line-height: 1.6;
  text-align: center;
  margin: 0;
  user-select: none;
}

@keyframes network-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ============================
   小螢幕手機直向 (Portrait) 控制列修正
   進度條獨立置頂（雙行佈局），參照 YouTube / Bilibili 主流做法
   ============================ */
@media (max-width: 640px) {

  /* 1. 控制列允許換行，高度自適應 */
  .video-js :deep(.vjs-control-bar) {
    flex-wrap: wrap !important;
    height: auto !important;
    padding: 0 !important;
  }

  /* 2. 進度條獨立為第一行，佔滿整個寬度 */
  .video-js :deep(.vjs-progress-control) {
    width: 100% !important;
    flex: 0 0 100% !important;
    order: -1 !important;
    height: 12px !important;
    margin: 0 !important;
  }

  /* 進度條 hover 時略微加高以便拖曳 */
  .video-js :deep(.vjs-progress-control:hover) {
    height: 16px !important;
  }

  /* 3. 手機直向隱藏音量控制面板（使用硬體按鍵即可） */
  .video-js :deep(.vjs-volume-panel) {
    display: none !important;
  }

  /* 4. 第二行的按鈕與時間緊湊化 */
  .video-js :deep(.vjs-control) {
    width: 30px !important;
    min-width: 30px !important;
    height: 34px !important;
  }

  /* 時間文字縮小並減少內邊距 */
  .video-js :deep(.vjs-current-time),
  .video-js :deep(.vjs-duration) {
    font-size: 0.7rem !important;
    padding: 0 3px !important;
    line-height: 34px !important;
    min-width: auto !important;
    width: auto !important;
  }

  .video-js :deep(.vjs-time-divider) {
    font-size: 0.7rem !important;
    padding: 0 1px !important;
    min-width: auto !important;
    width: auto !important;
    line-height: 34px !important;
  }

  /* 5. 快進/快退按鈕稍微縮小 */
  .video-js :deep(.vjs-skip-forward-10),
  .video-js :deep(.vjs-skip-backward-10) {
    width: 28px !important;
    min-width: 28px !important;
  }

  /* 6. Spacer 彈性填充，把右側按鈕推到最右 */
  .video-js :deep(.vjs-custom-control-spacer),
  .video-js :deep(.vjs-spacer) {
    flex: 1 1 0% !important;
    min-width: 0 !important;
  }

  /* 7. 自訂按鈕 (設定、全螢幕) 也緊湊化 */
  .video-js :deep(.vjs-settings-button),
  .video-js :deep(.vjs-fullscreen-control),
  .video-js :deep(.vjs-fake-fullscreen-button) {
    width: 30px !important;
    min-width: 30px !important;
  }

  /* 8. 自訂按鈕內 SVG 尺寸稍微縮小以配合緊湊佈局 */
  .video-js :deep(.vjs-settings-button svg),
  .video-js :deep(.vjs-fake-fullscreen-button svg) {
    width: 16px !important;
    height: 16px !important;
  }

  /* 9. 設定選單定位：手機版上移至雙行控制列上方 */
  .settings-menu-container {
    bottom: 80px !important;
    right: 6px !important;
    width: 190px !important;
  }

  /* 10. 字幕定位：位於控制列（進度列與按鈕列各 34px，共 68px）上方 8px，不遮擋時間軸 */
  .custom-subtitle-overlay {
    bottom: max(76px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important;
  }
}

/* ============================
   全全螢幕 / 全尺寸通用自動隱藏控制列規則
   ============================ */
/* 播放中使用者未操作 (vjs-user-inactive) 時，控制列與時間軸自動隱藏 */
.video-js.vjs-has-started.vjs-user-inactive.vjs-playing :deep(.vjs-control-bar) {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
  transition: visibility 1s ease, opacity 1s ease !important;
}

/* 控制列顯示時的淡入動畫 */
.video-js :deep(.vjs-control-bar) {
  transition: visibility 0.3s ease, opacity 0.3s ease !important;
}

/* 控制列隱藏時，字幕自動降至影片底部 */
.video-js.vjs-has-started.vjs-user-inactive.vjs-playing .custom-subtitle-overlay {
  bottom: calc(var(--subtitle-picture-bottom, 0px) + 12px) !important;
  transition: bottom 0.4s ease !important;
}

/* 控制列顯示時字幕上移過渡 */
.custom-subtitle-overlay {
  transition: bottom 0.3s ease !important;
}

/* ============================
   字幕問題回報 Modal
   ============================ */
.subtitle-report-overlay {
  position: absolute;
  inset: 0;
  z-index: 1100;
  display: flex;
  justify-content: center;
  align-items: center;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  pointer-events: auto;
}

.subtitle-report-modal {
  width: 92%;
  max-width: 680px;
  max-height: 90%;
  overflow-y: auto;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
  color: #1e293b;
  font-size: 14px;
  line-height: 1.6;
}

.report-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px 0;
}

.report-header-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.15rem;
  font-weight: 700;
  color: #312e81;
}

.report-header-title svg {
  stroke: #6366f1;
  flex-shrink: 0;
}

.report-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: 8px;
  color: #94a3b8;
  cursor: pointer;
  transition: all 0.2s ease;
}

.report-close-btn:hover {
  background: #f1f5f9;
  color: #475569;
}

.report-close-btn:active {
  transform: scale(0.95);
}

.report-description {
  padding: 8px 24px 0;
  font-size: 0.85rem;
  color: #64748b;
  margin: 0;
}

.report-body {
  padding: 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.report-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.report-label {
  font-size: 0.875rem;
  font-weight: 600;
  color: #334155;
  display: flex;
  align-items: center;
  gap: 4px;
}

.required-mark {
  color: #ef4444;
  font-weight: 700;
}

.optional-mark {
  font-size: 0.75rem;
  color: #94a3b8;
  font-weight: normal;
}

.report-time-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}

.time-input-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.time-label {
  font-size: 0.75rem;
  color: #94a3b8;
}

.report-input {
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 0.875rem;
  color: #1e293b;
  background: #fff;
  outline: none;
  transition: border-color 0.2s;
}

.report-input:focus {
  border-color: #6366f1;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15);
}

.time-input {
  width: 140px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.05em;
}

.time-separator {
  font-size: 0.875rem;
  color: #64748b;
  padding-bottom: 8px;
}

.use-current-time-btn {
  padding: 8px 14px;
  border: 1px solid #6366f1;
  border-radius: 6px;
  background: transparent;
  color: #6366f1;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  height: 38px;
  box-sizing: border-box;
}

.use-current-time-btn:hover {
  background: #6366f1;
  color: #fff;
}

/* 上下段按鈕 */
.segment-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 8px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #f8fafc;
  color: #475569;
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  height: 38px;
  box-sizing: border-box;
}

.segment-nav-btn:hover:not(:disabled) {
  background: #e2e8f0;
  color: #1e293b;
  border-color: #94a3b8;
}

.segment-nav-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  background: #f1f5f9;
  border-color: #e2e8f0;
  color: #94a3b8;
}

.segment-nav-btn svg {
  flex-shrink: 0;
}

/* 警告樣式 */
.report-input.input-warning {
  border-color: #ef4444;
  background-color: #fef2f2;
}

.report-input.input-warning:focus {
  border-color: #dc2626;
  box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.15);
}

.time-warning-msg {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  color: #ef4444;
  margin-top: 2px;
}

.time-warning-msg svg {
  flex-shrink: 0;
}

/* 原字幕內容唯讀框 */
.original-subtitle-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 14px;
  min-height: 44px;
  display: flex;
  align-items: center;
  font-size: 0.875rem;
  line-height: 1.5;
  color: #1e293b;
  box-sizing: border-box;
}

.original-subtitle-text {
  color: #1e293b;
  white-space: pre-wrap;
  word-break: break-word;
}

.original-subtitle-empty {
  color: #94a3b8;
  font-style: italic;
}

/* Radio Group */
.report-radio-group {
  display: flex;
  gap: 28px;
  flex-wrap: wrap;
}

.report-radio {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 0.875rem;
  color: #475569;
  user-select: none;
}

.report-radio input[type="radio"] {
  display: none;
}

.radio-custom {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid #cbd5e1;
  position: relative;
  transition: all 0.2s;
  flex-shrink: 0;
}

.report-radio input[type="radio"]:checked+.radio-custom {
  border-color: #6366f1;
}

.report-radio input[type="radio"]:checked+.radio-custom::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #6366f1;
}

/* Textarea */
.report-textarea-wrapper {
  position: relative;
}

.report-textarea {
  width: 100%;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 10px 12px;
  padding-bottom: 28px;
  font-size: 0.875rem;
  color: #1e293b;
  background: #fff;
  outline: none;
  resize: vertical;
  min-height: 70px;
  font-family: inherit;
  transition: border-color 0.2s;
  box-sizing: border-box;
}

.report-textarea:focus {
  border-color: #6366f1;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15);
}

.char-count {
  position: absolute;
  bottom: 8px;
  right: 12px;
  font-size: 0.72rem;
  color: #94a3b8;
  pointer-events: none;
}

/* Footer Info */
.report-footer-info {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0 24px;
  padding: 12px 16px;
  background: #f0f0ff;
  border-radius: 8px;
  border: 1px solid #e0e0ff;
  font-size: 0.82rem;
  color: #4338ca;
  line-height: 1.5;
}

.report-footer-info svg {
  stroke: #6366f1;
  flex-shrink: 0;
  margin-top: 1px;
}

/* Action Buttons */
.report-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 24px 20px;
}

.report-btn {
  padding: 10px 24px;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  border: none;
}

.report-btn-cancel {
  background: #f1f5f9;
  color: #475569;
  border: 1px solid #e2e8f0;
}

.report-btn-cancel:hover {
  background: #e2e8f0;
}

.report-btn-submit {
  background: #6366f1;
  color: #fff;
}

.report-btn-submit:hover:not(:disabled) {
  background: #4f46e5;
}

.report-btn-submit:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Modal transition */
.subtitle-report-fade-enter-active,
.subtitle-report-fade-leave-active {
  transition: opacity 0.25s ease;
}

.subtitle-report-fade-enter-from,
.subtitle-report-fade-leave-to {
  opacity: 0;
}

.subtitle-report-fade-enter-active .subtitle-report-modal {
  animation: report-slide-up 0.3s ease;
}

@keyframes report-slide-up {
  from {
    opacity: 0;
    transform: translateY(20px) scale(0.97);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* 手機版適配 */
@media (max-width: 640px) {
  .subtitle-report-modal {
    width: 96%;
    max-height: 85%;
    font-size: 13px;
  }

  .report-header {
    padding: 16px 16px 0;
  }

  .report-description {
    padding: 6px 16px 0;
  }

  .report-body {
    padding: 12px 16px;
    gap: 14px;
  }

  .report-footer-info {
    margin: 0 16px;
  }

  .report-actions {
    padding: 12px 16px 16px;
  }

  .report-time-row {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .segment-nav-btn {
    justify-content: center;
    width: 100%;
  }

  .time-input {
    width: 100%;
  }

  .time-separator {
    display: none;
  }

  .use-current-time-btn {
    align-self: flex-start;
    width: 100%;
    text-align: center;
  }
}
</style>