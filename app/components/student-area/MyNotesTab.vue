<template>
    <div class="my-notes-tab">
        <!-- 模式 1：筆記群組列表 -->
        <template v-if="viewMode === 'list'">
            <!-- 頁面標題 -->
            <div class="tab-header">
                <h2 class="tab-title">我的筆記</h2>
            </div>

            <!-- 搜尋欄 -->
            <div class="search-bar">
                <IconField class="flex-1">
                    <InputIcon class="pi pi-search" />
                    <InputText v-model="searchQuery" placeholder="搜尋筆記" fluid @keydown.enter="handleSearch" />
                </IconField>
                <Button
label="搜尋" icon="pi pi-search" severity="warn" size="small" class="search-btn"
                    :loading="isSearchCooldown" :disabled="!searchQuery.trim() || isSearchCooldown"
                    @click="handleSearch" />
                <Button
label="重設" icon="pi pi-times" severity="secondary" outlined size="small" class="reset-btn"
                    :loading="isSearchCooldown" :disabled="isSearchCooldown" @click="handleReset" />
            </div>

            <!-- 統計 -->
            <div class="notes-stats">
                全部筆記群組：<strong>{{ totalGroups }}</strong> 組
            </div>

            <!-- 載入中 -->
            <div v-if="groupLoading" class="loading-state">
                <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
            </div>

            <!-- 筆記群組卡片 -->
            <div v-else-if="noteGroups.length > 0" class="notes-list">
                <Card
v-for="group in noteGroups"
                    :key="`${group.subject_string}-${group.course_seq}-${group.video_name}`"
                    :class="['note-group-card', { 'is-expired': group.is_expire === 1 }]" @click="openDetail(group)">
                    <template #content>
                        <div class="group-card-content">
                            <Badge :value="group.noteCount + ' 則筆記'" size="large" severity="warn" />
                            <div class="group-info">
                                <h3 class="group-title">{{ group.title }}</h3>
                                <div class="group-meta">
                                    <span class="meta-category">■ {{ group.category }}</span>
                                    <span class="meta-date">■ 最後筆記 {{ group.lastNoteAt }}</span>
                                </div>
                            </div>
                        </div>
                    </template>
                </Card>
            </div>

            <!-- 空狀態 -->
            <Card v-else class="empty-state">
                <template #content>
                    <div class="empty-content">
                        <i class="pi pi-pencil empty-icon"/>
                        <p class="empty-text">沒有符合條件的筆記</p>
                    </div>
                </template>
            </Card>

            <!-- 分頁 -->
            <Paginator
v-if="totalGroups > 0" v-model:first="groupFirstOffset" :rows="groupPerPage"
                :total-records="totalGroups" :rows-per-page-options="[10, 20, 50]" class="note-paginator"
                @page="onGroupPageChange" />
        </template>

        <!-- 模式 2：筆記詳情 -->
        <template v-if="viewMode === 'detail' && selectedGroup">
            <!-- 詳情標頭 -->
            <div class="detail-header">
                <div class="detail-header-left">
                    <Button
icon="pi pi-arrow-left" variant="text" severity="secondary" class="back-btn"
                        @click="backToList" />
                    <Badge :value="selectedGroup.noteCount + ' 則筆記'" severity="warn" size="large" />
                    <div class="detail-info">
                        <h3 class="detail-title">{{ selectedGroup.title }}</h3>
                        <div class="detail-meta">
                            <span class="meta-category">■ {{ selectedGroup.category }}</span>
                            <span class="meta-date">■ 最後筆記 {{ selectedGroup.lastNoteAt }}</span>
                        </div>
                    </div>
                </div>
                <div class="detail-header-right">
                    <Button
icon="pi pi-download" label="下載筆記" severity="warn" size="small"
                        :loading="downloading" @click="downloadNotes" />
                </div>
            </div>

            <!-- 筆記列表標題列 -->
            <div class="notes-toolbar">
                <span class="toolbar-title">筆記列表</span>
            </div>

            <!-- 載入中 -->
            <div v-if="detailLoading" class="loading-state">
                <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
            </div>

            <!-- 筆記明細列表 -->
            <div v-else class="note-items">
                <div v-for="note in selectedGroup.notes" :key="note.id" class="note-item">
                    <!-- 非編輯模式 -->
                    <template v-if="editingNoteId !== note.id">
                        <!-- 時間點按鈕 -->
                        <div class="note-timestamp">
                            <Button
