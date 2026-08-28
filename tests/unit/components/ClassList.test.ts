import { describe, it, expect, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import ClassList from '~/components/myCourses/ClassList.vue'
import { ref } from 'vue'

// 1. Mock modules
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({
    post: vi.fn().mockResolvedValue({ data: { success: true, data: { list: [] } } })
  })
}))

vi.stubGlobal('navigateTo', vi.fn())

describe('ClassList', () => {
  const mockClasses = [
    {
      id: '1',
      title: 'Class 1',
      expiryDate: '2026-12-31',
      subjects: []
    },
    {
      id: '2',
      title: 'Class 2',
      expiryDate: '2026-12-31',
      subjects: []
    }
  ]

  it('renders a list of class tabs', () => {
    const wrapper = shallowMount(ClassList, {
      props: {
        classes: mockClasses as any
      }
    })

    const tabs = wrapper.findAll('button')
    expect(tabs.length).toBeGreaterThanOrEqual(2)
    expect(tabs[0]?.text()).toContain('Class 1')
    expect(tabs[1]?.text()).toContain('Class 2')
  })
})
