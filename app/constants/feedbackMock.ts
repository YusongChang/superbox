import type { FeedbackRecord } from '~/types'

/**
 * 問題回饋展示用假資料（字幕 2 筆、測驗 2 筆）
 * 後端 API 就緒後，改由 API 回傳資料取代本檔。
 */
export const MOCK_FEEDBACK_RECORDS: FeedbackRecord[] = [
  {
    id: 'fb-quiz-002',
    type: 'quiz',
    status: 'processing',
    course_seq: 1004,
    course_name: '超函115年超函體驗課公職-商科體驗班 資料結構與演算法 唐松',
    lesson_title: '快速排序法之分析',
    created_at: '2026-10-20T09:20:00+08:00',
    quiz_detail: {
      questionIndex: 3,
      question: {
        question_id: 4,
        Question: '下列關於快速排序法（Quick Sort）在未採用隨機化 Pivot 時的最差時間複雜度，何者正確？',
        Student_answer: 'B',
        Options: [
          { id: 'A', option_id: 13, text: 'O(n log n)', is_answer: false, wrong_reason: '這是快速排序法的平均時間複雜度，不是最差情況。' },
          {
            id: 'B',
            option_id: 14,
            text: 'O(n²)',
            is_answer: true,
            correct_reason: '最差情況發生於已排序陣列且每次選邊界為基準，複雜度退化為 O(n²)。',
          },
          { id: 'C', option_id: 15, text: 'O(n)', is_answer: false, wrong_reason: '比較排序法的時間複雜度下限為 O(n log n)。' },
          { id: 'D', option_id: 16, text: 'O(log n)', is_answer: false, wrong_reason: 'O(log n) 是遞迴深度的最佳情況，並非整體時間複雜度。' },
        ],
      },
      suggestedAnswerId: 'B',
      reason: '答案本身沒有問題，但選項 (B) 的次方符號在手機版排版顯示重疊，建議修正題目格式，避免影響同學作答辨識。',
    },
  },
  {
    id: 'fb-caption-002',
    type: 'caption',
    status: 'processing',
    course_seq: 1002,
    course_name: '超函115年超函體驗課公職-商科體驗班 線性性代數 唐松',
    lesson_title: '矩陣列運算與高斯消去法',
    created_at: '2026-10-19T10:15:00+08:00',
    caption_detail: {
      startTime: '00:15:30',
      endTime: '00:15:45',
      originalText: '',
      issueType: 'missing',
      correctText: '透過基本列運算，我們可以將增廣矩陣化簡為列簡化梯形矩陣（RREF）。',
      description: '此處為講師口述重點摘要，背景音正常但該 15 秒完全沒有字幕跳出。',
    },
  },
  {
    id: 'fb-caption-001',
    type: 'caption',
    status: 'resolved',
    course_seq: 1001,
    course_name: '超函115年超函體驗課公職-商科體驗班 微積分(一) 唐澤',
    lesson_title: '極限的概念與基礎運算',
    created_at: '2026-10-18T14:32:00+08:00',
    caption_detail: {
      startTime: '00:04:12',
      endTime: '00:04:28',
      originalText: '當 x 趨近於零時，分母不能為零，所以我們要先進行因式分解...',
      issueType: 'content_error',
      correctText: '當 x 趨近於零時，分母不可為零，故需先提出公因式進行消去...',
      description: '影片中老師說的是「提出公因式進行消去」，字幕打成因式分解容易讓初學者混淆觀念。',
    },
  },
  {
    id: 'fb-quiz-001',
    type: 'quiz',
    status: 'resolved',
    course_seq: 1003,
    course_name: '超函115年超函體驗課公職-商科體驗班 普通物理學 唐吉',
    lesson_title: '簡諧運動與彈性力學',
    created_at: '2026-10-17T16:40:00+08:00',
    quiz_detail: {
      questionIndex: 1,
      question: {
        question_id: 2,
        Question: '一質量為 m 之物體懸掛於彈簧常數為 k 之輕彈簧下端作簡諧運動，其震盪週期 T 應為下列何者？',
        Student_answer: 'B',
        Options: [
          {
            id: 'A',
            option_id: 5,
            text: 'T = 2π√(k/m)',
            is_answer: true,
            correct_reason: '系統解析：振動角頻率 ω = √(k/m)，故週期 T = 2π√(k/m)。',
          },
          {
            id: 'B',
            option_id: 6,
            text: 'T = 2π√(m/k)',
            is_answer: false,
            wrong_reason: '系統解析：此公式與題幹所求的週期不符。',
          },
          { id: 'C', option_id: 7, text: 'T = (1/2π)√(k/m)', is_answer: false, wrong_reason: '這是頻率 f 的公式，不是週期。' },
          { id: 'D', option_id: 8, text: 'T = 2π(m/k)', is_answer: false, wrong_reason: '週期與 m/k 的平方根成正比，並非線性關係。' },
        ],
      },
      suggestedAnswerId: 'B',
      reason: '彈簧振子的週期應為 T = 2π√(m/k)，質量越大週期越長。系統將 (A) 設為正確答案，但解析內容與課本公式相反，請老師確認標準答案是否鍵入錯誤。',
    },
  },
]