v-if="selectedGroup.is_expire !== 1" :label="'▶ [ ' + formatTime(note.seconds) + ' ]'" text size="small"
                                class="jump-btn" @click="jumpToPlayer(note)" />
                            <!-- 已過期：僅顯示時間點文字，不可點擊 -->
                            <span v-else class="note-timestamp-text">[ {{ formatTime(note.seconds) }} ]</span>
                        </div>

                        <!-- 筆記內容 -->
                        <div class="note-body">
                            <div class="note-text-area">
                                <p class="note-content">{{ note.content }}</p>
                            </div>

                            <!-- 操作按鈕 -->
                            <div class="note-actions">
                                <span class="action-btn" @click="startEdit(note)">
                                    <i class="pi pi-pencil"/> 編輯
                                </span>
                                <span class="action-btn delete" @click="confirmDelete(note.id)">
                                    <i class="pi pi-trash"/> 刪除
                                </span>
                            </div>
                        </div>
                    </template>

                    <!-- 編輯模式 -->
                    <template v-else>
                        <div class="edit-mode">
                            <div class="edit-time-row">
                                <label class="edit-label">時間點</label>
                                <div class="time-input-group">
                                    <InputNumber
v-model="editH" :min="0" :max="99" size="small" class="time-field"
                                        placeholder="00(時)" />
                                    <span class="time-separator">:</span>
                                    <InputNumber
v-model="editM" :min="0" :max="59" size="small" class="time-field"
                                        placeholder="00(分)" />
                                    <span class="time-separator">:</span>
                                    <InputNumber
v-model="editS" :min="0" :max="59" size="small" class="time-field"
                                        placeholder="00(秒)" />
                                </div>
                            </div>
                            <Textarea v-model="editingContent" rows="3" class="note-textarea" auto-resize />
                            <div class="edit-actions">
                                <Button
icon="pi pi-check" label="儲存" size="small" class="save-edit-btn"
                                    :loading="updating" @click="submitEdit(note.id)" />
                                <Button
icon="pi pi-times" label="取消" size="small" severity="secondary" outlined
                                    @click="cancelEdit" />
                            </div>
                        </div>
                    </template>
                </div>
            </div>

            <!-- 詳情分頁 -->
            <Paginator
v-if="totalDetailNotes > 0" v-model:first="detailFirstOffset" :rows="detailPerPage"
                :total-records="totalDetailNotes" :rows-per-page-options="[10, 20, 50]" class="note-paginator"
                @page="onDetailPageChange" />

            <!-- 詳情空狀態 -->
            <Card v-if="!detailLoading && selectedGroup.notes.length === 0" class="empty-state">
                <template #content>
                    <div class="empty-content">
                        <i class="pi pi-pencil empty-icon"/>
                        <p class="empty-text">此課程尚無筆記</p>
                    </div>
                </template>
            </Card>
        </template>

        <!-- 刪除確認對話框 -->
        <ConfirmDialog />
    </div>
</template>

<script setup lang="ts">
import type { NoteGroup, NoteItem, NoteGroupListResponse, NoteListResponse, NoteCreateUpdateResponse, NoteDeleteResponse, NoteGroupItem, PaginatorPageEvent } from '~/types'
import { useToast } from 'primevue/usetoast'
import { useConfirm } from 'primevue/useconfirm'
import { useCourseCache } from '~/composables/useCourseCache'
import { useProgressCache } from '~/composables/useProgressCache'
import { useCourseStore } from '~/stores/course'

const backendApi = useBackendApi()
const toast = useToast()
const confirm = useConfirm()
const courseCache = useCourseCache()
const progressCache = useProgressCache()
const courseStore = useCourseStore()

// ============ 頁面狀態 ============
const viewMode = ref<'list' | 'detail'>('list')
const selectedGroup = ref<NoteGroup | null>(null)
const searchQuery = ref('')

// ============ 群組列表狀態 ============
const noteGroups = ref<NoteGroup[]>([])
const groupLoading = ref(false)
const totalGroups = ref(0)
const groupPage = ref(1)
const groupPerPage = ref(20)
const groupFirstOffset = ref(0) // 用於綁定 Paginator 的 v-model:first
const isSearchCooldown = ref(false)

// ============ 詳情狀態 ============
const detailLoading = ref(false)
const detailPage = ref(1)
const detailPerPage = ref(20)
const totalDetailNotes = ref(0)
const detailFirstOffset = ref(0) // 用於綁定詳情 Paginator 的 v-model:first

