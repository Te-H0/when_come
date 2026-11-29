import type { RouteSegment } from '@/lib/mockData'

export type GroupCardOrders = Record<string, string[]>

export function getGroupKey(group: RouteSegment[]): string {
  return String(group[0]?.stepGroup ?? group[0]?.order)
}

export function orderGroup(group: RouteSegment[], orders: GroupCardOrders): RouteSegment[] {
  const ids = orders[getGroupKey(group)]
  if (!ids || ids.length !== group.length || new Set(ids).size !== group.length) return group
  const ordered = ids.map(id => group.find(segment => segment.id === id))
  return ordered.every((segment): segment is RouteSegment => segment !== undefined) ? ordered : group
}

/** Keep each boarding group's sequence slots while preserving every prior alternative reorder. */
export function getOrderedSequences(segments: RouteSegment[], orders: GroupCardOrders): Map<string, number> {
  const groups = new Map<string, RouteSegment[]>()
  for (const segment of segments) {
    const key = getGroupKey([segment])
    groups.set(key, [...(groups.get(key) ?? []), segment])
  }
  const sequences = new Map<string, number>()
  for (const group of groups.values()) {
    const slots = group.map(segment => segment.order).sort((a, b) => a - b)
    orderGroup(group, orders).forEach((segment, index) => sequences.set(segment.id, slots[index]))
  }
  return sequences
}
