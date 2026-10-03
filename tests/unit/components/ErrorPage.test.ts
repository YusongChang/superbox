import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ErrorPage from '~/error.vue'

const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'

const mountErrorPage = (error: Record<string, unknown>) =>
  mountSuspended(ErrorPage, { props: { error: error as never } })

describe('全域錯誤頁 (error.vue)', () => {
  it('顯示固定中文錯誤訊息，不顯示狀態碼與後端原始訊息', async () => {
    const wrapper = await mountErrorPage({
      statusCode: 500,
      statusMessage: 'Internal Server Error',
      message: RAW_MESSAGE
    })

    const text = wrapper.text()
    expect(text).toContain('發生錯誤，請稍後再試')
    expect(text).not.toContain('500')
    expect(text).not.toContain(RAW_MESSAGE)
  })

  it('不再渲染狀態碼元素 (.code)，且保留「返回首頁」按鈕', async () => {
    const wrapper = await mountErrorPage({ statusCode: 500, message: RAW_MESSAGE })

    expect(wrapper.find('.code').exists()).toBe(false)

    const button = wrapper.find('button')
    expect(button.exists()).toBe(true)
    expect(button.text()).toContain('返回首頁')
  })

  it('其他狀態碼 (404) 同樣只顯示固定訊息', async () => {
    const wrapper = await mountErrorPage({
      statusCode: 404,
      message: `Page not found: ${RAW_MESSAGE}`
    })

    const text = wrapper.text()
    expect(text).toContain('發生錯誤，請稍後再試')
    expect(text).not.toContain('404')
    expect(text).not.toContain(RAW_MESSAGE)
    expect(wrapper.find('.code').exists()).toBe(false)
  })

  it('錯誤物件缺少 message 時仍顯示固定訊息', async () => {
    const wrapper = await mountErrorPage({ statusCode: 500 })

    expect(wrapper.text()).toContain('發生錯誤，請稍後再試')
    expect(wrapper.text()).not.toContain('500')
  })
})
