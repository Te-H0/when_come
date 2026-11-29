export function wayCodeToUpdn(wayCode: 1 | 2 | null | undefined): 'up' | 'down' | null {
  if (wayCode === 1) return 'up'
  if (wayCode === 2) return 'down'
  return null
}

/** 공급자별 순환선 코드 차이는 명시된 내·외선 안내를 우선해 정규화한다. */
export function providerDirectionToUpdn(wayCode: 1 | 2 | null | undefined, wayName?: string | null): 'up' | 'down' | null {
  if (wayName?.includes('내선')) return 'up'
  if (wayName?.includes('외선')) return 'down'
  return wayCodeToUpdn(wayCode)
}
