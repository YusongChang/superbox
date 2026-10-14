<template>
  <div class="note-taker">
    <!-- 新增筆記區域 -->
    <div class="note-input-section">
      <div class="input-header">
        <span class="current-time-badge">
          <i class="pi pi-clock"/> {{ formatTime(Number(props.currentTime)) }}
        </span>
        <span class="helper-text">在此時間點新增筆記...</span>
      </div>
      <Textarea v-model="newNoteContent" rows="3" placeholder="輸入筆記內容..." class="note-textarea" />
      <div class="input-actions">
        <Button label="儲存筆記" icon="pi pi-check" size="small" :loading="saving" class="save-btn" @click="saveNote" />
      </div>
    </div>

    <!-- 筆記列表區域 -->
    <div class="notes-list-section">
      <h3 class="notes-header">我的筆記 ({{ totalCount }})</h3>
      <div class="notes-container">
        <!-- 空狀態 -->
        <div v-if="!loading && notes.length === 0" class="empty-state">
          <i class="pi pi-book"/>
          <p>尚未新增任何筆記</p>
        </div>

        <!-- 筆記列表 -->
        <div v-for="note in notes" :key="note.id" class="note-item" @click="handleNoteClick(note)">
          <!-- 非編輯模式 -->
          <template v-if="editingNoteId !== note.id">
            <div class="note-time-badge">
              {{ formatTime(note.seconds) }}
            </div>
            <div class="note-content-wrapper">
              <div class="note-text">{{ note.content }}</div>
              <div class="note-meta">
                {{ formatDate(note.created_at) }}
                <div class="note-action-buttons">
                  <Button
icon="pi pi-pencil" text rounded size="small" class="edit-btn"
                    @click.stop="startEdit(note)" />
                  <Button
icon="pi pi-trash" text rounded size="small" class="delete-btn"
                    @click.stop="confirmDelete(note.id)" />
                </div>
              </div>
            </div>
          </template>

          <!-- 編輯模式 -->
          <template v-else>
            <div class="edit-mode" @click.stop>
              <div class="edit-time-row">
                <label class="edit-label">時間點</label>
                <div class="time-input-group">
                  <InputNumber v-model="editH" :min="0" :max="99" size="small" class="time-field" placeholder="00(時)" />
                  <span class="time-separator">:</span>
                  <InputNumber v-model="editM" :min="0" :max="59" size="small" class="time-field" placeholder="00(分)" />
                  <span class="time-separator">:</span>
                  <InputNumber v-model="editS" :min="0" :max="59" size="small" class="time-field" placeholder="00(秒)" />
                </div>
              </div>
              <Textarea v-model="editingContent" rows="3" class="note-textarea" auto-resize />
              <div class="edit-actions">
                <Button
icon="pi pi-check" label="儲存" size="small" class="save-btn" :loading="updating"
                  @click="confirmEdit(note.id)" />
                <Button icon="pi pi-times" label="取消" size="small" severity="secondary" outlined @click="cancelEdit" />
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- 刪除確認對話框 -->
    <ConfirmDialog />

    <!-- Loading 遮罩 -->
    <div v-if="loading || saving || updating" class="loading-overlay">
      <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Note, NoteListResponse, NoteCreateUpdateResponse, NoteDeleteResponse } from '~/types'
import { useToast } from 'primevue/usetoast'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import { useConfirm } from 'primevue/useconfirm'

const props = defineProps<{
  /** 科目編碼 */
  subjectString: string
  /** 班級選課序號 */
  courseSeq: string
  /** 影片編碼 */
  videoName: string
  /** 目前播放時間（秒） */
  currentTime: number
}>()

const emit = defineEmits(['jump'])

const backendApi = useBackendApi()
const toast = useToast()
const confirm = useConfirm()

// ============ 狀態 ============
const notes = ref<Note[]>([])
const newNoteContent = ref('')
const loading = ref(false)
const saving = ref(false)
const updating = ref(false)
const totalCount = ref(0)


// 編輯狀態
const editingNoteId = ref<number | null>(null)
const editingContent = ref('')
const editH = ref(0)
const editM = ref(0)
const editS = ref(0)

// ============ 工具函式 ============

/** 將秒數拆解為時、分、秒 */
const decomposeSeconds = (totalSeconds: number) => {
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = Math.floor(totalSeconds % 60)
  return { h, m, s }
}

