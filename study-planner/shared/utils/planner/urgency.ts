import { pack } from './fit'
import { longestRoomPerDay, roomPerDay, slotsIn, type Calendar, type OpenTopic, type TopicResult } from './types'

// Calculation 6: how many days can this topic still lose before something doesn't fit?

export function urgency(cal: Calendar, t: OpenTopic): Pick<TopicResult, 'level' | 'lastSafeDay' | 'spareDays'> {
  const others = cal.topics.filter((x) => x !== t)
  const partOfProblem = (room: number[]) => {
    const missing = pack(cal.topics, room).missing
    return missing > 0 && pack(others, room).missing < missing
  }
  const normal = roomPerDay(cal.days)
  if (partOfProblem(normal)) {
    const longest = longestRoomPerDay(cal.days)
    return { level: partOfProblem(longest) ? 5 : 4, lastSafeDay: null, spareDays: 0 }
  }
  const room = [...normal]
  let spareDays = 0
  for (let d = 0; d < room.length; d++) {
    const had = slotsIn(room[d]!, cal.numbers) > 0
    room[d] = 0
    if (partOfProblem(room)) return { level: d === 0 ? 3 : spareDays <= 2 ? 2 : 1, lastSafeDay: cal.days[d]!.date, spareDays }
    if (had) spareDays++
  }
  return { level: 1, lastSafeDay: null, spareDays }
}
