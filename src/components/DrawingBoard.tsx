import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { INKS, ROUND_SECONDS } from '../game/constants'
import type { DrawEvent, RoomSnapshot } from '../game/protocol'
import type { RoomSession } from '../game/roomSession'

interface ActiveStroke {
  pointer: number
  ink: number
  points: number[]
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
  const roundKey = view.gameId + '/' + view.turn
  const [brush, setBrush] = useState({ round: roundKey, ink: 0 })
  const ink = brush.round === roundKey ? brush.ink : 0
  const playing = view.phase === 'play'
  const writable = playing && view.you === view.drawer && (view.remaining ?? 0) > 0
  const drawer = view.players.find(({ id }) => id === view.drawer)?.name ?? '画手'

  const stop = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    const stroke = active.current
    active.current = null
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
    ensureSurface(roundKey)
    return stop
  }, [ensureSurface, roundKey, stop])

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

  function flush() {
    frame.current = null
    const stroke = active.current
    if (!stroke || stroke.points.length < 4) return
    const points = stroke.points
    stroke.points = points.slice(-2)
    sendStroke(stroke, points)
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!writable || active.current || event.button !== 0) return
    event.preventDefault()
    const point = getPoint(event)
    const stroke = { pointer: event.pointerId, ink, points: point }
    active.current = stroke
    event.currentTarget.setPointerCapture(event.pointerId)
    sendStroke(stroke, [...point, ...point])
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = active.current
    if (!stroke || stroke.pointer !== event.pointerId) return
    stroke.points.push(...getPoint(event))
    if (stroke.points.length >= 100) {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      flush()
    } else if (frame.current === null) {
      frame.current = requestAnimationFrame(flush)
    }
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = active.current
    if (!stroke || stroke.pointer !== event.pointerId) return
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    stroke.points.push(...getPoint(event))
    flush()
    stop()
  }

  const title = playing ? (writable ? '你的词语是「' + view.word + '」' : drawer + ' 正在画图')
    : view.phase === 'reveal' ? '答案是「' + view.word + '」' : view.phase === 'finished' ? '游戏结果' : '画板'
  const info = playing ? (writable ? '用图画给朋友提示。' : '提示 · ' + view.clue + ' 个字')
    : view.phase === 'reveal' ? view.reason + ' 即将进入下一轮。' : ''

  return (
    <section className="board card" aria-labelledby="board-title">
      <div className="board-head">
        <div><h2 id="board-title">{title}</h2><p className="detail">{info}</p></div>
        {playing && <span className={'clock' + ((view.remaining ?? 0) <= 10 ? ' low' : '')}>{view.remaining} 秒</span>}
      </div>
      <div className="paper">
        <canvas ref={canvas} id="canvas" width={1080} height={720} aria-label="共享画板"
          className={writable ? 'writable' : ''} onPointerDown={start} onPointerMove={move} onPointerUp={end}
          onPointerCancel={(event) => { if (event.pointerId === active.current?.pointer) stop() }}
          onLostPointerCapture={(event) => { if (event.pointerId === active.current?.pointer) stop() }} />
        {view.phase === 'lobby' && (
          <div className="board-message">
            <h3>{view.players.length < 2 ? '等待好友加入' : '准备好就开画'}</h3>
            <p className="detail">每人轮流画一次，每轮限时 {ROUND_SECONDS} 秒。</p>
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
          <button className="btn quiet small" type="button" onClick={() => session.draw({ type: 'clear', gameId: view.gameId, turn: view.turn })}>
            清空画板
          </button>
        </div>
      )}
    </section>
  )
}
