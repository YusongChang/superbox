import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useUiStore, isAppDialog } from '~/stores/ui'

describe('UI Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('初始狀態', () => {
    const store = useUiStore()
    expect(store.activeDialog).toBeNull()
    expect(store.dialogTargetId).toBeNull()
    expect(store.isSidebarCollapsed).toBe(false)
    expect(store.isMobileNavOpen).toBe(false)
  })

  it('openDialog 帶編號時兩個欄位都被設定', () => {
    const store = useUiStore()
    store.openDialog('notifications', '7')
    expect(store.activeDialog).toBe('notifications')
    expect(store.dialogTargetId).toBe('7')
  })

  it('openDialog 未帶編號時清掉前一次的編號', () => {
    const store = useUiStore()
    store.openDialog('notifications', '7')
    store.openDialog('announcements')
    expect(store.activeDialog).toBe('announcements')
    expect(store.dialogTargetId).toBeNull()
  })

  it('closeDialog 後兩個欄位都回到 null', () => {
    const store = useUiStore()
    store.openDialog('notifications', '7')
    store.closeDialog()
    expect(store.activeDialog).toBeNull()
    expect(store.dialogTargetId).toBeNull()
  })

  describe('isAppDialog', () => {
    it.each(['announcements', 'notifications'])('%s 為真', (value) => {
      expect(isAppDialog(value)).toBe(true)
    })

    it.each([
      ['x', 'x'],
      ['空字串', ''],
      ['null', null],
      ['undefined', undefined],
      ['數字 1', 1],
      ['陣列', ['announcements']],
    ])('%s 為假', (_name, value) => {
      expect(isAppDialog(value)).toBe(false)
    })
  })
})
