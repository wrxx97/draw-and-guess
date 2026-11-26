import { describe, expect, it } from 'vitest'
import { INKS } from './constants'
import { DrawingHistory } from './drawingHistory'
import type { Stroke } from './drawingHistory'
import { decodeClient } from './protocol'

const round = { gameId: 1, turn: 0 }
const clear = { ...round, type: 'clear' }
const line: Stroke = { type: 'stroke', ink: 0, points: [0.2, 0.2, 0.3, 0.4] }
const eraser: Stroke = { type: 'stroke', ink: INKS.length, points: [0.2, 0.2] }

describe('drawing history', () => {
  it('replays a complete stroke and restores the drawing before an erase or clear', () => {
    const history = new DrawingHistory()
    history.commit(line)
    history.commit(eraser)
    history.commit({ type: 'clear' })
    expect([...history.replay(round)]).toEqual([clear])
    expect(history.undo()).toBe(true)
    expect([...history.replay(round)]).toEqual([
      clear, { ...round, ...line }, { ...round, ...eraser, points: [0.2, 0.2, 0.2, 0.2] },
    ])
    expect(history.undo()).toBe(true)
    expect([...history.replay(round)]).toEqual([clear, { ...round, ...line }])
    expect(history.redo()).toBe(true)
    expect(history.redo()).toBe(true)
    expect([...history.replay(round)]).toEqual([clear])
  })

  it('keeps contiguous points across bounded packets that existing clients can decode', () => {
    const history = new DrawingHistory()
    const points = Array.from({ length: 220 }, (_, index) => index / 220)
    history.commit({ type: 'stroke', ink: 1, points })
    const events = [...history.replay(round)]
    expect(events).toEqual([
      clear,
      { ...round, type: 'stroke', ink: 1, points: points.slice(0, 100) },
      { ...round, type: 'stroke', ink: 1, points: points.slice(98, 198) },
      { ...round, type: 'stroke', ink: 1, points: points.slice(196) },
    ])
    expect(events.map((event) => decodeClient(JSON.stringify(event)))).toEqual(events)
  })

  it('drops redo after a new mark and resets when the round changes', () => {
    const history = new DrawingHistory()
    history.commit(line)
    history.commit(eraser)
    history.undo()
    expect(history.canRedo).toBe(true)
    history.commit({ type: 'clear' })
    expect(history.canRedo).toBe(false)
    expect(history.canClear).toBe(false)
    history.reset()
    expect(history.canUndo).toBe(false)
    expect(history.redo()).toBe(false)
  })
})
