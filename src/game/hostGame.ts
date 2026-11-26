import { BUILT_IN_WORDS, DEFAULT_ROUND_SECONDS, MAX_PLAYERS, ROUND_DURATIONS } from './constants'
import { sameRound } from './protocol'
import type { DrawEvent, GuessEntry, GuessMessage, Player, RoomSnapshot } from './protocol'

export function cleanName(name: string): string {
  return name.trim().slice(0, 18) || '玩家'
}

export function normalizeGuess(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')
}

export class HostGame {
  private readonly players = new Map<string, Player>()
  private gameId = 0
  private turn = 0
  private order: string[] = []
  private drawer: string | null = null
  private word = ''
  private deck: string[] = []
  private entries: GuessEntry[] = []
  private deadline = 0
  private roundSeconds = DEFAULT_ROUND_SECONDS
  private reason = ''
  phase: RoomSnapshot['phase'] = 'lobby'

  constructor(
    name: string,
    private readonly now = () => performance.now(),
    private readonly random = Math.random,
  ) {
    this.players.set('host', { id: 'host', name: cleanName(name), score: 0, guessed: false })
  }

  addPlayer(id: string, requestedName: string): string | null {
    if (this.players.size >= MAX_PLAYERS) return '房间已满，最多可容纳 8 位玩家。'
    if (this.phase !== 'lobby' && this.phase !== 'finished') return '房间正在对局，请等本局结束后再加入。'
    const base = cleanName(requestedName)
    const names = new Set([...this.players.values()].map(({ name }) => name))
    let name = base
    for (let suffix = 2; names.has(name); suffix++) name = base + ' ' + suffix
    this.players.set(id, { id, name, score: 0, guessed: false })
    return null
  }

  removePlayer(id: string): void {
    const player = this.players.get(id)
    if (!player) return
    this.players.delete(id)
    if (this.phase === 'play' && (id === this.drawer || this.everyoneGuessed())) {
      this.finish(player.name + ' 已离开。')
    }
  }

  setRoundSeconds(seconds: number): boolean {
    if ((this.phase !== 'lobby' && this.phase !== 'finished') || !ROUND_DURATIONS.includes(seconds)
      || seconds === this.roundSeconds) return false
    this.roundSeconds = seconds
    return true
  }

  start(words: readonly string[] = BUILT_IN_WORDS): boolean {
    if (this.players.size < 2 || (this.phase !== 'lobby' && this.phase !== 'finished')) return false
    this.gameId++
    this.order = [...this.players.keys()]
    this.turn = 0
    this.deck = [...(words.length >= this.players.size ? words : BUILT_IN_WORDS)]
    for (const player of this.players.values()) player.score = 0
    this.prepareRound()
    return true
  }

  advance(): void {
    if (this.phase !== 'reveal') return
    this.turn++
    this.prepareRound()
  }

  tick(): void {
    if (this.phase === 'play' && this.remainingTime() === 0) this.finish('时间到。')
  }

  guess(id: string, message: GuessMessage): boolean {
    const player = this.players.get(id)
    if (this.phase !== 'play' || id === this.drawer || !player || player.guessed
      || !sameRound(message, { gameId: this.gameId, turn: this.turn })) return false
    if (!this.remainingTime()) {
      this.finish('时间到。')
      return true
    }
    const text = message.text.trim().slice(0, 48)
    const guess = normalizeGuess(text)
    if (!guess) return false
    const correct = guess === normalizeGuess(this.word)
    if (correct) {
      player.guessed = true
      player.score += 10
      const drawer = this.drawer === null ? undefined : this.players.get(this.drawer)
      if (drawer) drawer.score += 5
    }
    this.entries = [...this.entries.slice(-39), { name: player.name, text: correct ? '' : text, correct }]
    if (this.everyoneGuessed()) this.finish('本轮所有猜词玩家都答对了。')
    return true
  }

  acceptsDrawing(id: string, event: DrawEvent): boolean {
    return this.phase === 'play' && this.drawer === id
      && sameRound(event, { gameId: this.gameId, turn: this.turn }) && this.remainingTime() > 0
  }

  snapshot(id: string): RoomSnapshot {
    return {
      you: id,
      phase: this.phase,
      gameId: this.gameId,
      turn: this.turn,
      total: this.order.length,
      drawer: this.drawer,
      players: [...this.players.values()].map((player) => ({ ...player })),
      entries: this.entries,
      reason: this.reason,
      roundSeconds: this.roundSeconds,
      remaining: this.phase === 'play' ? this.remainingTime() : null,
      clue: this.word.length,
      word: this.phase === 'reveal' || (this.phase === 'play' && this.drawer === id) ? this.word : '',
    }
  }

  private prepareRound(): void {
    while (this.turn < this.order.length && !this.players.has(this.order[this.turn])) this.turn++
    if (this.turn >= this.order.length || this.players.size < 2) {
      this.phase = 'finished'
      this.drawer = null
      this.reason = this.players.size < 2 ? '当前人数不足，可以邀请朋友再开一局。' : ''
      return
    }
    for (const player of this.players.values()) player.guessed = false
    this.word = this.deck.splice(Math.floor(this.random() * this.deck.length), 1)[0]
    this.drawer = this.order[this.turn]
    this.entries = []
    this.reason = ''
    this.phase = 'play'
    this.deadline = this.now() + this.roundSeconds * 1000
  }

  private everyoneGuessed(): boolean {
    return [...this.players.values()].every((player) => player.id === this.drawer || player.guessed)
  }

  private remainingTime(): number {
    return Math.max(0, Math.ceil((this.deadline - this.now()) / 1000))
  }

  private finish(reason: string): void {
    this.phase = 'reveal'
    this.reason = reason
  }
}
