import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { formatRoundDuration, INKS } from '../game/constants'
import { DrawingHistory } from '../game/drawingHistory'
import type { DrawEvent, RoomSnapshot } from '../game/protocol'
import type { RoomSession } from '../game/roomSession'

interface ActiveStroke {
  pointer: number
  ink: number
  path: number[]
  pending: number[]
}

function paint(canvas: HTMLCanvasElement, event: DrawEvent) {
  const pen = canvas.getContext('2d')
  if (!pen) return
  const { width, height } = canvas
  if (event.type === 'clear') {
    pen.clearRect(0, 0, width, height)
    return
  }
  const { points, ink } = event
  const erasing = ink === INKS.length
  pen.save()
  pen.globalCompositeOperation = erasing ? 'destination-out' : 'source-over'
  pen.fillStyle = pen.strokeStyle = erasing ? '#000' : INKS[ink].color
  pen.lineWidth = erasing ? 30 : 7.5
  pen.lineCap = pen.lineJoin = 'round'
  const x = points[0] * width
  const y = points[1] * height
  pen.beginPath()
  pen.arc(x, y, pen.lineWidth / 2, 0, 2 * Math.PI)
  pen.fill()
  pen.beginPath()
  pen.moveTo(x, y)
  for (let index = 2; index < points.length; index += 2) {
    pen.lineTo(points[index] * width, points[index + 1] * height)
  }
  pen.stroke()
  pen.restore()
}

function getPoint(event: PointerEvent<HTMLCanvasElement>): [number, number] {
  const box = event.currentTarget.getBoundingClientRect()
  const round = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000
  return [round((event.clientX - box.left) / box.width), round((event.clientY - box.top) / box.height)]
}

