import * as z from 'zod'
import { MAX_PLAYERS } from '../game/constants'
import { cleanTopic, cleanWords } from './wordBank'
import type { Difficulty, WordBank } from './wordBank'

const TOKEN_KEY = 'draw-and-guess:deepseek-token:v1'
const WORD_BANKS_KEY = 'draw-and-guess:generated-word-banks:v1'
const CACHE_LIMIT = 20

const cachedBank = z.object({
  theme: z.string().min(1).max(60),
  level: z.enum(['easy', 'normal', 'hard']),
  words: z.array(z.string()).max(20),
})

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeLocal(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function readRememberedToken(): string {
  const value = readLocal(TOKEN_KEY)
  return value && /^[!-~]{1,256}$/.test(value) ? value : ''
}

export function rememberToken(input: string): boolean {
  const value = input.trim()
  return writeLocal(TOKEN_KEY, /^[!-~]{1,256}$/.test(value) ? value : null)
}

export function wordBankKey(theme: string, level: Difficulty): string {
  return JSON.stringify([cleanTopic(theme).toLowerCase(), level])
}

export function readWordCache(): WordBank[] {
  const text = readLocal(WORD_BANKS_KEY)
  if (!text || text.length > 32000) return []
  try {
    const entries: unknown = JSON.parse(text)
    if (!Array.isArray(entries)) return []
    const banks = new Map<string, WordBank>()
    for (const entry of entries) {
      const result = cachedBank.safeParse(entry)
      if (!result.success) continue
      const theme = cleanTopic(result.data.theme)
      const words = cleanWords(result.data.words)
      if (!theme || theme.length > 60 || words.length < MAX_PLAYERS) continue
      const key = wordBankKey(theme, result.data.level)
      if (!banks.has(key)) banks.set(key, { ...result.data, theme, words })
      if (banks.size === CACHE_LIMIT) break
    }
    return [...banks.values()]
  } catch {
    return []
  }
}

export function cacheWordBank(bank: WordBank): { banks: WordBank[]; saved: boolean } {
  const key = wordBankKey(bank.theme, bank.level)
  const banks = [bank, ...readWordCache().filter((entry) => wordBankKey(entry.theme, entry.level) !== key)]
    .slice(0, CACHE_LIMIT)
  return { banks, saved: writeLocal(WORD_BANKS_KEY, JSON.stringify(banks)) }
}

export function clearWordCache(): boolean {
  return writeLocal(WORD_BANKS_KEY, null)
}
