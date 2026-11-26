import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { cleanTopic, parseWordDraft } from '../ai/wordBank'
import type { Difficulty, ThemeGenerator, WordBank } from '../ai/wordBank'
import { MAX_PLAYERS } from '../game/constants'
import { Modal } from './Modal'

interface Props {
  bank: WordBank | null
  generator: ThemeGenerator
  close: () => void
  apply: (value: WordBank | null) => void
}

export function WordBankDialog({ bank, generator, close, apply }: Props) {
  const token = useRef<HTMLInputElement>(null)
  const dismissed = useRef(false)
  const [theme, setTheme] = useState(bank?.theme ?? '')
  const [level, setLevel] = useState<Difficulty>(bank?.level ?? 'normal')
  const [draft, setDraft] = useState(bank?.words.join('\n') ?? '')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState({ message: bank ? '当前词库含 ' + bank.words.length + ' 个词组。' : '', error: false })
  const words = parseWordDraft(draft)

  function finish() {
    dismissed.current = true
    generator.cancel()
    if (token.current) token.current.value = ''
    close()
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setStatus({ message: '正在请 DeepSeek 出题…', error: false })
    try {
      const generated = await generator.generate(token.current?.value ?? '', theme, level)
      if (dismissed.current) return
      setDraft(generated.join('\n'))
      setStatus({ message: '生成了 ' + generated.length + ' 个可用词组。可以编辑后用于下一局。', error: false })
    } catch (error) {
      if (!dismissed.current) {
        setStatus({ message: error instanceof Error ? error.message : '请求失败，请稍后再试。', error: true })
      }
    } finally {
      if (!dismissed.current) setBusy(false)
    }
  }

  return (
    <Modal title="AI 主题词库" className="word-dialog" close={finish}>
      <form onSubmit={generate}>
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
              <option value="easy">简单</option>
              <option value="normal">普通</option>
              <option value="hard">进阶</option>
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="word-token">DeepSeek API Token</label>
          <input ref={token} id="word-token" type="password" maxLength={256} autoComplete="off" spellCheck={false}
            placeholder="粘贴你的 Token" aria-describedby="word-api-help" readOnly={busy} required />
          <p className="detail" id="word-api-help">生成会将主题和难度发给 DeepSeek，并使用你的 API 额度。关闭窗口会清除 Token。</p>
        </div>
        <button className="btn primary" type="submit" disabled={busy}>{busy ? '正在生成…' : '生成词组'}</button>
        <p id="word-status" className={status.error ? 'detail error' : 'detail'} role="status">{status.message}</p>
      </form>
      <div className="word-editor">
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
