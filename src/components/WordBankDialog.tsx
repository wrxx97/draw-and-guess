import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { cleanTopic, parseWordDraft } from '../ai/wordBank'
import type { Difficulty, ThemeGenerator, WordBank } from '../ai/wordBank'
import { cacheWordBank, clearWordCache, readRememberedToken, readWordCache, rememberToken, wordBankKey } from '../ai/wordCache'
import { MAX_PLAYERS } from '../game/constants'
import { Modal } from './Modal'

interface Props {
  bank: WordBank | null
  generator: ThemeGenerator
  close: () => void
  apply: (value: WordBank | null) => void
}

const difficultyNames: Record<Difficulty, string> = { easy: '简单', normal: '普通', hard: '进阶' }

export function WordBankDialog({ bank, generator, close, apply }: Props) {
  const dismissed = useRef(false)
  const [token, setToken] = useState(readRememberedToken)
  const [remember, setRemember] = useState(Boolean(token))
  const [cachedBanks, setCachedBanks] = useState(readWordCache)
  const [theme, setTheme] = useState(bank?.theme ?? '')
  const [level, setLevel] = useState<Difficulty>(bank?.level ?? 'normal')
  const [draft, setDraft] = useState(bank?.words.join('\n') ?? '')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState({ message: bank ? '当前词库含 ' + bank.words.length + ' 个词组。' : '', error: false })
  const words = parseWordDraft(draft)
  const currentKey = wordBankKey(theme, level)
  const cached = cachedBanks.find((entry) => wordBankKey(entry.theme, entry.level) === currentKey)

  function finish() {
    dismissed.current = true
    generator.cancel()
    close()
  }

  function loadCached(bank: WordBank) {
    setTheme(bank.theme)
    setLevel(bank.level)
    setDraft(bank.words.join('\n'))
    setStatus({ message: '已载入 ' + bank.words.length + ' 个缓存词组。可以编辑后用于下一局。', error: false })
  }

  function updateRemember(value: boolean) {
    if (!rememberToken(value ? token : '')) {
      setStatus({ message: '当前浏览器无法修改本地 Token。', error: true })
      return
    }
    setRemember(value)
  }

  function updateToken(value: string) {
    setToken(value)
    if (remember && !rememberToken(value)) {
      setStatus({ message: '当前浏览器无法保存 Token。', error: true })
    }
  }

  function clearToken() {
    if (!rememberToken('')) {
      setStatus({ message: '当前浏览器无法清除本地 Token。', error: true })
      return
    }
    setToken('')
    setRemember(false)
    setStatus({ message: '已清除 Token。', error: false })
  }

  function clearBanks() {
    if (!clearWordCache()) {
      setStatus({ message: '当前浏览器无法清除词库缓存。', error: true })
      return
    }
    setCachedBanks([])
    setStatus({ message: '已清除生成记录。', error: false })
  }

  async function generate() {
    if (busy) return
    setBusy(true)
    setStatus({ message: '正在请 DeepSeek 出题…', error: false })
    try {
      const generated = await generator.generate(token, theme, level)
      if (dismissed.current) return
      const { banks, saved } = cacheWordBank({ theme: cleanTopic(theme), level, words: generated })
      if (saved) setCachedBanks(banks)
      setDraft(generated.join('\n'))
      setStatus({
        message: '生成了 ' + generated.length + ' 个可用词组。'
          + (saved ? '已保存到本地缓存。' : '当前浏览器无法写入缓存，可以直接用于下一局。'),
        error: false,
      })
    } catch (error) {
      if (!dismissed.current) {
        setStatus({ message: error instanceof Error ? error.message : '请求失败，请稍后再试。', error: true })
      }
    } finally {
      if (!dismissed.current) setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (cached) loadCached(cached)
    else void generate()
  }

  return (
    <Modal title="AI 主题词库" className="word-dialog" close={finish}>
      <form onSubmit={submit}>
        <div className="word-fields">
          <div className="field">
            <label htmlFor="word-theme">主题</label>
            <input id="word-theme" value={theme} maxLength={60} autoComplete="off" readOnly={busy}
              placeholder="例如童年零食、城市交通" autoFocus required onChange={(event) => setTheme(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="word-level">难度</label>
            <select id="word-level" value={level} disabled={busy} onChange={(event) => {
              const value = event.target.value
              if (value === 'easy' || value === 'normal' || value === 'hard') setLevel(value)
            }}>
              {Object.entries(difficultyNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="word-token">DeepSeek API Token</label>
          <input id="word-token" type="password" maxLength={256} autoComplete="off" spellCheck={false} value={token}
            placeholder="粘贴你的 Token" aria-describedby="word-api-help" readOnly={busy}
            onChange={(event) => updateToken(event.target.value)} />
          <div className="token-controls">
            <label className="token-remember">
              <input type="checkbox" checked={remember} disabled={busy}
                onChange={(event) => updateRemember(event.target.checked)} />
              记住 Token（当前浏览器）
            </label>
            {(token || remember) && <button className="btn quiet small" type="button" disabled={busy} onClick={clearToken}>清除 Token</button>}
          </div>
          <p className="detail" id="word-api-help">生成时会将主题和难度发给 DeepSeek，并使用你的 API 额度。</p>
        </div>
        <div className="actions">
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? '正在生成…' : cached ? '使用缓存' : '生成词组'}
          </button>
          {cached && <button className="btn" type="button" disabled={busy} onClick={() => void generate()}>重新生成</button>}
        </div>
        <p id="word-status" className={status.error ? 'detail error' : 'detail'} role="status">{status.message}</p>
      </form>
      <div className="word-editor">
        {cachedBanks.length > 0 && (
          <div className="cached-words field">
            <label htmlFor="word-cache">最近生成的词库</label>
            <div className="cache-controls">
              <select id="word-cache" value="" disabled={busy} onChange={(event) => {
                const value = event.target.value
                const choice = cachedBanks.find((entry) => wordBankKey(entry.theme, entry.level) === value)
                if (choice) loadCached(choice)
              }}>
                <option value="">选择已缓存的词库</option>
                {cachedBanks.map((entry) => (
                  <option key={wordBankKey(entry.theme, entry.level)} value={wordBankKey(entry.theme, entry.level)}>
                    {entry.theme} · {difficultyNames[entry.level]} · {entry.words.length} 个词
                  </option>
                ))}
              </select>
              <button className="btn quiet small" type="button" disabled={busy} onClick={clearBanks}>清除缓存</button>
            </div>
          </div>
        )}
        <label htmlFor="word-preview">预览与编辑</label>
        <textarea id="word-preview" rows={5} maxLength={420} aria-describedby="word-rule"
          placeholder="生成后会在这里显示，也可以直接粘贴" value={draft} readOnly={busy}
          onChange={(event) => setDraft(event.target.value)} />
        <p className="detail" id="word-rule">每行一个，保留 8–20 个不同的中文词组，每个 2–8 字。</p>
        <div className="actions">
          <button className="btn primary" type="button" disabled={busy || words.length < MAX_PLAYERS}
            onClick={() => { apply({ theme: cleanTopic(theme).slice(0, 60) || '自选主题', level, words }); finish() }}>
            用于下一局
          </button>
          {bank && (
            <button className="btn quiet" type="button" disabled={busy} onClick={() => { apply(null); finish() }}>恢复内置词库</button>
          )}
        </div>
      </div>
    </Modal>
  )
}
