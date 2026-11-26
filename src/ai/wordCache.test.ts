import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cacheWordBank, clearWordCache, readRememberedToken, readWordCache, rememberToken, wordBankKey } from './wordCache'

const words = ['冰糖葫芦', '爆米花', '大白兔', '麦芽糖', '芝麻糖', '雪糕', '糖画', '棉花糖']
const items = new Map<string, string>()

beforeEach(() => {
  items.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value) },
    removeItem: (key: string) => { items.delete(key) },
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('word bank browser storage', () => {
  it('stores and clears the remembered token independently of cached words', () => {
    expect(readRememberedToken()).toBe('')
    expect(rememberToken('  sk-synthetic-test  ')).toBe(true)
    expect(readRememberedToken()).toBe('sk-synthetic-test')
    expect(cacheWordBank({ theme: '童年零食', level: 'easy', words }).saved).toBe(true)
    expect(rememberToken('')).toBe(true)
    expect(readRememberedToken()).toBe('')
    expect(readWordCache()).toHaveLength(1)
    expect(clearWordCache()).toBe(true)
    expect(readWordCache()).toEqual([])
  })

  it('reuses normalized themes with the same difficulty and caps recent banks', () => {
    expect(wordBankKey('　ＡＮＩＭＡＬＳ　', 'easy')).toBe(wordBankKey('animals', 'easy'))
    cacheWordBank({ theme: 'animals', level: 'easy', words })
    cacheWordBank({ theme: 'ＡＮＩＭＡＬＳ', level: 'easy', words: [...words].reverse() })
    expect(readWordCache()).toHaveLength(1)
    expect(readWordCache()[0].words).toEqual([...words].reverse())
    cacheWordBank({ theme: 'animals', level: 'normal', words })
    expect(readWordCache()).toHaveLength(2)
    for (let index = 0; index < 21; index++) cacheWordBank({ theme: '主题 ' + index, level: 'hard', words })
    expect(readWordCache().map(({ theme }) => theme)).toEqual(
      Array.from({ length: 20 }, (_, index) => '主题 ' + (20 - index)),
    )
  })

  it('drops invalid stored data and works when browser storage is blocked', () => {
    cacheWordBank({ theme: '童年零食', level: 'easy', words })
    const key = [...items.keys()][0]
    items.set(key, JSON.stringify([{ theme: '坏词库', level: 'easy', words: ['<script>', '雪糕'] }]))
    expect(readWordCache()).toEqual([])
    items.set(key, '{invalid')
    expect(readWordCache()).toEqual([])
    vi.stubGlobal('localStorage', {
      getItem() { throw new DOMException('Blocked') },
      setItem() { throw new DOMException('Blocked') },
    })
    expect(readRememberedToken()).toBe('')
    expect(rememberToken('synthetic')).toBe(false)
    expect(cacheWordBank({ theme: '童年零食', level: 'easy', words }).saved).toBe(false)
  })
})
