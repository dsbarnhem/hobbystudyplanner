import type { ScheduleSnapshot, StudyItem } from '#shared/types/planner'
import { resolveItemPatch, type ItemPatch } from '#shared/utils/changes'

/**
 * An exam topic ticked before its day moves to today (the rule is in `resolveItemPatch`).
 * This remembers the day it came from, until the page is reloaded, so unticking a wrong tap puts it back.
 */
export function useEarlyDone() {
  const plannedDays = useState<Record<number, string>>('planner.earlyDoneDays', () => ({}))

  /** Call after every tick or untick. True = the topic moved to today because it was done early. */
  function rememberTick(before: StudyItem, after: StudyItem): boolean {
    const early = after.status === 'done' && after.scheduledDate !== before.scheduledDate
    const { [before.id]: _old, ...rest } = plannedDays.value
    plannedDays.value = early ? { ...rest, [before.id]: before.scheduledDate } : rest
    return early
  }

  /** Back to its own day when that day still allows it, otherwise open again where it is now. */
  function untickPatch(item: StudyItem, snapshot: ScheduleSnapshot | null) {
    const day = plannedDays.value[item.id]
    const back = { status: 'pending', scheduledDate: day } satisfies ItemPatch
    return day && snapshot && resolveItemPatch(item, back, snapshot).ok ? back : { status: 'pending' as const }
  }

  return { rememberTick, untickPatch }
}
