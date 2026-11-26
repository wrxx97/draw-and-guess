import * as z from 'zod'
import { INKS, MAX_PLAYERS, ROUND_DURATIONS } from './constants'

const LEGACY_ROUND_SECONDS = 60
const maxRoundSeconds = ROUND_DURATIONS[ROUND_DURATIONS.length - 1]
const playerId = z.string().min(1).max(64)
const round = { gameId: z.int().nonnegative(), turn: z.int().min(0).max(MAX_PLAYERS) }

const stroke = z.object({
  ...round,
  type: z.literal('stroke'),
  ink: z.int().min(0).max(INKS.length),
  points: z.array(z.number().min(0).max(1)).min(4).max(100).refine((points) => points.length % 2 === 0),
})
const clear = z.object({ ...round, type: z.literal('clear') })
const drawing = z.discriminatedUnion('type', [stroke, clear])

const player = z.object({
  id: playerId,
  name: z.string().min(1).max(24),
  score: z.int().nonnegative(),
  guessed: z.boolean(),
})
const entry = z.object({
  name: z.string().max(24),
  text: z.string().max(48),
  correct: z.boolean(),
})
const snapshot = z.object({
  ...round,
  you: playerId,
  phase: z.enum(['lobby', 'play', 'reveal', 'finished']),
  total: z.int().min(0).max(MAX_PLAYERS),
  drawer: playerId.nullable(),
  players: z.array(player).min(1).max(MAX_PLAYERS),
  entries: z.array(entry).max(40),
  reason: z.string().max(120),
  roundSeconds: z.int().min(ROUND_DURATIONS[0]).max(maxRoundSeconds).default(LEGACY_ROUND_SECONDS),
  remaining: z.int().min(0).max(maxRoundSeconds).nullable(),
  roundRemaining: z.int().min(0).max(maxRoundSeconds).optional(),
  clue: z.int().min(0).max(24),
  word: z.string().max(24),
}).transform(({ roundRemaining, ...state }) => ({ ...state, remaining: roundRemaining ?? state.remaining }))

const clientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), name: z.string().max(128) }),
  z.object({ type: z.literal('leave') }),
  z.object({ ...round, type: z.literal('guess'), text: z.string().max(48) }),
  stroke,
  clear,
])

const hostMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('state'), state: snapshot }),
  z.object({ type: z.literal('drawing'), event: drawing }),
  z.object({ type: z.literal('rejected'), message: z.string().max(100) }),
  z.object({ type: z.literal('closed') }),
])

export type DrawEvent = z.infer<typeof drawing>
export type RoomSnapshot = z.infer<typeof snapshot>
export type Player = z.infer<typeof player>
export type GuessEntry = z.infer<typeof entry>
export type ClientMessage = z.infer<typeof clientMessage>
export type HostMessage = z.infer<typeof hostMessage>
export type GuessMessage = Extract<ClientMessage, { type: 'guess' }>
export type RoundIdentity = Pick<RoomSnapshot, 'gameId' | 'turn'>

function parseWire<S extends z.ZodType>(schema: S, data: unknown): z.output<S> | null {
  if (typeof data !== 'string' || data.length > 32_000) return null
  try {
    const parsed = schema.safeParse(JSON.parse(data))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export const decodeClient = (data: unknown) => parseWire(clientMessage, data)
export const decodeHost = (data: unknown) => parseWire(hostMessage, data)

export function encodeRoomMessage(message: ClientMessage | HostMessage): string {
  if (message.type !== 'state' || message.state.remaining === null || message.state.remaining <= LEGACY_ROUND_SECONDS) {
    return JSON.stringify(message)
  }
  // Older clients reject countdown values above 60. New clients read the full countdown.
  const state = { ...message.state, remaining: LEGACY_ROUND_SECONDS, roundRemaining: message.state.remaining }
  return JSON.stringify({ ...message, state })
}

export function sameRound(event: RoundIdentity, state: RoundIdentity | null): boolean {
  return state !== null && event.gameId === state.gameId && event.turn === state.turn
}
