import { createStore } from 'zustand/vanilla'
import type { DataConnection, Peer } from 'peerjs'
import { MAX_PLAYERS, REVEAL_MS } from './constants'
import { cleanName, HostGame, normalizeGuess } from './hostGame'
import { decodeClient, decodeHost, sameRound } from './protocol'
import type { ClientMessage, DrawEvent, RoomSnapshot } from './protocol'
import {
  CHANNEL_LABEL, createBroker, DIRECT_FAILURE, displayRoomCode, GUEST_PREFIX, guestPeerId,
  makeRoomCode, normalizeRoomCode, PeerLink, roomPeerId,
} from '../network/peerTransport'

type Role = 'host' | 'guest'
type Timer = ReturnType<typeof setTimeout>

interface RoomState {
  role: Role | null
  pending: Role | null
  view: RoomSnapshot | null
  roomCode: string
  notice: string
  joinStatus: string
  joinError: boolean
  signalStatus: string
}

const initialState: RoomState = {
  role: null, pending: null, view: null, roomCode: '', notice: '', joinStatus: '', joinError: false, signalStatus: '',
}

interface BrokerAttempt {
  peer: Peer
  timeout?: Timer
  reconnectTimer?: Timer
  retried: boolean
}

interface IncomingPlayer {
  link: PeerLink
  accepted: boolean
  lastGuess: number
}

export class RoomSession {
  readonly store = createStore<RoomState>(() => initialState)
  private broker?: BrokerAttempt
  private game?: HostGame
  private host?: PeerLink
  private readonly connections = new Map<string, IncomingPlayer>()
  private readonly drawingListeners = new Set<(event: DrawEvent) => void>()
  private clock?: ReturnType<typeof setInterval>
  private revealTimer?: Timer
  private lastGuess = -Infinity

  create(name: string): void {
    if (this.broker) return
    this.store.setState({ notice: '' })
    this.openBroker('host', makeRoomCode(), cleanName(name), 2)
  }

  clearJoin(): void {
    this.store.setState({ notice: '', joinStatus: '', joinError: false })
  }

  join(name: string, input: string): void {
    if (this.broker) return
    const code = normalizeRoomCode(input)
    if (!code) {
      this.store.setState({ joinStatus: '请输入房主发来的 8 位房间码。', joinError: true })
      return
    }
    this.openBroker('guest', code, cleanName(name))
  }

  cancelJoin(): void {
    if (this.store.getState().pending === 'guest') this.closeNetwork()
  }

  leave(notify = true, notice = ''): void {
    if (notify) {
      this.host?.send({ type: 'leave' })
      for (const player of this.connections.values()) {
        if (player.accepted) player.link.send({ type: 'closed' })
      }
    }
    this.game = undefined
    this.lastGuess = -Infinity
    this.closeNetwork()
    this.store.setState({ ...initialState, notice })
  }

  start(words?: readonly string[]): void {
    if (this.game?.start(words)) this.publish()
  }

  setRoundSeconds(seconds: number): void {
    if (this.game?.setRoundSeconds(seconds)) this.publish()
  }

  guess(input: string): boolean {
    const { view } = this.store.getState()
    const text = input.trim().slice(0, 48)
    const now = performance.now()
    const guessing = view?.phase === 'play' && view.drawer !== view.you
      && !view.players.find((player) => player.id === view.you)?.guessed && (view.remaining ?? 0) > 0
    if (!view || !guessing || !normalizeGuess(text) || now - this.lastGuess < 350) return false
    this.lastGuess = now
    const message = { type: 'guess' as const, text, gameId: view.gameId, turn: view.turn }
    if (this.game) {
      if (this.game.guess('host', message)) this.publish()
    } else {
      this.host?.send(message)
    }
    return true
  }

  draw(event: DrawEvent): void {
    const { view } = this.store.getState()
    if (!view || view.phase !== 'play' || view.drawer !== view.you || (view.remaining ?? 0) <= 0
      || !sameRound(event, view)) return
    if (this.game && !this.game.acceptsDrawing('host', event)) return
    this.paint(event)
    if (this.game) this.relayDrawing('host', event)
    else this.host?.send(event)
  }

  subscribeDrawing(listener: (event: DrawEvent) => void): () => void {
    this.drawingListeners.add(listener)
    return () => { this.drawingListeners.delete(listener) }
  }

