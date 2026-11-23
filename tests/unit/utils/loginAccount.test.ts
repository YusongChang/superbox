import { describe, it, expect } from 'vitest'
import { detectAccountType, normalizeLoginAccount, validateLoginAccount } from '~/utils/loginAccount'

describe('detectAccountType 帳號類型判斷', () => {
  it('含 @ 視為 email', () => {
    expect(detectAccountType('a@b.com')).toBe('email')
    expect(detectAccountType('abc@')).toBe('email')
  })

  it('全部是數字視為手機', () => {
    expect(detectAccountType('0912345678')).toBe('phone')
    expect(detectAccountType('123')).toBe('phone')
  })

  it('其他視為身分證', () => {
    expect(detectAccountType('A123456789')).toBe('pid')
    expect(detectAccountType('a1234')).toBe('pid')
  })

  it('空字串視為身分證（由驗證回報空白）', () => {
    expect(detectAccountType('')).toBe('pid')
  })
})

describe('normalizeLoginAccount 正規化', () => {
  it('去除前後空白', () => {
    expect(normalizeLoginAccount('  0912345678  ')).toBe('0912345678')
    expect(normalizeLoginAccount(' a@b.com ')).toBe('a@b.com')
  })

  it('身分證轉大寫', () => {
    expect(normalizeLoginAccount(' a123456789 ')).toBe('A123456789')
  })

  it('Email 保持原大小寫', () => {
    expect(normalizeLoginAccount('Abc@Example.COM')).toBe('Abc@Example.COM')
  })

  it('手機保持原樣', () => {
    expect(normalizeLoginAccount('0912345678')).toBe('0912345678')
  })
})

describe('validateLoginAccount 驗證', () => {
  describe('空白', () => {
    it.each(['', '   '])('"%s" 回報請輸入帳號', (v) => {
      expect(validateLoginAccount(v)).toBe('請輸入帳號')
    })
  })

  describe('全形字元（最先檢查）', () => {
    it.each(['Ａ123456789', '０９１２３４５６７８', 'ａ@b.com', '測試@b.com'])('"%s" 回報全型字元', (v) => {
      expect(validateLoginAccount(v)).toBe('帳號禁止輸入全型字元')
    })
  })

  describe('身分證', () => {
    it('合法', () => {
      expect(validateLoginAccount('A123456789')).toBeNull()
      expect(validateLoginAccount('a123456789')).toBeNull()
      expect(validateLoginAccount('  A123456789  ')).toBeNull()
    })

    it('長度不是 10 碼', () => {
      expect(validateLoginAccount('A12345678')).toBe('帳號必須為 10 碼')
      expect(validateLoginAccount('A1234567890')).toBe('帳號必須為 10 碼')
    })

    it('開頭不是英文字母', () => {
      expect(validateLoginAccount('_123456789')).toBe('帳號開頭必須為英文字母')
      // 開頭字母錯誤優先於長度錯誤
      expect(validateLoginAccount('_1234')).toBe('帳號開頭必須為英文字母')
    })
  })

  describe('手機', () => {
    it('合法：09 開頭 10 碼數字', () => {
      expect(validateLoginAccount('0912345678')).toBeNull()
      expect(validateLoginAccount(' 0912345678 ')).toBeNull()
    })

    it.each(['091234567', '09123456789', '0212345678', '1912345678', '123'])('"%s" 不合法', (v) => {
      expect(validateLoginAccount(v)).toBe('手機號碼須為 09 開頭的 10 碼數字')
    })
  })

  describe('Email', () => {
    it.each(['a@b.com', 'user.name+tag@example.co.uk', 'Abc@Example.COM', '  a@b.com  '])('"%s" 合法', (v) => {
      expect(validateLoginAccount(v)).toBeNull()
    })

    it.each(['abc@', '@b.com', 'a@b', 'a@b.', 'a b@c.com', 'a@@b.com', 'a@b@c.com'])('"%s" 不合法', (v) => {
      expect(validateLoginAccount(v)).toBe('Email 格式不正確')
    })

    it('超過 254 字元不合法', () => {
      const long = `${'a'.repeat(250)}@b.com`
      expect(long.length).toBeGreaterThan(254)
      expect(validateLoginAccount(long)).toBe('Email 格式不正確')
    })

    it('剛好 254 字元合法', () => {
      const domain = '@b.com'
      const ok = `${'a'.repeat(254 - domain.length)}${domain}`
      expect(ok.length).toBe(254)
      expect(validateLoginAccount(ok)).toBeNull()
    })
  })
})
