import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '~/stores/auth'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'
import QuizPlayer from '~/components/player/QuizPlayer.vue'
import QuizHistoryTab from '~/components/student-area/QuizHistoryTab.vue'

// Mock useBackendApi
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({
    post: mockPost,
    get: vi.fn().mockResolvedValue({ data: '' })
  })
}))

// Mock PrimeVue useToast
const mockToastAdd = vi.fn()
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    useToast: () => ({
      add: mockToastAdd
    })
  }
})

// Mock useSubtitles
const mockSubtitles = vi.hoisted(() => ({ value: [] as { startTime: number, endTime: number, text: string }[] }))
vi.mock('~/composables/useSubtitles', () => ({
  useSubtitles: () => ({
    parsedSubtitles: mockSubtitles,
    getActiveSubtitleIndex: () => -1,
    getActiveSubtitleText: () => '',
    loadSubtitles: vi.fn()
  })
}))

// Mock useCourseCache
vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: () => ({ courseName: '高中英文 第一冊', lesson: '第1堂', is_expire: 0 }),
    isSyncing: { value: false },
    getSubjectStringsByKeyword: () => []
  })
}))

// Mock useProgressCache
vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    getCourseName: () => '數學科模擬試卷',
    checkAndRefreshCache: vi.fn()
  })
}))

// Mock video.js
vi.mock('video.js', () => ({
  default: vi.fn(() => ({
    on: vi.fn(),
    one: vi.fn(),
    off: vi.fn(),
    pause: vi.fn(),
    play: vi.fn(),
    dispose: vi.fn(),
    currentTime: vi.fn(() => 15),
    duration: vi.fn(() => 300),
    controlBar: {
      addChild: vi.fn(() => ({ el: () => document.createElement('div') }))
    }
  }))
}))