  private openBroker(mode: Role, code: string, name: string, retries = 0): void {
    if (typeof RTCPeerConnection !== 'function') {
      this.failEntry(mode, '此浏览器无法使用 WebRTC，请用最新版 Chrome、Edge 或 Firefox 打开。')
      return
    }
    this.store.setState({
      pending: mode,
      joinError: false,
      joinStatus: mode === 'guest' ? '正在连接信令服务…' : '',
    })
    const id = mode === 'host' ? roomPeerId(code) : guestPeerId()
    try {
      const peer = createBroker(id)
      const attempt: BrokerAttempt = { peer, retried: false }
      this.broker = attempt
      attempt.timeout = setTimeout(() => {
        if (this.broker === attempt) this.failEntry(mode, '连接信令服务超时，请检查网络后重试。')
      }, 12000)

      peer.on('open', () => {
        if (this.broker !== attempt) return
        attempt.retried = false
        clearTimeout(attempt.timeout)
        if (this.game) {
          this.store.setState({ signalStatus: '' })
        } else if (mode === 'host') {
          this.game = new HostGame(name)
          this.store.setState({ role: 'host', pending: null, roomCode: displayRoomCode(code) })
          this.publish()
        } else if (!this.host) {
          this.connectHost(peer, id, code, name)
        }
      })
      peer.on('connection', (connection) => this.acceptConnection(attempt, connection))
      peer.on('error', (error) => {
        if (this.broker !== attempt) return
        if (this.store.getState().role) {
          if (this.game && (peer.destroyed || peer.disconnected)) this.showSignalLoss()
          return
        }
        if (error.type === 'unavailable-id' && mode === 'host' && retries > 0) {
          this.closeNetwork()
          this.openBroker(mode, makeRoomCode(), name, retries - 1)
        } else if (error.type === 'peer-unavailable' && mode === 'guest') {
          this.failEntry(mode, '找不到这个房间。请核对房间码，并确认房主页面还开着。')
        } else if (error.type === 'webrtc' && this.host) {
          this.failEntry(mode, DIRECT_FAILURE)
        } else {
          this.failEntry(mode, '无法连接免费信令服务，请检查网络后重试。')
        }
      })
      peer.on('disconnected', () => {
        if (this.broker !== attempt) return
        if (!this.store.getState().role) {
          this.failEntry(mode, '信令服务连接断开，请重试。')
          return
        }
        if (!this.game) return
        this.showSignalLoss()
        if (attempt.retried) return
        attempt.retried = true
        attempt.reconnectTimer = setTimeout(() => {
          if (this.broker === attempt && peer.disconnected && !peer.destroyed) peer.reconnect()
        }, 2000)
      })
    } catch {
      this.failEntry(mode, '无法启动联网连接，请刷新页面后重试。')
    }
  }

  private connectHost(peer: Peer, id: string, code: string, name: string): void {
    this.store.setState({ joinStatus: '正在与房主建立直连…' })
    let connection: DataConnection | undefined
    try {
      connection = peer.connect(roomPeerId(code), { label: CHANNEL_LABEL, serialization: 'json', reliable: true })
    } catch {
      this.failEntry('guest', '无法发起连接，请再试一次。')
      return
    }
    if (!connection) {
      this.failEntry('guest', '无法发起连接，请再试一次。')
      return
    }
    const link = new PeerLink(connection, {
      open: () => {
        this.store.setState({ joinStatus: '已直连房主，正在进入房间…' })
        link.send({ type: 'hello', name })
      },
      message: (data) => {
        if (this.host === link) this.receiveHost(id, link, data)
      },
      failure: (reason) => {
        if (this.host !== link) return
        if (this.store.getState().role === 'guest') this.leave(false, reason)
        else this.failEntry('guest', reason)
      },
    })
    this.host = link
    link.waitForHandshake(26000, DIRECT_FAILURE)
  }