// ============ 編輯狀態 ============
const editingNoteId = ref<number | null>(null)
const editingContent = ref('')
const editH = ref(0)
const editM = ref(0)
const editS = ref(0)
const updating = ref(false)
const downloading = ref(false)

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

// ============ API 操作 ============

/** 取得筆記分組列表 */
const fetchGroups = async () => {
    groupLoading.value = true
    try {
        const res = await backendApi.post<NoteGroupListResponse>('/note/group-list', {
            keyword: searchQuery.value.trim() || undefined,
            page: groupPage.value,
            per_page: groupPerPage.value
        })
        if (res.data.error_code === 0 && res.data.data) {
            const filteredList = res.data.data.list.filter((item: NoteGroupItem) => {
                return courseCache.getNames(item.course_seq, item.video_name)
            })
            noteGroups.value = filteredList.map((item: NoteGroupItem) => {
                // 透過課程快取解析顯示名稱
                const names = courseCache.getNames(item.course_seq, item.video_name)
                return {
                    subject_string: item.subject_string,
                    course_seq: item.course_seq,
                    video_name: item.video_name,
                    noteCount: item.note_count,
                    lastNoteAt: item.latest_note_at,
                    title: (names?.lesson || progressCache.getCourseName(item.course_seq, item.video_name) || item.video_name).replace(/;/g, ' '),
                    category: names?.courseName || item.subject_string,
                    notes: [],
                    is_expire: (!names || names.is_expire === 1) ? 1 : 0,
                }
            })
            const filteredCount = res.data.data.list.length - filteredList.length;
            if (res.data.data.pagination) {
                totalGroups.value = Math.max(0, (res.data.data.pagination.total || res.data.data.total_groups || 0) - filteredCount)
                groupPage.value = res.data.data.pagination.current_page || 1
                groupPerPage.value = res.data.data.pagination.per_page || 20
                groupFirstOffset.value = (groupPage.value - 1) * groupPerPage.value
            } else {
                totalGroups.value = Math.max(0, (res.data.data.total_groups || 0) - filteredCount)
            }
        }
    } catch (e) {
        console.error('取得筆記分組列表失敗', e)
    } finally {
        groupLoading.value = false
    }
}

/** 處理搜尋觸發 */
const handleSearch = async () => {
    if (!searchQuery.value.trim() || isSearchCooldown.value) return

    isSearchCooldown.value = true
    groupPage.value = 1
    groupFirstOffset.value = 0
    await fetchGroups()

    setTimeout(() => {
        isSearchCooldown.value = false
    }, 3000)
}

/** 處理重設 */
const handleReset = async () => {
    isSearchCooldown.value = true
    searchQuery.value = ''
    groupPage.value = 1
    groupFirstOffset.value = 0
    await fetchGroups()

    // 啟動 3 秒冷卻計時器
    setTimeout(() => {
        isSearchCooldown.value = false
    }, 3000)
}

/** 取得某個分組的詳細筆記列表 */
const fetchGroupNotes = async (group: NoteGroup) => {
    detailLoading.value = true
    try {
        const res = await backendApi.post<NoteListResponse>('/note/list', {
            subject_string: group.subject_string,
            course_seq: group.course_seq,
            video_name: group.video_name,
            page: detailPage.value,
            per_page: detailPerPage.value,
            sort: 'desc'
        })
        if (res.data.error_code === 0 && res.data.data) {
            group.notes = res.data.data.list as unknown as NoteItem[]
            if (res.data.data.pagination) {
                totalDetailNotes.value = res.data.data.pagination.total || 0
                detailPage.value = res.data.data.pagination.current_page || 1
                detailPerPage.value = res.data.data.pagination.per_page || 20
                detailFirstOffset.value = (detailPage.value - 1) * detailPerPage.value
                group.noteCount = totalDetailNotes.value // 更新當前群組數量
            } else {
                totalDetailNotes.value = 0
            }
        }
    } catch (e) {
        console.error('取得筆記詳情失敗', e)
    } finally {
        detailLoading.value = false
    }
}

// ============ 列表操作 ============

function openDetail(group: NoteGroup) {
    selectedGroup.value = group
    viewMode.value = 'detail'
    detailPage.value = 1
    detailFirstOffset.value = 0
    fetchGroupNotes(group)
}

function backToList() {
    viewMode.value = 'list'
    editingNoteId.value = null
    // 重新取得分組列表以更新數量
    fetchGroups()
}

