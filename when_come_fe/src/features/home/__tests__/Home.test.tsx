import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Home from '../pages/Home'
import { getOrderedSequences } from '../lib/cardOrder'
import { mapApiRoute } from '@/lib/mappers'
import { server } from '@/test/server'
import type { ApiRoute, ApiRouteStop } from '@/types/api'

vi.mock('@/lib/supabase', () => ({ getJwt: async () => 'test-token' }))
vi.mock('@/lib/errorToast', () => ({ showApiErrorToast: vi.fn() }))

function stop(id: string, sequence: number, stepGroup: number): ApiRouteStop {
  return {
    id, odsay_stop_id: id, stop_name: `${id}역`, stop_type: 'subway', sequence, step_group: stepGroup,
    direction_updn: 'up', direction_headsign: '소요산',
    stop_routes: [{ id: `line-${id}`, odsay_route_id: '1', route_name: '1호선', subway_code: '1001', st_id: null, bus_route_id: null, station_ord: null, station_name: null, bus_type: null }],
  }
}
const route: ApiRoute = {
  id: 'commute', name: '출근', origin_name: null, destination_name: null,
  origin_coords: null, destination_coords: null, is_active: true, created_at: '',
  route_stops: [stop('개봉', 1, 1), stop('신도림', 2, 2), stop('뚝섬', 3, 3)],
}
let client: QueryClient
beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55421')
  vi.stubEnv('VITE_LOCAL_DEMO', 'false')
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['routes'], [route])
  server.use(
    http.get('*/functions/v1/routes', () => HttpResponse.json([route])),
    http.get('*/functions/v1/arrival-info', () => HttpResponse.json(
      [2, 5, 8, 12].map(minutes => ({
        lineName: '1001', direction: '소요산행', updnLine: '상행', headsign: '소요산',
        arrmsg1: `${minutes}분후`, arrmsg2: '', displayMsg: `${minutes}분 후`,
      })),
    )),
  )
})
afterEach(() => { client.clear(); vi.unstubAllEnvs() })

function mountHome() {
  render(<QueryClientProvider client={client}><MemoryRouter><Home /></MemoryRouter></QueryClientProvider>)
}

describe('홈 교통수단 카드', () => {
  it('모든 구간의 도착정보를 바로 표시하고 두 번째 구간에서도 후속 열차를 펼친다', async () => {
    const user = userEvent.setup()
    mountHome()
    for (const number of [1, 2, 3]) {
      const group = screen.getByRole('region', { name: `${number}번째 교통수단` })
      expect(await within(group).findByRole('button', { name: '더 보기' })).toBeVisible()
    }
    expect(screen.queryByText('탑승 완료')).not.toBeInTheDocument()
    expect(screen.queryByText('이전 스텝')).not.toBeInTheDocument()
    expect(screen.queryByText('마지막 구간입니다')).not.toBeInTheDocument()
    const secondGroup = screen.getByRole('region', { name: '2번째 교통수단' })
    await user.click(within(secondGroup).getByRole('button', { name: '더 보기' }))
    expect(within(secondGroup).getByText('3번째')).toBeVisible()
    expect(within(secondGroup).getByText('4번째')).toBeVisible()
    expect(within(screen.getByRole('region', { name: '1번째 교통수단' })).queryByText('3번째')).not.toBeInTheDocument()
  })

  it('대안 정류장은 각 카드 이름 옆에 같은 구간 번호를 표시한다', () => {
    client.setQueryData(['routes'], [{ ...route, route_stops: [stop('시장', 1, 1), stop('아파트', 2, 1), stop('신도림', 3, 2)] }])
    mountHome()
    const firstGroup = screen.getByRole('region', { name: '1번째 교통수단' })
    expect(within(firstGroup).getByText('시장역')).toBeVisible()
    expect(within(firstGroup).getByText('아파트역')).toBeVisible()
    expect(within(firstGroup).getAllByText('1')).toHaveLength(2)
    for (const name of ['시장역', '아파트역']) {
      const header = within(firstGroup).getByText(name).closest('[data-slot=card]')
      expect(header).not.toBeNull()
      expect(header?.textContent).toContain('1')
    }
    expect(screen.getAllByRole('region')).toHaveLength(2)
  })
})

describe('대안 정류장 순서 저장', () => {
  it('다른 그룹 변경과 반복 교환에서도 모든 그룹의 sequence 슬롯을 보존한다', () => {
    const segments = mapApiRoute({ ...route, route_stops: [
      stop('A', 1, 1), stop('B', 2, 1), stop('C', 3, 2), stop('D', 4, 2), stop('E', 5, 3),
    ] }).segments
    expect(Object.fromEntries(getOrderedSequences(segments, { '1': ['B', 'A'] })))
      .toEqual({ B: 1, A: 2, C: 3, D: 4, E: 5 })
    expect(Object.fromEntries(getOrderedSequences(segments, { '1': ['B', 'A'], '2': ['D', 'C'] })))
      .toEqual({ B: 1, A: 2, D: 3, C: 4, E: 5 })
    expect(Object.fromEntries(getOrderedSequences(segments, { '1': ['A', 'B'], '2': ['D', 'C'] })))
      .toEqual({ A: 1, B: 2, D: 3, C: 4, E: 5 })
  })
})
