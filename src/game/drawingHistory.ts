import type { DrawEvent, RoundIdentity } from './protocol'

export type Stroke = Omit<Extract<DrawEvent, { type: 'stroke' }>, keyof RoundIdentity>
type DrawingAction = Stroke | { type: 'clear' }

export class DrawingHistory {
  private actions: DrawingAction[] = []
  private cursor = 0

  get canUndo(): boolean {
    return this.cursor > 0
  }

  get canRedo(): boolean {
    return this.cursor < this.actions.length
  }

  get canClear(): boolean {
    return this.actions[this.cursor - 1]?.type === 'stroke'
  }

  reset(): void {
    this.actions = []
    this.cursor = 0
  }

  commit(action: DrawingAction): void {
    this.actions.splice(this.cursor, this.actions.length - this.cursor, action)
    this.cursor++
  }

  undo(): boolean {
    if (!this.canUndo) return false
    this.cursor--
    return true
  }

  redo(): boolean {
    if (!this.canRedo) return false
    this.cursor++
    return true
  }

  *replay(round: RoundIdentity): Iterable<DrawEvent> {
    // Existing clients understand clear and stroke packets, including a history replay.
    yield { ...round, type: 'clear' }
    let start = this.cursor
    while (start > 0 && this.actions[start - 1].type !== 'clear') start--

    for (let index = start; index < this.cursor; index++) {
      const action = this.actions[index]
      if (action.type !== 'stroke') continue
      const points = action.points
      if (points.length === 2) {
        yield { ...round, type: 'stroke', ink: action.ink, points: [...points, ...points] }
        continue
      }
      // Keep the last coordinate pair as the start of the next packet.
      for (let first = 0; first + 2 < points.length; first += 98) {
        yield { ...round, type: 'stroke', ink: action.ink, points: points.slice(first, first + 100) }
      }
    }
  }
}
