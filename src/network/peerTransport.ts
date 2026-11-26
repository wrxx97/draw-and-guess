import { Peer } from 'peerjs'
import type { DataConnection } from 'peerjs'
import { encodeRoomMessage } from '../game/protocol'
import type { ClientMessage, HostMessage } from '../game/protocol'

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export const ROOM_PREFIX = 'draw-guess-room-v2-'
export const GUEST_PREFIX = 'draw-guess-guest-v2-'
export const CHANNEL_LABEL = 'draw-and-guess-v2'
export const DIRECT_FAILURE = '已找到房间，但直连未建立。当前网络可能需要 TURN 中转。'

export function makeRoomCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => alphabet[byte % alphabet.length]).join('')
}

export function normalizeRoomCode(value: string): string | null {
  const code = value.toUpperCase().replace(/[\s-]/g, '')
  return code.length === 8 && Array.from(code).every((char) => alphabet.includes(char)) ? code : null
}

export function displayRoomCode(code: string): string {
  return code.slice(0, 4) + '-' + code.slice(4)
}

export function roomPeerId(code: string): string {
  return ROOM_PREFIX + code.toLowerCase()
}

export function guestPeerId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return GUEST_PREFIX + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function createBroker(id: string): Peer {
  return new Peer(id, {
    secure: true,
    config: { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] },
  })
}

type Timer = ReturnType<typeof setTimeout>

interface LinkEvents {
  open?: () => void
  message: (data: unknown) => void
  failure: (reason: string) => void
}

export class PeerLink {
  private closed = false
  private timeout?: Timer
  private disconnect?: Timer

  constructor(
    private readonly channel: DataConnection,
    private readonly events: LinkEvents,
  ) {
    let opened = false
    const open = () => {
      if (opened || this.closed) return
      opened = true
      events.open?.()
    }
    channel.on('open', open)
    if (channel.open) queueMicrotask(open)
    channel.on('data', (data) => {
      if (!this.closed) events.message(data)
    })
    channel.on('close', () => this.fail('对方已离开，连接关闭。'))
    channel.on('error', () => this.fail(DIRECT_FAILURE))
    const rtc = channel.peerConnection
    rtc?.addEventListener('connectionstatechange', () => {
      if (this.closed) return
      clearTimeout(this.disconnect)
      if (rtc.connectionState === 'disconnected') {
        this.disconnect = setTimeout(() => this.fail('直连已断开，请重新加入房间。'), 8000)
      } else if (rtc.connectionState === 'failed' || rtc.connectionState === 'closed') {
        this.fail(DIRECT_FAILURE)
      }
    })
  }

  waitForHandshake(ms: number, reason: string): void {
    this.confirm()
    this.timeout = setTimeout(() => this.fail(reason), ms)
  }

  confirm(): void {
    clearTimeout(this.timeout)
  }

  send(message: ClientMessage | HostMessage): void {
    if (this.closed || !this.channel.open) return
    try {
      this.channel.send(encodeRoomMessage(message))
    } catch {
      queueMicrotask(() => this.fail('连接无法继续发送数据，请重新加入。'))
    }
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.confirm()
    clearTimeout(this.disconnect)
    this.channel.close()
  }

  private fail(reason: string): void {
    if (this.closed) return
    this.close()
    this.events.failure(reason)
  }
}