/** 將時、分、秒合併為總秒數 */
const composeSeconds = (h: number, m: number, s: number) => {
  return (h || 0) * 3600 + (m || 0) * 60 + (s || 0)
}

const formatTime = (seconds: number) => {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

const formatDate = (dateStr: string) => {
  try {
    return new Date(dateStr).toLocaleDateString('zh-TW')
  } catch {
    return dateStr
  }
}

// ============ API 操作 ============

/** 取得筆記列表 */
const fetchNotes = async () => {
  const requestedVideo = props.videoName
  if (!requestedVideo) return
  loading.value = true
  try {
    const res = await backendApi.post<NoteListResponse>(
      '/note/list',
      {
        subject_string: props.subjectString,
        course_seq: Number(props.courseSeq),
        video_name: requestedVideo,
        page: 1,
        per_page: 100,
        sort: 'desc'
      },
      { timeout: API_TIMEOUT.background },
    )
    // 影片已切換，丟棄舊影片的回應
    if (props.videoName !== requestedVideo) return
    if (res.data.error_code === 0 && res.data.data) {
      notes.value = res.data.data.list
      totalCount.value = res.data.data.pagination.total
    }
  } catch (e) {
    console.error('取得筆記失敗', e)
  } finally {
    if (props.videoName === requestedVideo || !props.videoName) {
      loading.value = false
    }
  }
}

/** 新增筆記 */
const saveNote = async () => {
  if (!newNoteContent.value.trim()) return

  saving.value = true
  try {
    const res = await backendApi.post<NoteCreateUpdateResponse>('/note/create', {
      subject_string: props.subjectString,
      course_seq: Number(props.courseSeq),
      video_name: props.videoName,
      content: newNoteContent.value,
      seconds: Math.floor(props.currentTime)
    })
    if (res.data.error_code === 0) {
      newNoteContent.value = ''
      toast.add({ severity: 'success', summary: '提示', detail: '新增筆記成功', life: 2000 })
      // 重新取得列表
      await fetchNotes()
    }
  } catch (e) {
    console.error('新增筆記失敗', e)
  } finally {
    saving.value = false
  }
}

/** 更新筆記 */
const confirmEdit = async (noteId: number) => {
  if (!editingContent.value.trim()) return

  updating.value = true
  try {
    const res = await backendApi.post<NoteCreateUpdateResponse>('/note/update', {
      id: noteId,
      content: editingContent.value,
      seconds: composeSeconds(editH.value, editM.value, editS.value)
    })
    if (res.data.error_code === 0) {
      toast.add({ severity: 'success', summary: '提示', detail: '更新成功', life: 2000 })
      editingNoteId.value = null
      // 重新取得列表
      await fetchNotes()
    }
  } catch (e) {
    console.error('更新筆記失敗', e)
  } finally {
    updating.value = false
  }
}

/** 刪除筆記（二次確認） */
const confirmDelete = (noteId: number) => {
  confirm.require({
    message: '確定要刪除此筆記嗎？此操作無法復原。',
    header: '刪除確認',
    icon: 'pi pi-exclamation-triangle',
    rejectLabel: '取消',
    acceptLabel: '刪除',
    acceptClass: 'p-button-danger',
    accept: () => deleteNote(noteId)
  })
}

/** 執行刪除 */
const deleteNote = async (noteId: number) => {
  loading.value = true
  try {
    const res = await backendApi.post<NoteDeleteResponse>('/note/delete', { id: noteId })
    if (res.data.error_code === 0) {
      toast.add({ severity: 'success', summary: '提示', detail: '刪除成功', life: 2000 })
      await fetchNotes()
    }
  } catch (e) {
    console.error('刪除筆記失敗', e)
  } finally {
    loading.value = false
  }
}

// ============ 編輯模式 ============
const startEdit = (note: Note) => {
  editingNoteId.value = note.id
  editingContent.value = note.content
  const { h, m, s } = decomposeSeconds(note.seconds)
  editH.value = h
  editM.value = m
  editS.value = s
}

const cancelEdit = () => {
  editingNoteId.value = null
  editingContent.value = ''
  editH.value = 0
  editM.value = 0
  editS.value = 0
}

// 編輯中的筆記不跳轉：點到筆記外框的內距時在這裡擋下；編輯區內的點擊（時間、內容、儲存、取消）
// 由 .edit-mode 的 .stop 擋下，不會冒泡到這裡
const handleNoteClick = (note: Note) => {
  if (editingNoteId.value === note.id) return
  emit('jump', note.seconds)
}

// ============ 監聽影片切換 ============
watch(() => props.videoName, () => {
  editingNoteId.value = null
  fetchNotes()
}, { immediate: true })
</script>

<style scoped lang="scss">
.note-taker {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: white;
  position: relative;
}

.note-input-section {
  padding: 1.25rem;
  background: #fdfaf8;
  border-bottom: 1px solid #feebe1;

  .input-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.75rem;

    .current-time-badge {
      background: #fff7ed;
      color: #ea580c;
      padding: 0.25rem 0.625rem;
      border-radius: 9999px;
      font-size: 0.875rem;
      font-weight: 600;
      border: 1px solid #ffedd5;
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }

    .helper-text {
      color: #94a3b8;
      font-size: 0.875rem;
    }
  }

  .note-textarea {
    width: 100%;
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
    padding: 0.75rem;
    font-size: 0.95rem;
    resize: none;
    transition: border-color 0.2s;

    &:focus {
      outline: none;
      border-color: #f97316;
    }
  }

  .input-actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 0.75rem;

    .save-btn {
      background: #f97316;
      border-color: #f97316;
      font-weight: 500;

      &:hover {
        background: #ea580c;
        border-color: #ea580c;
      }
    }
  }
}