  private acceptConnection(attempt: BrokerAttempt, connection: DataConnection): void {
    const id = connection.peer
    if (this.broker !== attempt || !this.game || connection.label !== CHANNEL_LABEL || !id.startsWith(GUEST_PREFIX)
      || this.connections.has(id) || this.connections.size >= MAX_PLAYERS * 2) {
      connection.close()
      return
    }
    const link = new PeerLink(connection, {
      message: (data) => {
        const message = decodeClient(data)
        if (message) this.receiveGuest(id, message)
      },
      failure: () => this.removeGuest(id),
    })
    this.connections.set(id, { link, accepted: false, lastGuess: -Infinity })
    link.waitForHandshake(30000, '加入房间超时。')
  }

  private receiveHost(id: string, link: PeerLink, data: unknown): void {
    const message = decodeHost(data)
    if (!message) return
    const { role, view } = this.store.getState()
    if (message.type === 'state' && message.state.you === id) {
      link.confirm()
      this.store.setState({ role: 'guest', pending: null, notice: '', view: message.state })
    } else if (message.type === 'drawing' && view?.phase === 'play' && sameRound(message.event, view)) {
      this.paint(message.event)
    } else if (message.type === 'rejected' && !role) {
      this.failEntry('guest', message.message)
    } else if (message.type === 'closed') {
      this.leave(false, '房主已结束房间。')
    }
  }

  private receiveGuest(id: string, message: ClientMessage): void {
    const game = this.game
    const player = this.connections.get(id)
    if (!game || !player) return
    if (!player.accepted) {
      if (message.type !== 'hello') return
      const rejection = game.addPlayer(id, message.name)
      if (rejection) {
        player.link.send({ type: 'rejected', message: rejection })
        player.link.waitForHandshake(700, rejection)
        return
      }
      player.accepted = true
      player.link.confirm()
      this.publish()
    } else if (message.type === 'leave') {
      this.removeGuest(id)
    } else if (message.type === 'guess') {
      const now = performance.now()
      if (now - player.lastGuess < 280) return
      player.lastGuess = now
      if (game.guess(id, message)) this.publish()
    } else if ((message.type === 'stroke' || message.type === 'clear') && game.acceptsDrawing(id, message)) {
      this.paint(message)
      this.relayDrawing(id, message)
    }
  }

  private removeGuest(id: string): void {
    const player = this.connections.get(id)
    if (!player) return
    this.connections.delete(id)
    player.link.close()
    if (player.accepted && this.game) {
      this.game.removePlayer(id)
      this.publish()
    }
  }

  private publish(): void {
    const game = this.game
    if (!game) return
    this.store.setState({ view: game.snapshot('host') })
    this.scheduleRounds(game)
    for (const [id, player] of this.connections) {
      if (player.accepted) player.link.send({ type: 'state', state: game.snapshot(id) })
    }
  }

  private scheduleRounds(game: HostGame): void {
    if (game.phase === 'play') {
      this.clock ??= setInterval(() => { game.tick(); this.publish() }, 650)
    } else {
      clearInterval(this.clock)
      this.clock = undefined
    }
    if (game.phase === 'reveal') {
      this.revealTimer ??= setTimeout(() => {
        this.revealTimer = undefined
        game.advance()
        this.publish()
      }, REVEAL_MS)
    } else {
      clearTimeout(this.revealTimer)
      this.revealTimer = undefined
    }
  }

  private paint(event: DrawEvent): void {
    for (const listener of this.drawingListeners) listener(event)
  }

  private relayDrawing(id: string, event: DrawEvent): void {
    for (const [peerId, player] of this.connections) {
      if (player.accepted && peerId !== id) player.link.send({ type: 'drawing', event })
    }
  }

  private showSignalLoss(): void {
    this.store.setState({ signalStatus: '信令服务暂时断开，已加入的玩家可以继续游戏。' })
  }

  private failEntry(mode: Role, message: string): void {
    this.closeNetwork()
    this.store.setState(mode === 'guest' ? { joinStatus: message, joinError: true } : { notice: message })
  }

  private closeNetwork(): void {
    const attempt = this.broker
    this.broker = undefined
    const link = this.host
    this.host = undefined
    const peers = [...this.connections.values()]
    this.connections.clear()
    link?.close()
    peers.forEach((player) => player.link.close())
    if (attempt) {
      clearTimeout(attempt.timeout)
      clearTimeout(attempt.reconnectTimer)
      attempt.peer.destroy()
    }
    clearInterval(this.clock)
    clearTimeout(this.revealTimer)
    this.clock = this.revealTimer = undefined
    this.store.setState({ pending: null })
  }
}
