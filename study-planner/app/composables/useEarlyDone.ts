import type { ScheduleSnapshot, StudyItem } from '#shared/types/planner'
import { resolveItemPatch, type ItemPatch } from '#shared/utils/changes'
import { fingerprint } from '#shared/utils/engine'
import type { HomeUndo } from '#shared/utils/engine-today'

interface EarlyDone {
  /** The day it came from. */
  day: string
  /** The rest was planned again: how to put it back, and the plan right after it. */
  replanned?: { undo: HomeUndo; after: string }
}

/**
 * An exam topic ticked before its day moves to today (the rule is in `resolveItemPatch`).
 * This remembers how the plan was, until the page is reloaded, so unticking a wrong tap puts it back.
 */
export function useEarlyDone() {
  const early = useState<Record<number, EarlyDone>>('planner.earlyDoneDays', () => ({}))

  /** Call after every tick or untick. True = the topic moved to today because it was done early. */
  function rememberTick(before: StudyItem, after: StudyItem): boolean {
    const isEarly = after.status === 'done' && after.scheduledDate !== before.scheduledDate
    const { [before.id]: _old, ...rest } = early.value
    early.value = isEarly ? { ...rest, [before.id]: { day: before.scheduledDate } } : rest
    return isEarly
  }

  /** Call with the new plan, when the rest was planned again after an early tick. */
  function rememberPlan(id: number, undo: HomeUndo, snapshot: ScheduleSnapshot) {
    const tick = early.value[id]
    if (tick) early.value = { ...early.value, [id]: { ...tick, replanned: { undo, after: fingerprint(snapshot) } } }
  }

  /** Back to its own day, with the old plan around it. When that day is not free any more it is open again where it is now. */
  function untick(item: StudyItem, snapshot: ScheduleSnapshot | null): { patch: ItemPatch; undo: HomeUndo | null } {
    const tick = early.value[item.id]
    const stay = { patch: { status: 'pending' as const }, undo: null }
    if (!tick || !snapshot || (tick.replanned && tick.replanned.after !== fingerprint(snapshot))) return stay
    const back = { status: 'pending', scheduledDate: tick.day } satisfies ItemPatch
    return resolveItemPatch(item, back, snapshot).ok ? { patch: back, undo: tick.replanned?.undo ?? null } : stay
  }

  return { rememberTick, rememberPlan, untick }
}