.notes-list-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  .notes-header {
    padding: 1rem 1.25rem;
    font-size: 1rem;
    font-weight: 600;
    color: #1e293b;
    border-bottom: 1px solid #f1f5f9;
    margin: 0;
  }

  .notes-container {
    flex: 1;
    overflow-y: auto;
    padding: 0;
    position: relative;
  }
}

/* 局部 Loading 遮罩 */
.loading-overlay {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.75);
}

.note-item {
  display: flex;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid #f8fafc;
  align-items: flex-start;
  gap: 1rem;
  transition: background 0.2s;
  cursor: pointer;

  &:hover {
    background: #fff7ed;
  }

  .note-time-badge {
    background: #eef2ff;
    color: #4f46e5;
    padding: 0.125rem 0.5rem;
    border-radius: 0.375rem;
    font-size: 0.75rem;
    font-weight: 600;
    white-space: nowrap;
    margin-top: 0.125rem;
    transition: background 0.15s;

    &:hover {
      background: #c7d2fe;
    }
  }

  .note-content-wrapper {
    flex: 1;

    .note-text {
      color: #334155;
      font-size: 0.95rem;
      line-height: 1.5;
      margin-bottom: 0.5rem;
      white-space: pre-wrap;
    }

    .note-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.75rem;
      color: #94a3b8;

      .note-action-buttons {
        display: flex;
        gap: 0.25rem;
      }

      .edit-btn {
        padding: 0;
        width: 1.5rem;
        height: 1.5rem;
        color: #cbd5e1;

        &:hover {
          color: #f97316;
          background: transparent;
        }
      }

      .delete-btn {
        padding: 0;
        width: 1.5rem;
        height: 1.5rem;
        color: #cbd5e1;

        &:hover {
          color: #ef4444;
          background: transparent;
        }
      }
    }
  }
}

/* 編輯模式 */
.edit-mode {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;

  .edit-time-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;

    .edit-label {
      font-size: 0.8rem;
      color: #64748b;
      white-space: nowrap;
    }
  }

  .note-textarea {
    width: 100%;
  }

  .edit-actions {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;

    .save-btn {
      background: #f97316;
      border-color: #f97316;

      &:hover {
        background: #ea580c;
        border-color: #ea580c;
      }
    }
  }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem;
  color: #94a3b8;
  height: 100%;

  i {
    font-size: 2rem;
    margin-bottom: 0.5rem;
    opacity: 0.5;
  }
}

.time-input-group {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 0.375rem;
  padding: 0.125rem 0.25rem;

  .time-field {
    width: 4.5rem;
    flex: none;

    :deep(input) {
      width: 100%;
      min-width: 0;
      padding: 0.25rem;
      text-align: center;
      border: none !important;
      box-shadow: none !important;
      background: transparent;

      &:focus {
        outline: none !important;
        border: none !important;
        box-shadow: none !important;
      }
    }
  }

  .time-separator {
    color: #94a3b8;
    font-weight: 500;
  }
}
</style>