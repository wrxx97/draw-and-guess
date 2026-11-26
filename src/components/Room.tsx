import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { WordBank } from '../ai/wordBank'
import { formatRoundDuration, MAX_PLAYERS, ROUND_DURATIONS } from '../game/constants'
import type { RoomSnapshot } from '../game/protocol'
import type { RoomSession } from '../game/roomSession'
import { DrawingBoard } from './DrawingBoard'

interface Props {
  view: RoomSnapshot
  host: boolean
  roomCode: string
  signalStatus: string
  bank: WordBank | null
  session: RoomSession
  openWordBank: () => void
}

function GuessPanel({ view, session }: { view: RoomSnapshot; session: RoomSession }) {
  const [text, setText] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const version = JSON.stringify(view.entries)
  const isDrawer = view.phase === 'play' && view.drawer === view.you
  const guessed = view.players.find(({ id }) => id === view.you)?.guessed
  const guessing = view.phase === 'play' && !isDrawer && !guessed && (view.remaining ?? 0) > 0

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [version])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (session.guess(text)) setText('')
  }

  return (
    <section className="side card">
      <h2>猜词</h2>
      <div ref={log} className="log" role="log" aria-label="本轮猜词记录">
        {view.entries.length === 0 && <p className="detail">本轮猜词会显示在这里。</p>}
        {view.entries.map((entry, index) => (
          <p key={index} className={entry.correct ? 'correct' : ''}>
            {entry.correct ? entry.name + ' 猜对了！' : entry.name + '：' + entry.text}
          </p>
        ))}
      </div>
      <form className="guess-form" onSubmit={submit}>
        <label htmlFor="guess" className="visually-hidden">输入你的答案</label>
        <input id="guess" maxLength={48} placeholder="输入答案" autoComplete="off" disabled={!guessing}
          value={text} onChange={(event) => setText(event.target.value)} />
        <button className="btn primary small" type="submit" disabled={!guessing}>发送</button>
      </form>
      <p className="guess-help detail">
        {isDrawer ? '你是本轮画手。' : view.phase === 'play' && guessed
          ? '你已猜中，等其他玩家完成本轮。' : '答对得 10 分，画手得 5 分。'}
      </p>
    </section>
  )
}

function Players({ view }: { view: RoomSnapshot }) {
  return (
    <section className="side card">
      <h2>玩家 {view.players.length} / {MAX_PLAYERS}</h2>
      <ul className="players">
        {view.players.map((player) => {
          const labels: string[] = []
          if (player.id === view.you) labels.push('你')
          if (player.id === 'host') labels.push('房主')
          if (player.id === view.drawer && view.phase === 'play') labels.push('画手')
          else if (player.guessed && view.phase !== 'finished') labels.push('已猜中')
          return (
            <li className="player" key={player.id}>
              <span className="avatar" aria-hidden="true">{Array.from(player.name)[0]}</span>
              <span className="member">{player.name}{labels.length > 0 && <small className="badge">{labels.join(' · ')}</small>}</span>
              <strong>{player.score} 分</strong>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function Room({ view, host, roomCode, signalStatus, bank, session, openWordBank }: Props) {
  const codeField = useRef<HTMLInputElement>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const open = host && (view.phase === 'lobby' || view.phase === 'finished')
  const answer = view.phase === 'reveal' ? view.word : ''
  const status = view.phase === 'lobby'
    ? (view.players.length < 2 ? '至少两位玩家才能开始。' : '玩家已连接，等待房主开始。')
    : view.phase === 'finished' ? '本局已结束。' : '第 ' + (view.turn + 1) + ' / ' + view.total + ' 轮'

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(roomCode)
      setCopyStatus('房间码已复制。')
    } catch {
      codeField.current?.focus()
      codeField.current?.select()
      setCopyStatus('房间码已选中，按 Ctrl+C 或 ⌘C 复制。')
    }
  }

  return (
    <section aria-labelledby="room-title">
      <div className={answer ? 'round-answer' : 'visually-hidden'} role="status" aria-atomic="true">
        {answer && (
          <>
            <p>第 {view.turn + 1} 轮答案</p>
            <strong>{answer}</strong>
          </>
        )}
      </div>
      <div className="room-top">
        <div>
          <h1 id="room-title">朋友房间</h1>
          <p className="detail">{status}</p>
          {host && bank && <p className="detail">主题词库 · {bank.theme} · {bank.words.length} 个词组</p>}
          {signalStatus && <p className="detail error" role="status">{signalStatus}</p>}
          {open && copyStatus && <p className="detail" role="status">{copyStatus}</p>}
        </div>
        {open && (
          <div className="actions">
            <div className="room-code">
              <label htmlFor="room-code">房间码</label>
              <input id="room-code" ref={codeField} value={roomCode} readOnly spellCheck={false} />
              <button className="btn small" type="button" onClick={copyRoomCode}>复制</button>
            </div>
            <div className="round-duration">
              <label htmlFor="round-duration">每轮时长</label>
              <select id="round-duration" value={view.roundSeconds}
                onChange={(event) => session.setRoundSeconds(Number(event.target.value))}>
                {ROUND_DURATIONS.map((seconds) => <option key={seconds} value={seconds}>{formatRoundDuration(seconds)}</option>)}
              </select>
            </div>
            <button className="btn" type="button" aria-haspopup="dialog" onClick={openWordBank}>AI 主题词库</button>
            <button className="btn primary" type="button" disabled={view.players.length < 2}
              onClick={() => { setCopyStatus(''); session.start(bank?.words) }}>
              {view.phase === 'finished' ? '再玩一局' : '开始游戏'}
            </button>
          </div>
        )}
      </div>
      <div className="play">
        <DrawingBoard view={view} session={session} />
        <aside className="aside">
          <Players view={view} />
          <GuessPanel key={view.gameId + '/' + view.turn} view={view} session={session} />
        </aside>
      </div>
    </section>
  )
}