describe('學習回報 API 對接測試 (POST /reports)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const authStore = useAuthStore()
    authStore.setUser({
      studentpid: 'Y123456789',
      name: '王小明',
      depcode: 'DEP01',
      branch: 'B01'
    })
    mockPost.mockReset()
    mockToastAdd.mockReset()
    mockSubtitles.value = []
  })

  describe('BaseVideoPlayer - 字幕問題回報 (type=caption)', () => {
    it('表單驗證：時間為 00:00:00 或未輸入正確字幕時不得送出', async () => {
      const wrapper = mount(BaseVideoPlayer, {
        props: {
          src: 'https://example.com/test.mp4',
          videoCode: 'VID123456',
          courseName: '高中數學 第一冊',
          courseSeq: 5
        },
        global: {
          stubs: {
            Teleport: true,
            Transition: false
          }
        }
      })

      // 開啟字幕回報彈窗
      const vm = wrapper.vm as any
      vm.openSubtitleReport()
      expect(vm.isSubtitleReportOpen).toBe(true)

      // 預設 00:00:00 且 correctText 為空
      vm.reportForm.startTime = '00:00:00'
      vm.reportForm.endTime = '00:00:00'
      expect(vm.isReportFormValid).toBe(false)

      // 時間填寫但為字幕內容有誤，未填寫正確字幕時應無效
      vm.reportForm.startTime = '00:01:00'
      vm.reportForm.endTime = '00:01:05'
      vm.reportForm.issueType = 'content_error'
      vm.reportForm.correctText = '   '
      expect(vm.isReportFormValid).toBe(false)

      // 填寫正確字幕後應有效
      vm.reportForm.correctText = '正確的字幕文字'
      expect(vm.isReportFormValid).toBe(true)
    })

    it('成功送出字幕回報時發送符合規格之 CaptionReportRequest', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出',
          data: { id: 101 }
        }
      })

      const wrapper = mount(BaseVideoPlayer, {
        props: {
          src: 'https://example.com/test.mp4',
          videoCode: 'B5B001C0D9D602E226B01A03000',
          courseName: '國文 吳岳老師 第一堂',
          courseSeq: 1
        },
        global: {
          stubs: {
            Teleport: true,
            Transition: false
          }
        }
      })

      const vm = wrapper.vm as any
      vm.openSubtitleReport()
      vm.reportForm.startTime = '00:00:03'
      vm.reportForm.endTime = '00:00:07'
      vm.reportForm.issueType = 'content_error'
      vm.reportForm.correctText = '正確字幕測試'
      vm.reportForm.description = '發音與文字不合'

      await vm.submitSubtitleReport()

      expect(mockPost).toHaveBeenCalledWith('/reports', {
        type: 'caption',
        video_code: 'B5B001C0D9D602E226B01A03000',
        course_name: '國文 吳岳老師 第一堂',
        student_id: 'Y123456789',
        course_seq: 1,
        caption_start_ms: '3000',
        caption_end_ms: '7000',
        caption_issue_type: '字幕內容有誤',
        caption_text: '正確字幕測試',
        caption_note: '發音與文字不合'
      })

      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
        severity: 'success',
        summary: '回報已送出'
      }))
      expect(vm.isSubtitleReportOpen).toBe(false)
    })

    it('此段沒有字幕且未填寫建議內容時，自動帶入預設文字', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出'
        }
      })

      const wrapper = mount(BaseVideoPlayer, {
        props: {
          src: 'https://example.com/test.mp4',
          videoCode: 'VID999',
          courseName: '物理課程',
          courseSeq: 2
        },
        global: {
          stubs: {
            Teleport: true,
            Transition: false
          }
        }
      })

      const vm = wrapper.vm as any
      vm.openSubtitleReport()
      vm.reportForm.startTime = '00:02:10'
      vm.reportForm.endTime = '00:02:20'
      vm.reportForm.issueType = 'missing'
      vm.reportForm.correctText = ''

      await vm.submitSubtitleReport()

      expect(mockPost).toHaveBeenCalledWith('/reports', expect.objectContaining({
        type: 'caption',
        caption_issue_type: '此段沒有字幕',
        caption_text: '此段沒有字幕'
      }))
    })

    it('支援帶毫秒格式（如 01:47:44.500 或 01:47:44:500）之時間，送出前轉為毫秒整數', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出'
        }
      })

      const wrapper = mount(BaseVideoPlayer, {
        props: {
          src: 'https://example.com/test.mp4',
          videoCode: 'VID_MS_TEST',
          courseName: '物理課程',
          courseSeq: 2
        },
        global: {
          stubs: {
            Teleport: true,
            Transition: false
          }
        }
      })

      const vm = wrapper.vm as any
      vm.openSubtitleReport()
      vm.reportForm.startTime = '01:47:44.500'
      vm.reportForm.endTime = '01:47:48.250'
      vm.reportForm.issueType = 'content_error'
      vm.reportForm.correctText = '修正後的字幕帶毫秒'

      expect(vm.isReportFormValid).toBe(true)

      await vm.submitSubtitleReport()

      expect(mockPost).toHaveBeenCalledWith('/reports', expect.objectContaining({
        type: 'caption',
        caption_start_ms: '6464500',
        caption_end_ms: '6468250',
        caption_text: '修正後的字幕帶毫秒'
      }))
    })

    it('手動輸入不含毫秒之時間時，送出前與 blur 時會自動補上 .000 並轉為毫秒整數', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出'
        }
      })

      const wrapper = mount(BaseVideoPlayer, {
        props: {
          src: 'https://example.com/test.mp4',
          videoCode: 'VID_BLUR_TEST',
          courseName: '物理課程',
          courseSeq: 2
        },
        global: {
          stubs: {
            Teleport: true,
            Transition: false
          }
        }
      })

      const vm = wrapper.vm as any
      vm.openSubtitleReport()

      // 測試 blur 自動補上 .000
      vm.reportForm.startTime = '01:47:44'
      vm.onTimeInputBlur('startTime')
      expect(vm.reportForm.startTime).toBe('01:47:44.000')

      // 測試結束時間未 blur 但在送出時自動補上 .000 並轉為整數
      vm.reportForm.endTime = '01:48:10'
      vm.reportForm.issueType = 'content_error'
      vm.reportForm.correctText = '修正字幕內容'

      await vm.submitSubtitleReport()

      expect(vm.reportForm.endTime).toBe('01:48:10.000')
      expect(mockPost).toHaveBeenCalledWith('/reports', expect.objectContaining({
        type: 'caption',
        caption_start_ms: '6464000',
        caption_end_ms: '6490000'
      }))
    })
  })

  describe('BaseVideoPlayer - 字幕回報的時間輸入 (HH:MM:SS.mmm)', () => {
    const openReport = async () => {
      const wrapper = mount(BaseVideoPlayer, {
        props: {
          src: 'https://example.com/test.mp4',
          videoCode: 'VID_TIME_INPUT',
          courseName: '物理課程',
          courseSeq: 2
        },
        global: {
          stubs: {
            Teleport: { template: '<div><slot /></div>' },
            Transition: false
          }
        }
      })
      const vm = wrapper.vm as any
      // video.js 已被 mock，不會觸發 ready，手動標記播放器就緒讓回報對話框渲染
      vm.isPlayerReady = true
      vm.openSubtitleReport()
      await wrapper.vm.$nextTick()
      const [start, end] = wrapper.findAll('input.time-input')
      return { wrapper, start: start!, end: end! }
    }

    it('貼上的結束時間早於開始時間時，顯示「結束時間不可早於開始時間」', async () => {
      const { wrapper, start, end } = await openReport()

      await start.setValue('00:10:00.000')
      await end.setValue('00:05:00.000')

      expect(wrapper.text()).toContain('結束時間不可早於開始時間')
    })

    it('貼上的時間順序正確時，不顯示反向區間提示', async () => {
      const { wrapper, start, end } = await openReport()

      await start.setValue('00:05:00.000')
      await end.setValue('00:10:00.000')

      expect(wrapper.text()).not.toContain('結束時間不可早於開始時間')
    })

    it('貼上帶毫秒的時間後，原字幕內容換成該時間的字幕', async () => {
      mockSubtitles.value = [
        { startTime: 10.25, endTime: 10.5, text: '第一句字幕' },
        { startTime: 10.5, endTime: 11, text: '第二句字幕' }
      ]
      const { wrapper, start, end } = await openReport()

      await start.setValue('00:00:10.750')
      await end.setValue('00:00:10.950')

      expect(wrapper.find('.original-subtitle-text').exists()).toBe(true)
      expect(wrapper.find('.original-subtitle-text').text()).toBe('第二句字幕')
    })
  })

  describe('QuizPlayer - 答案疑義回報 (type=exam)', () => {
    it('成功送出答案疑義回報時發送符合規格之 ExamReportRequest', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出',
          data: { id: 202 }
        }
      })

      const wrapper = mount(QuizPlayer, {
        props: {
          videoName: 'VID_EXAM_001',
          subjectString: 'MATH_01',
          courseSeq: 3,
          courseName: '數學科模擬試卷'
        },
        global: {
          stubs: {
            Dialog: true,
            Divider: true,
            RadioButton: true,
            Textarea: true,
            Button: true,
            Tag: true,
            Message: true
          }
        }
      })

      const vm = wrapper.vm as any
      const mockQuestion = {
        question_id: 10,
        Question: '請問 1 + 1 等於多少？',
        Options: [
          { id: '1', text: '1', is_answer: false },
          { id: '2', text: '2', is_answer: true },
          { id: '3', text: '3', is_answer: false }
        ],
        Student_answer: '1'
      }

      vm.openDisputeModal(0, mockQuestion)
      expect(vm.disputeDialogVisible).toBe(true)

      // 學生選取第 2 個選項 (id: '2', 代表 B)
      vm.disputeSelectedAnswer = '2'
      vm.disputeReason = '依據數學定理 1+1 應為 2'

      await vm.submitDispute()

      expect(mockPost).toHaveBeenCalledWith('/reports', {
        type: 'exam',
        video_code: 'VID_EXAM_001',
        course_name: '數學科模擬試卷',
        student_id: 'Y123456789',
        course_seq: 3,
        question_id: 10,
        option_id: 1,
        suggested_answer: 'B',
        reason: '依據數學定理 1+1 應為 2'
      })

      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
        severity: 'success',
        summary: '回報成功'
      }))
      expect(vm.disputeDialogVisible).toBe(false)
    })

    it('當題目無 id 時，以 1-based index 題號作為 question_id', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出'
        }
      })

      const wrapper = mount(QuizPlayer, {
        props: {
          videoName: 'VID_NO_ID',
          subjectString: 'ENG_01',
          courseSeq: 1
        },
        global: {
          stubs: {
            Dialog: true,
            Divider: true,
            RadioButton: true,
            Textarea: true,
            Button: true,
            Tag: true,
            Message: true
          }
        }
      })

      const vm = wrapper.vm as any
      const mockQuestionWithoutId = {
        Question: '題目無 ID 測試',
        Options: [
          { id: 'A', text: '選項 A', is_answer: false },
          { id: 'B', text: '選項 B', is_answer: true }
        ],
        Student_answer: ''
      }

      // 傳入第 4 題 (index: 3)
      vm.openDisputeModal(3, mockQuestionWithoutId)
      vm.disputeSelectedAnswer = 'A'
      vm.disputeReason = '選項 A 才是正確答案'

      await vm.submitDispute()

      expect(mockPost).toHaveBeenCalledWith('/reports', expect.objectContaining({
        type: 'exam',
        question_id: 4, // index 3 + 1
        option_id: 1,   // index 0 + 1
        suggested_answer: 'A',
        reason: '選項 A 才是正確答案'
      }))
    })

    it('當題目含有 question_id 與選項含有 option_id 時，以 question_id 與 option_id 送出答案疑義回報', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出'
        }
      })

      const wrapper = mount(QuizPlayer, {
        props: {
          videoName: 'VID_NEW_FORMAT',
          subjectString: 'MATH_01',
          courseSeq: 3,
          courseName: '數學科模擬試卷'
        },
        global: {
          stubs: {
            Dialog: true,
            Divider: true,
            RadioButton: true,
            Textarea: true,
            Button: true,
            Tag: true,
            Message: true
          }
        }
      })

      const vm = wrapper.vm as any
      const mockQuestionWithIds = {
        question_id: 105,
        Question: '新格式題目測試',
        Options: [
          { id: 'A', option_id: 201, text: '選項 A', is_answer: false },
          { id: 'B', option_id: 202, text: '選項 B', is_answer: true }
        ],
        Student_answer: 'A'
      }

      vm.openDisputeModal(0, mockQuestionWithIds)
      vm.disputeSelectedAnswer = 'B'
      vm.disputeReason = '選項 B 是正確的'

      await vm.submitDispute()

      expect(mockPost).toHaveBeenCalledWith('/reports', expect.objectContaining({
        type: 'exam',
        question_id: 105,
        option_id: 201,
        suggested_answer: 'B',
        reason: '選項 B 是正確的'
      }))
    })

    it('提交答案 (submitQuiz) 時，發送之題目資料包含 question_id 與選項之 option_id', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '測驗提交成功'
        }
      })

      const wrapper = mount(QuizPlayer, {
        props: {
          videoName: 'VID_SUBMIT_TEST',
          subjectString: 'MATH_01',
          courseSeq: 3,
          courseName: '數學科模擬試卷'
        },
        global: {
          stubs: {
            Dialog: true,
            Divider: true,
            RadioButton: true,
            Textarea: true,
            Button: true,
            Tag: true,
            Message: true
          }
        }
      })

      const vm = wrapper.vm as any
      vm.quiz = {
        questions: [
          {
            question_id: 88,
            Question: '題目 1',
            Options: [
              { id: 'A', option_id: 188, text: 'A', is_answer: true },
              { id: 'B', option_id: 189, text: 'B', is_answer: false }
            ],
            Student_answer: ''
          }
        ]
      }
      vm.answers = { 0: 'A' }

      await vm.submitQuiz()

      expect(mockPost).toHaveBeenCalledWith('/exam/results', expect.objectContaining({
        video_name: 'VID_SUBMIT_TEST',
        score: 100,
        data: [
          expect.objectContaining({
            question_id: 88,
            Student_answer: 'A',
            Options: expect.arrayContaining([
              expect.objectContaining({ id: 'A', option_id: 188, is_answer: true }),
              expect.objectContaining({ id: 'B', option_id: 189, is_answer: false })
            ])
          })
        ]
      }))
    })
  })

  describe('QuizHistoryTab - 答案疑義回報 (type=exam)', () => {
    it('成功送出答案疑義回報時發送包含 question_id 與 option_id 之 ExamReportRequest', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          success: true,
          message: '回報已送出'
        }
      })

      const wrapper = mount(QuizHistoryTab, {
        global: {
          stubs: {
            DateRangeFilter: true,
            ProgressSpinner: true,
            DataTable: true,
            Column: true,
            Card: true,
            Paginator: true,
            Dialog: true,
            Divider: true,
            RadioButton: true,
            Textarea: true,
            Button: true,
            Tag: true,
            Message: true
          }
        }
      })

      const vm = wrapper.vm as any
      vm.selectedDetail = {
        course_seq: 5,
        video_name: 'VID_HIST_01',
        course_name: '歷史專題',
        score: 80,
        data: []
      }

      const mockHistoryQuestion = {
        question_id: 999,
        Question: '歷史測驗題目',
        Options: [
          { id: 'A', option_id: 8001, text: '選項 A', is_answer: false },
          { id: 'B', option_id: 8002, text: '選項 B', is_answer: true }
        ],
        Student_answer: 'A'
      }

      vm.openDisputeModal(2, mockHistoryQuestion)
      expect(vm.disputeDialogVisible).toBe(true)

      vm.disputeSelectedAnswer = 'B'
      vm.disputeReason = '選項 B 更符合史實'

      await vm.submitDispute()

      expect(mockPost).toHaveBeenCalledWith('/reports', {
        type: 'exam',
        video_code: 'VID_HIST_01',
        course_name: '第1堂',
        student_id: 'Y123456789',
        course_seq: 5,
        question_id: 999,
        option_id: 8001,
        suggested_answer: 'B',
        reason: '選項 B 更符合史實'
      })
      expect(vm.disputeDialogVisible).toBe(false)
    })
  })

  describe('送出失敗時不得顯示後端原始訊息', () => {
    const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'
    const RAW_FIELD_ERROR = 'The reason field is invalid: raw validation text'
    const FAILURE_DETAIL = '送出失敗，請稍後再試。'

    // 回報失敗時元件會將原始內容輸出至 console，測試中靜音
    let warnSpy: ReturnType<typeof vi.spyOn>
    let errorSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    afterEach(() => {
      warnSpy.mockRestore()
      errorSpy.mockRestore()
    })

    const quizStubs = {
      Dialog: true,
      Divider: true,
      RadioButton: true,
      Textarea: true,
      Button: true,
      Tag: true,
      Message: true
    }

    // 三個回報入口：各自備妥「表單已填妥」的狀態並觸發送出
    const reportEntries = [
      {
        name: 'BaseVideoPlayer 字幕回報',
        submit: async () => {
          const wrapper = mount(BaseVideoPlayer, {
            props: {
              src: 'https://example.com/test.mp4',
              videoCode: 'VID_FAIL_CAPTION',
              courseName: '國文 吳岳老師 第一堂',
              courseSeq: 1
            },
            global: { stubs: { Teleport: true, Transition: false } }
          })
          const vm = wrapper.vm as any
          vm.openSubtitleReport()
          vm.reportForm.startTime = '00:00:03'
          vm.reportForm.endTime = '00:00:07'
          vm.reportForm.issueType = 'content_error'
          vm.reportForm.correctText = '正確字幕測試'
          await vm.submitSubtitleReport()
          return { wrapper }
        }
      },
      {
        name: 'QuizPlayer 答案疑義',
        submit: async () => {
          const wrapper = mount(QuizPlayer, {
            props: {
              videoName: 'VID_FAIL_EXAM',
              subjectString: 'MATH_01',
              courseSeq: 3,
              courseName: '數學科模擬試卷'
            },
            global: { stubs: quizStubs }
          })
          const vm = wrapper.vm as any
          vm.openDisputeModal(0, {
            question_id: 10,
            Question: '請問 1 + 1 等於多少？',
            Options: [
              { id: '1', text: '1', is_answer: false },
              { id: '2', text: '2', is_answer: true }
            ],
            Student_answer: '1'
          })
          vm.disputeSelectedAnswer = '2'
          vm.disputeReason = '依據數學定理 1+1 應為 2'
          await vm.submitDispute()
          return { wrapper }
        }
      },
      {
        name: 'QuizHistoryTab 答案疑義',
        submit: async () => {
          const wrapper = mount(QuizHistoryTab, {
            global: {
              stubs: {
                ...quizStubs,
                DateRangeFilter: true,
                ProgressSpinner: true,
                DataTable: true,
                Column: true,
                Card: true,
                Paginator: true
              }
            }
          })
          const vm = wrapper.vm as any
          vm.selectedDetail = {
            course_seq: 5,
            video_name: 'VID_FAIL_HIST',
            course_name: '歷史專題',
            score: 80,
            data: []
          }
          vm.openDisputeModal(2, {
            question_id: 999,
            Question: '歷史測驗題目',
            Options: [
              { id: 'A', option_id: 8001, text: '選項 A', is_answer: false },
              { id: 'B', option_id: 8002, text: '選項 B', is_answer: true }
            ],
            Student_answer: 'A'
          })
          vm.disputeSelectedAnswer = 'B'
          vm.disputeReason = '選項 B 更符合史實'
          await vm.submitDispute()
          return { wrapper }
        }
      }
    ]

    const expectOnlyFixedFailureToast = () => {
      // 一定有送出 /reports 請求，才代表失敗路徑真的被走到
      expect(mockPost).toHaveBeenCalledWith('/reports', expect.any(Object))
      expect(mockToastAdd).toHaveBeenCalledTimes(1)
      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
        severity: 'error',
        detail: FAILURE_DETAIL
      }))
      // 任何 toast 欄位（summary / detail / 其他呼叫）都不得含有後端原始文字
      const allToasts = JSON.stringify(mockToastAdd.mock.calls)
      expect(allToasts).not.toContain(RAW_MESSAGE)
      expect(allToasts).not.toContain(RAW_FIELD_ERROR)
    }

    describe.each(reportEntries)('$name', ({ submit }) => {
      it('後端回應 success: false 並附帶 message 時，toast 只顯示固定失敗文案', async () => {
        mockPost.mockResolvedValue({ data: { success: false, message: RAW_MESSAGE } })

        const { wrapper } = await submit()

        expectOnlyFixedFailureToast()
        expect(wrapper.text()).not.toContain(RAW_MESSAGE)
      })

      it('請求被拒絕且錯誤含 message 與 errors 欄位時，toast 只顯示固定失敗文案', async () => {
        mockPost.mockRejectedValue({
          response: {
            data: {
              message: RAW_MESSAGE,
              errors: { field: [RAW_FIELD_ERROR] }
            }
          }
        })

        const { wrapper } = await submit()

        expectOnlyFixedFailureToast()
        expect(wrapper.text()).not.toContain(RAW_MESSAGE)
        expect(wrapper.text()).not.toContain(RAW_FIELD_ERROR)
      })

      it('請求拋出一般例外 (err.message 為原始文字) 時，toast 只顯示固定失敗文案', async () => {
        mockPost.mockRejectedValue(new Error(RAW_MESSAGE))

        await submit()

        expectOnlyFixedFailureToast()
      })
    })
  })
})
