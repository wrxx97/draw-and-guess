import { describe, expect, it } from 'vitest'
import { HostGame } from './hostGame'
import { decodeClient, decodeHost, encodeRoomMessage } from './protocol'

describe('host game', () => {
  it('uses the selected word bank and reveals only the current answer at the correct time', () => {
    const game = new HostGame('小画家', () => 0, () => 0)
    expect(game.start()).toBe(false)
    expect(game.addPlayer('guest-1', '小画家')).toBeNull()
    expect(game.start(['冰糖葫芦', '爆米花'])).toBe(true)
    expect(game.snapshot('host').word).toBe('冰糖葫芦')
    expect(game.snapshot('guest-1').word).toBe('')
    expect(game.snapshot('guest-1').players[1].name).toBe('小画家 2')
    expect(game.addPlayer('late', '迟到')).toContain('正在对局')

    const guess = { type: 'guess' as const, gameId: 1, turn: 0, text: '冰糖葫芦！' }
    expect(game.guess('host', guess)).toBe(false)
    expect(game.guess('guest-1', guess)).toBe(true)
    const reveal = game.snapshot('guest-1')
    expect(reveal.phase).toBe('reveal')
    expect(reveal.word).toBe('冰糖葫芦')
    expect(game.snapshot('host').word).toBe('冰糖葫芦')
    expect(reveal.entries[0]).toMatchObject({ correct: true, text: '' })
    expect(reveal.players.map(({ score }) => score)).toEqual([5, 10])
    game.advance()
    expect(game.snapshot('guest-1').word).toBe('爆米花')
    expect(game.snapshot('host').word).toBe('')
    expect(game.guess('host', guess)).toBe(false)
  })

  it('uses a two-minute default and finishes when the remaining player cannot continue', () => {
    let time = 100
    const game = new HostGame('房主', () => time)
    game.addPlayer('guest-1', '朋友')
    expect(game.snapshot('guest-1').roundSeconds).toBe(120)
    game.start()
    expect(game.snapshot('guest-1').remaining).toBe(120)
    const answer = game.snapshot('host').word
    expect(game.snapshot('guest-1').word).toBe('')
    time += 119_999
    game.tick()
    expect(game.snapshot('host')).toMatchObject({ phase: 'play', remaining: 1 })
    time++
    game.tick()
    for (const id of ['host', 'guest-1']) {
      expect(game.snapshot(id)).toMatchObject({
        phase: 'reveal', reason: '时间到。', word: answer, entries: [],
      })
    }
    game.removePlayer('guest-1')
    game.advance()
    expect(game.snapshot('host')).toMatchObject({ phase: 'finished', drawer: null })
  })

  it('applies a room duration to each drawing round and locks it once play starts', () => {
    let time = 10
    const game = new HostGame('房主', () => time)
    game.addPlayer('guest-1', '朋友')
    expect(game.setRoundSeconds(500)).toBe(false)
    expect(game.setRoundSeconds(180)).toBe(true)
    expect(game.snapshot('guest-1')).toMatchObject({ phase: 'lobby', roundSeconds: 180 })
    expect(game.start()).toBe(true)
    expect(game.setRoundSeconds(30)).toBe(false)
    expect(game.snapshot('guest-1').remaining).toBe(180)

    time += 180_000
    game.tick()
    expect(game.snapshot('host').phase).toBe('reveal')
    game.advance()
    expect(game.snapshot('guest-1')).toMatchObject({ phase: 'play', roundSeconds: 180, remaining: 180 })
    time += 180_000
    game.tick()
    game.advance()
    expect(game.setRoundSeconds(30)).toBe(true)
    expect(game.start()).toBe(true)
    expect(game.snapshot('guest-1')).toMatchObject({ phase: 'play', roundSeconds: 30, remaining: 30 })
  })
})

describe('multiplayer protocol', () => {
  it('accepts valid legacy wire shapes and rejects malformed drawing commands', () => {
    const stroke = { type: 'stroke', gameId: 1, turn: 0, ink: 2, points: [0, 0.25, 0.5, 1] }
    expect(decodeClient(JSON.stringify(stroke))).toEqual(stroke)
    expect(decodeClient(JSON.stringify({ ...stroke, points: [0, 0, 1, 2] }))).toBeNull()
    expect(decodeClient(JSON.stringify({ ...stroke, points: [0, 0, 1, 1, 0] }))).toBeNull()
    const state = new HostGame('画手').snapshot('host')
    expect(decodeHost(JSON.stringify({ type: 'state', state }))).toEqual({ type: 'state', state })
    expect(decodeHost(JSON.stringify({ type: 'state', state: { ...state, phase: 'unknown' } }))).toBeNull()
    expect(decodeHost(' '.repeat(32_001))).toBeNull()
  })

  it('keeps legacy rooms readable and carries the full countdown for updated players', () => {
    const game = new HostGame('房主', () => 0)
    game.addPlayer('guest-1', '朋友')
    game.start()
    const state = game.snapshot('guest-1')
    const wire = encodeRoomMessage({ type: 'state', state })
    expect(JSON.parse(wire).state.remaining).toBe(60)
    expect(decodeHost(wire)).toEqual({ type: 'state', state })

    const { roundSeconds, ...legacy } = state
    expect(roundSeconds).toBe(120)
    const legacyState = { ...legacy, remaining: 45 }
    expect(decodeHost(JSON.stringify({ type: 'state', state: legacyState }))).toEqual({
      type: 'state', state: { ...legacyState, roundSeconds: 60 },
    })
  })
})