function onGroupPageChange(event: PaginatorPageEvent) {
    groupFirstOffset.value = event.first
    groupPerPage.value = event.rows
    groupPage.value = event.page + 1
    fetchGroups()
}

function onDetailPageChange(event: PaginatorPageEvent) {
    detailFirstOffset.value = event.first
    detailPerPage.value = event.rows
    detailPage.value = event.page + 1
    if (selectedGroup.value) {
        fetchGroupNotes(selectedGroup.value)
    }
}

// ============ 跳轉播放器 ============

function jumpToPlayer(note: NoteItem) {
    if (!selectedGroup.value) return
    // 過期科目不允許跳轉
    if (selectedGroup.value.is_expire === 1) return

    courseStore.setActiveVideoFile(selectedGroup.value.video_name)
    navigateTo({
        path: `/courses/${selectedGroup.value.course_seq}/${selectedGroup.value.subject_string}`,
        query: { t: String(note.seconds) }
    })
}

// ============ 編輯操作 ============

function startEdit(note: NoteItem) {
    editingNoteId.value = note.id
    editingContent.value = note.content
    const { h, m, s } = decomposeSeconds(note.seconds)
    editH.value = h
    editM.value = m
    editS.value = s
}

function cancelEdit() {
    editingNoteId.value = null
    editingContent.value = ''
    editH.value = 0
    editM.value = 0
    editS.value = 0
}

async function submitEdit(noteId: number) {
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
            // 重新取得詳情
            if (selectedGroup.value) {
                await fetchGroupNotes(selectedGroup.value)
            }
        }
    } catch (e) {
        console.error('更新筆記失敗', e)
    } finally {
        updating.value = false
    }
}

// ============ 刪除操作 ============

function confirmDelete(noteId: number) {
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

async function deleteNote(noteId: number) {
    try {
        const res = await backendApi.post<NoteDeleteResponse>('/note/delete', { id: noteId })
        if (res.data.error_code === 0) {
            toast.add({ severity: 'success', summary: '提示', detail: '刪除成功', life: 2000 })
            if (selectedGroup.value) {
                await fetchGroupNotes(selectedGroup.value)
            }
        }
    } catch (e) {
        console.error('刪除筆記失敗', e)
    }
}

// ============ 下載筆記 ============

async function downloadNotes() {
    if (!selectedGroup.value || downloading.value) return

    downloading.value = true
    try {
        const res = await backendApi.post('/note/download', {
            subject_string: selectedGroup.value.subject_string,
            course_seq: selectedGroup.value.course_seq,
            video_name: selectedGroup.value.video_name
        }, {
            responseType: 'blob'
        })

        const blob = res.data as Blob

        // 檢查是否為 JSON 錯誤回應（content-type 為 application/json）
        if (blob.type && blob.type.includes('application/json')) {
            const text = await blob.text()
            const json = JSON.parse(text)
            // 後端原始訊息僅輸出至 console，不顯示給使用者
            console.warn('下載筆記失敗', json)
            toast.add({ severity: 'error', summary: '下載失敗', detail: '下載筆記時發生錯誤', life: 3000 })
            return
        }

        // 使用 title 作為檔名
        const filename = `${selectedGroup.value.title}.txt`

        const url = window.URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        window.URL.revokeObjectURL(url)

        toast.add({ severity: 'success', summary: '提示', detail: '筆記下載成功', life: 2000 })
    } catch (e) {
        console.error('下載筆記失敗', e)
        toast.add({ severity: 'error', summary: '下載失敗', detail: '下載筆記時發生錯誤', life: 3000 })
    } finally {
        downloading.value = false
    }
}

// ============ 初始化 ============
// 監聽快取同步完成事件
watch(() => courseCache.isSyncing.value, (syncing: boolean) => {
    if (!syncing && noteGroups.value.length === 0) {
        fetchGroups()
    }
})

onMounted(() => {
    fetchGroups()
})
</script>

<style scoped lang="scss">
.my-notes-tab {
    .tab-header {
        margin-bottom: 1.5rem;

        .tab-title {
            font-size: 1.5rem;
            font-weight: 700;
            color: #0f172a;
            margin: 0 0 0.25rem 0;
        }

        .tab-description {
            font-size: 0.875rem;
            color: #64748b;
            margin: 0;
        }
    }
}

/* 搜尋欄 */
.search-bar {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 1rem;

    // .search-btn {
    //     background: #f97316;
    //     border-color: #f97316;
    //     flex-shrink: 0;

    //     &:hover {
    //         background: #ea580c;
    //         border-color: #ea580c;
    //     }
    // }
}

/* 統計 */
.notes-stats {
    font-size: 0.9rem;
    color: #475569;
    margin-bottom: 1rem;
}

/* 載入狀態 */
.loading-state {
    display: flex;
    justify-content: center;
    padding: 3rem;
}

/* 筆記群組列表 */
.notes-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.note-group-card {
    cursor: pointer;
    transition: box-shadow 0.2s;

    &:hover {
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }
}

.group-card-content {
    display: flex;
    align-items: center;
    gap: 1.25rem;

    @media (max-width: 640px) {
        flex-direction: column;
        align-items: flex-start;
        gap: 0.75rem;
    }
}

.group-info {
    flex: 1;

    .group-title {
        font-size: 1.05rem;
        font-weight: 600;
        color: #0f172a;
        margin: 0 0 0.35rem 0;
    }

    .group-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 1rem;
        font-size: 0.8rem;
        color: #64748b;
    }
}