export function DrawingBoard({ view, session }: { view: RoomSnapshot; session: RoomSession }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const active = useRef<ActiveStroke | null>(null)
  const frame = useRef<number | null>(null)
  const paintedRound = useRef('')
  const [history] = useState(() => new DrawingHistory())
  const roundKey = view.gameId + '/' + view.turn
  const [brush, setBrush] = useState({ round: roundKey, ink: 0 })
  const [strokeActive, setStrokeActive] = useState(false)
  const [historyState, setHistoryState] = useState({ round: '', undo: false, redo: false, clear: false })
  const ink = brush.round === roundKey ? brush.ink : 0
  const playing = view.phase === 'play'
  const remaining = view.remaining ?? 0
  const writable = playing && view.you === view.drawer && remaining > 0
  const drawer = view.players.find(({ id }) => id === view.drawer)?.name ?? '画手'

  const stop = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    const stroke = active.current
    active.current = null
    if (stroke) setStrokeActive(false)
    if (stroke && canvas.current?.hasPointerCapture(stroke.pointer)) {
      canvas.current.releasePointerCapture(stroke.pointer)
    }
  }, [])

  const ensureSurface = useCallback((key: string) => {
    const surface = canvas.current
    if (surface && paintedRound.current !== key) {
      surface.getContext('2d')?.clearRect(0, 0, surface.width, surface.height)
      paintedRound.current = key
    }
    return surface
  }, [])

  useLayoutEffect(() => {
    history.reset()
    ensureSurface(roundKey)
    return stop
  }, [ensureSurface, history, roundKey, stop])

  useLayoutEffect(() => {
    if (!writable) stop()
  }, [stop, writable])

  useLayoutEffect(() => session.subscribeDrawing((event) => {
    const surface = ensureSurface(event.gameId + '/' + event.turn)
    if (surface) paint(surface, event)
  }), [ensureSurface, session])

  function sendStroke(stroke: ActiveStroke, points: number[]) {
    session.draw({ type: 'stroke', gameId: view.gameId, turn: view.turn, ink: stroke.ink, points })
  }

  function updateHistoryControls() {
    setHistoryState({ round: roundKey, undo: history.canUndo, redo: history.canRedo, clear: history.canClear })
  }

  function flush() {
    frame.current = null
    const stroke = active.current
    if (!stroke || stroke.pending.length < 4) return
    const points = stroke.pending
    stroke.pending = points.slice(-2)
    sendStroke(stroke, points)
  }

  function appendPoint(stroke: ActiveStroke, [x, y]: [number, number]) {
    if (stroke.path.at(-2) === x && stroke.path.at(-1) === y) return
    stroke.path.push(x, y)
    stroke.pending.push(x, y)
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!writable || active.current || event.button !== 0) return
    event.preventDefault()
    const point = getPoint(event)
    const stroke = { pointer: event.pointerId, ink, path: [...point], pending: [...point] }
    active.current = stroke
    setStrokeActive(true)
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    sendStroke(stroke, [...point, ...point])
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = active.current
    if (!stroke || stroke.pointer !== event.pointerId) return
    appendPoint(stroke, getPoint(event))
    if (stroke.pending.length >= 100) {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      flush()
    } else if (frame.current === null && stroke.pending.length >= 4) {
      frame.current = requestAnimationFrame(flush)
    }
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = active.current
    if (!stroke || stroke.pointer !== event.pointerId) return
    if (event.type === 'pointerup') appendPoint(stroke, getPoint(event))
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    flush()
    history.commit({ type: 'stroke', ink: stroke.ink, points: stroke.path })
    updateHistoryControls()
    stop()
  }

  function restore(direction: 'undo' | 'redo'): boolean {
    if (!writable || active.current || !history[direction]()) return false
    for (const packet of history.replay({ gameId: view.gameId, turn: view.turn })) session.draw(packet)
    updateHistoryControls()
    return true
  }

  function clearBoard() {
    if (!writable || active.current || !history.canClear) return
    history.commit({ type: 'clear' })
    session.draw({ type: 'clear', gameId: view.gameId, turn: view.turn })
    updateHistoryControls()
  }

  function handleHistoryShortcut(event: KeyboardEvent<HTMLElement>) {
    if ((!event.ctrlKey && !event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    const direction = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' ? 'redo' : null
    if (direction && restore(direction)) event.preventDefault()
  }

  const toolsReady = !strokeActive && historyState.round === roundKey
  const title = playing ? (writable ? '你的词语是「' + view.word + '」' : drawer + ' 正在画图')
    : view.phase === 'reveal' ? '答案是「' + view.word + '」' : view.phase === 'finished' ? '游戏结果' : '画板'
  const info = playing ? (writable ? '用图画给朋友提示。' : '提示 · ' + view.clue + ' 个字')
    : view.phase === 'reveal' ? view.reason + ' 即将进入下一轮。' : ''
  const countdown = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0')

  return (
    <section className="board card" aria-labelledby="board-title" onKeyDown={handleHistoryShortcut}>
      <div className="board-head">
        <div><h2 id="board-title">{title}</h2><p className="detail">{info}</p></div>
        {playing && (
          <span className={'clock' + (remaining <= 10 ? ' low' : '')} role="timer" aria-label="剩余时间">
            {countdown}
          </span>
        )}
      </div>
      <div className={writable ? 'paper writable' : 'paper'}
        onContextMenu={(event) => { if (writable) event.preventDefault() }}>
        <canvas ref={canvas} id="canvas" width={1080} height={720} aria-label="共享画板"
          tabIndex={writable ? 0 : undefined} draggable={false}
          className={writable ? 'writable' : ''} onPointerDown={start} onPointerMove={move} onPointerUp={end}
          onPointerCancel={end} onLostPointerCapture={end} />
        {view.phase === 'lobby' && (
          <div className="board-message">
            <h3>{view.players.length < 2 ? '等待好友加入' : '准备好就开画'}</h3>
            <p className="detail">每人轮流画一次，每轮限时 {formatRoundDuration(view.roundSeconds)}。</p>
          </div>
        )}
        {view.phase === 'finished' && (
          <div className="board-message">
            <h3>本局得分</h3>
            {view.reason && <p className="detail">{view.reason}</p>}
            <ol className="score-list">
              {[...view.players].sort((a, b) => b.score - a.score).map((player) => (
                <li key={player.id}>{player.name} · {player.score} 分</li>
              ))}
            </ol>
          </div>
        )}
      </div>
      {writable && (
        <div className="tools">
          <span>画笔</span>
          <div className="swatches" role="group" aria-label="画笔颜色">
            {INKS.map(({ name, color }, index) => (
              <button key={name} className="swatch" type="button" aria-label={name} aria-pressed={ink === index}
                style={{ '--swatch': color } as CSSProperties} onClick={() => setBrush({ round: roundKey, ink: index })} />
            ))}
          </div>
          <button className={'btn small' + (ink === INKS.length ? ' primary' : '')} type="button"
            aria-pressed={ink === INKS.length} onClick={() => setBrush({ round: roundKey, ink: ink === INKS.length ? 0 : INKS.length })}>
            橡皮擦
          </button>
          <div className="history-tools" role="group" aria-label="画板历史">
            <button className="btn small" type="button" title="Ctrl/⌘+Z"
              disabled={!toolsReady || !historyState.undo} onClick={() => restore('undo')}>撤销</button>
            <button className="btn small" type="button" title="Ctrl/⌘+Shift+Z"
              disabled={!toolsReady || !historyState.redo} onClick={() => restore('redo')}>重做</button>
            <button className="btn quiet small" type="button" disabled={!toolsReady || !historyState.clear}
              onClick={clearBoard}>清空画板</button>
          </div>
        </div>
      )}
    </section>
  )
}
