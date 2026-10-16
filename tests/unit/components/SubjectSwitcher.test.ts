import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import SubjectSwitcher from '~/components/shell/SubjectSwitcher.vue'

type Option = { label: string; value: string }
const state = vi.hoisted(() => ({ options: [] as Array<{ label: string; value: string }> }))

vi.mock('~/composables/useSubjectSwitcher', async () => {
  const { ref, computed } = await import('vue')
  return {
    useSubjectSwitcher: () => ({
      courseOptions: computed(() => state.options),
      selectedClassId: ref(''),
      subjectOptions: computed(() => []),
      selectedSubjectId: computed(() => ''),
      selectCourse: vi.fn(),
      selectSubject: vi.fn(),
      ensureLoaded: vi.fn().mockResolvedValue(undefined),
    }),
  }
})

// Select 以最小替身取代；data-testid 由 Vue 穿透到根節點
const SelectStub = {
  name: 'Select',
  props: ['modelValue', 'options', 'optionDisabled'],
  template: '<select class="select-stub"></select>',
}

describe('SubjectSwitcher', () => {
  let wrapper: VueWrapper | undefined

  const mountIt = () => {
    wrapper = mount(SubjectSwitcher, {
      attachTo: document.body,
      global: { stubs: { Select: SelectStub } },
    })
    return wrapper
  }

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    state.options = []
  })

  it('courseOptions 為空時顯示 subject-switcher-empty，沒有兩個選單', () => {
    state.options = []
    const w = mountIt()
    expect(w.find('[data-testid="subject-switcher"]').exists()).toBe(true)
    expect(w.find('[data-testid="subject-switcher-empty"]').text()).toBe('尚未選擇課程')
    expect(w.find('[data-testid="course-select"]').exists()).toBe(false)
    expect(w.find('[data-testid="subject-select"]').exists()).toBe(false)
  })

  it('有課程時渲染 course-select 與 subject-select，不顯示空狀態', () => {
    state.options = [{ label: '高中英文', value: '1001' }]
    const w = mountIt()
    expect(w.find('[data-testid="course-select"]').exists()).toBe(true)
    expect(w.find('[data-testid="subject-select"]').exists()).toBe(true)
    expect(w.find('[data-testid="subject-switcher-empty"]').exists()).toBe(false)
  })

  it('課程選單把 option-disabled 設為 disabled（全過期班級不可選）', () => {
    state.options = [{ label: '高中英文', value: '1001' }]
    const w = mountIt()
    const course = w.findComponent('[data-testid="course-select"]')
    expect(course.exists()).toBe(true)
    expect(course.props('optionDisabled')).toBe('disabled')
    const subject = w.findComponent('[data-testid="subject-select"]')
    expect(subject.props('optionDisabled')).toBe('disabled')
  })

  it.each<[string, Option[]]>([
    ['空狀態', []],
    ['有課程', [{ label: '高中英文', value: '1001' }]],
  ])('%s：根元素內的 keydown 不會到達 window 的監聽器', (_name, options) => {
    state.options = options
    const w = mountIt()
    const onWindowKeydown = vi.fn()
    window.addEventListener('keydown', onWindowKeydown)
    try {
      const root = w.find('[data-testid="subject-switcher"]').element
      root.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      const inner = root.firstElementChild as Element
      expect(inner).toBeTruthy()
      inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
      expect(onWindowKeydown).not.toHaveBeenCalled()

      // 對照組：根元素之外的 keydown 會到達 window，證明監聽器本身有效
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      expect(onWindowKeydown).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('keydown', onWindowKeydown)
    }
  })
})