/* 詳情頁標頭 */
.detail-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
    padding: 1rem 1.25rem;
    margin-bottom: 1.25rem;

    @media (max-width: 640px) {
        flex-direction: column;
        align-items: flex-start;
        gap: 1rem;
    }
}

.detail-header-left {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex: 1;
    min-width: 0;

    .back-btn {
        flex-shrink: 0;
    }
}

.detail-header-right {
    flex-shrink: 0;
}

.detail-info {
    .detail-title {
        font-size: 1.05rem;
        font-weight: 600;
        color: #0f172a;
        margin: 0 0 0.25rem 0;
    }

    .detail-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 1rem;
        font-size: 0.8rem;
        color: #64748b;
    }
}

/* 筆記工具列 */
.notes-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1rem;

    .toolbar-title {
        font-size: 0.95rem;
        font-weight: 600;
        color: #0f172a;
    }
}

/* 筆記明細 */
.note-items {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.note-item {
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
    overflow: hidden;
}

.note-timestamp {
    padding: 0.75rem 1rem 0.25rem;

    .jump-btn {
        color: #f97316;
        font-weight: 600;
        font-size: 0.85rem;
        padding: 0.25rem 0.5rem;

        &:hover {
            color: #ea580c;
            background: #eef2ff;
        }
    }

    // 已過期筆記：時間點僅顯示為純文字
    .note-timestamp-text {
        display: inline-block;
        color: #94a3b8;
        font-weight: 600;
        font-size: 0.85rem;
        padding: 0.25rem 0.5rem;
    }
}

.note-body {
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    padding: 0 1rem 0.75rem;

    @media (max-width: 640px) {
        flex-direction: column;
    }
}

.note-text-area {
    flex: 1;
    min-width: 0;

    .note-content {
        font-size: 0.9rem;
        color: #334155;
        line-height: 1.6;
        margin: 0;
    }
}

.note-actions {
    flex-shrink: 0;
    display: flex;
    gap: 0.75rem;

    .action-btn {
        font-size: 0.8rem;
        color: #64748b;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 0.25rem;
        white-space: nowrap;

        &:hover {
            color: #f97316;
        }

        &.delete:hover {
            color: #ef4444;
        }
    }
}

/* 編輯模式 */
.edit-mode {
    width: 100%;
    padding: 0.75rem 1rem;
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
    }

    .note-textarea {
        width: 100%;
    }

    .edit-actions {
        display: flex;
        gap: 0.5rem;
        justify-content: flex-end;

        .save-edit-btn {
            background: #f97316;
            border-color: #f97316;

            &:hover {
                background: #ea580c;
                border-color: #ea580c;
            }
        }
    }
}

/* 空狀態 */
.empty-state {
    .empty-content {
        text-align: center;
        padding: 3rem;

        .empty-icon {
            font-size: 3rem;
            color: #cbd5e1;
            margin-bottom: 1rem;
        }

        .empty-text {
            color: #64748b;
            margin: 0;
        }
    }
}

.note-paginator {
    margin-top: 0.5rem;
    background: transparent;
    padding: 0;
}

/* 過期科目卡片樣式 */
.is-expired {
    background-color: #f3f4f6 !important;
    filter: grayscale(60%);
    opacity: 0.7;
}

@media (prefers-color-scheme: dark) {
    .my-notes-tab {
        background: white !important;
        background-color: white !important;
    }

    .note-group-card,
    .empty-state {
        background: transparent !important;
    }

    .note-item {
        background: white !important;
        background-color: white !important;
    }
}
</style>
