import type { SubwayDeparture } from '@/types/api'

export function currentSeoulDeparture(now = new Date()): SubwayDeparture {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const weekday = parts.find(part => part.type === 'weekday')?.value
  const hour = parts.find(part => part.type === 'hour')?.value ?? '00'
  const minute = parts.find(part => part.type === 'minute')?.value ?? '00'
  return { day: weekday === 'Sat' ? 2 : weekday === 'Sun' ? 3 : 1, time: `${hour}${minute}` }
}

export function departureDayLabel(day: SubwayDeparture['day']): string {
  return day === 1 ? '평일' : day === 2 ? '토요일' : '일요일·공휴일'
}

export function departureClock(time: string): string {
  return `${time.slice(0, 2)}:${time.slice(2, 4)}`
}
