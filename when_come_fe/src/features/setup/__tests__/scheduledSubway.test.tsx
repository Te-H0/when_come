import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { server } from '@/test/server'
import { searchRoutes } from '@/lib/api'
import type { ApiPlace, ApiRouteOption } from '@/types/api'
import { currentSeoulDeparture } from '../services/subwayDeparture'
import { providerDirectionToUpdn } from '@/utils/transitDirection'
import { subwayApiCodeToLineName } from '@/utils/transitColors'
import { getMatchedSubwayItems } from '@/lib/arrival'
import SetupRoute from '../pages/SetupRoute'

vi.mock('@/lib/supabase', () => ({ getJwt: async () => 'test-token' }))
vi.mock('@/lib/errorToast', () => ({ showApiErrorToast: vi.fn() }))
vi.mock('../components/PlacePicker', () => ({
  default: ({ label, onChange }: { label: string; onChange: (value: ApiPlace) => void }) => (
    <button onClick={() => onChange({ name: label === '출발지' ? '개봉역 1호선' : '뚝섬역 2호선', address: '테스트', x: '126.8', y: '37.5' })}>{label} 테스트 선택</button>
  ),
}))

beforeEach(() => {
  vi.stubEnv('VITE_LOCAL_DEMO', 'false')
  vi.stubEnv('VITE_ENABLE_STOP_MAP', 'false')
})
afterEach(() => vi.unstubAllEnvs())

const scheduled: ApiRouteOption = {
  id: 'schedule-0', totalMinutes: 46, transferCount: 1, totalTransferCount: 1,
  searchContext: { day: 1, time: '0800', timetableStatus: 'used' },
  schedule: { departureTime: '08:02:00', arrivalTime: '08:48:30' },
  segments: [
    { type: 'subway', sectionMinutes: 8, startName: '개봉', endName: '신도림', startOdsayId: 101, endOdsayId: 102, wayCode: 1, way: '용산', isExpress: true,
      lines: [{ routeName: '1호선', subwayCode: '1001', busRouteId: null, busType: null }] },
    { type: 'subway', sectionMinutes: 33, startName: '신도림', endName: '뚝섬', startOdsayId: 202, endOdsayId: 203, wayCode: 2, way: '내선순환', isExpress: false,
      lines: [{ routeName: '2호선', subwayCode: '1002', busRouteId: null, busType: null }] },
  ],
}

async function setup() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SetupRoute /></MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: '출발지 테스트 선택' }))
  await user.click(screen.getByRole('button', { name: '도착지 테스트 선택' }))
  return user
}

it('시간표 조회 옵션은 선택 사항이며 기존 좌표 호출 형식을 유지한다', async () => {
  const bodies: unknown[] = []
  server.use(http.post('*/functions/v1/route-search', async ({ request }) => {
    bodies.push(await request.json())
    return HttpResponse.json([scheduled])
  }))
  await searchRoutes(126, 37, 127, 38)
  const routes = await searchRoutes(126, 37, 127, 38, { startName: '개봉역', endName: '뚝섬역', subwayDeparture: { day: 1, time: '0800' } })
  expect(bodies).toEqual([
    { startX: 126, startY: 37, endX: 127, endY: 38 },
    { startX: 126, startY: 37, endX: 127, endY: 38, startName: '개봉역', endName: '뚝섬역', subwayDeparture: { day: 1, time: '0800' } },
  ])
  expect(routes[0].segments[0].isExpress).toBe(true)
  expect(routes[0].schedule?.arrivalTime).toBe('08:48:30')
})

it('시간표·급행을 표시하고 전체 추가 후 실제 정류장 ID와 방향을 저장한다', async () => {
  const requestBodies: unknown[] = []
  const saved = vi.fn()
  let savedDirection: 'up' | 'down' | null = null
  server.use(
    http.post('*/functions/v1/route-search', async ({ request }) => {
      requestBodies.push(await request.json())
      return HttpResponse.json([scheduled, { ...scheduled, id: 'ordinary', schedule: undefined, segments: [] }])
    }),
    http.post('*/functions/v1/routes', async ({ request }) => {
      const body: unknown = await request.json()
      saved(body)
      if (body && typeof body === 'object' && 'stops' in body && Array.isArray(body.stops)) {
        const second: unknown = body.stops[1]
        if (second && typeof second === 'object' && 'directionUpdn' in second && (second.directionUpdn === 'up' || second.directionUpdn === 'down')) savedDirection = second.directionUpdn
      }
      return HttpResponse.json({ id: 'saved' })
    }),
  )
  const user = await setup()
  expect(screen.getByRole('combobox', { name: '지하철 출발 기준' })).toHaveValue('now')
  await user.selectOptions(screen.getByRole('combobox', { name: '지하철 출발 기준' }), 'custom')
  await user.selectOptions(screen.getByRole('combobox', { name: '시간표 요일' }), '1')
  fireEvent.change(screen.getByLabelText('출발 시각'), { target: { value: '08:00' } })
  expect(requestBodies).toHaveLength(0)
  await user.click(screen.getByRole('button', { name: '경로 검색' }))
  expect(await screen.findByText('08:02 탑승 · 08:48 도착')).toBeInTheDocument()
  expect(screen.getByText('탑승 후 약 46분')).toBeInTheDocument()
  expect(screen.getByText('급행')).toBeInTheDocument()
  expect(screen.getByText('일반 경로')).toBeInTheDocument()
  expect(requestBodies[0]).toMatchObject({ startName: '개봉역 1호선', endName: '뚝섬역 2호선', subwayDeparture: { day: 1, time: '0800' } })
  await user.click(screen.getAllByRole('button', { name: '전체 추가' })[0])
  await user.type(screen.getByRole('textbox', { name: '경로 이름' }), '출근')
  await user.click(screen.getByRole('button', { name: '경로 저장하기' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.objectContaining({ stops: [
    expect.objectContaining({ odsayStopId: '101', directionUpdn: 'up', directionNextStop: '신도림', stopRoutes: [expect.objectContaining({ subwayCode: '1001' })] }),
    expect.objectContaining({ odsayStopId: '202', directionUpdn: 'up', directionNextStop: '뚝섬', stopRoutes: [expect.objectContaining({ subwayCode: '1002' })] }),
  ] })))
  expect(JSON.stringify(saved.mock.calls[0][0])).not.toContain('departureTime')
  const matched = getMatchedSubwayItems({
    id: '202', name: '신도림', displayName: '신도림역', type: 'subway', lines: ['2호선'], arrivalTimes: [],
    directionUpdn: savedDirection, stopRoutes: [{ odsayRouteId: '202', routeName: '2호선', subwayCode: '1002' }],
  }, '2호선', { type: 'subway', items: [
    { lineName: '1002', direction: '성수', arrmsg1: '3분후', arrmsg2: '', updnLine: '내선' },
    { lineName: '1002', direction: '신도림', arrmsg1: '1분후', arrmsg2: '', updnLine: '외선' },
  ] })
  expect(matched).toHaveLength(1)
  expect(matched[0].updnLine).toBe('내선')
  expect(requestBodies).toHaveLength(1)
})

it('출발 기준 변경은 늦은 검색 결과를 무시하고 자동 재검색하지 않는다', async () => {
  let release: () => void = () => {}
  const pending = new Promise<void>(resolve => { release = resolve })
  const called = vi.fn()
  server.use(http.post('*/functions/v1/route-search', async ({ request }) => {
    called(await request.json())
    await pending
    return HttpResponse.json([scheduled])
  }))
  const user = await setup()
  await user.click(screen.getByRole('button', { name: '경로 검색' }))
  await waitFor(() => expect(called).toHaveBeenCalledOnce())
  expect(called.mock.calls[0][0]).not.toHaveProperty('subwayDeparture')
  await user.selectOptions(screen.getByRole('combobox', { name: '지하철 출발 기준' }), 'custom')
  const sent = new Promise<void>(resolve => {
    function onResponse() { server.events.removeListener('response:mocked', onResponse); resolve() }
    server.events.on('response:mocked', onResponse)
  })
  await act(async () => { release(); await sent })
  expect(screen.queryByText('시간표 경로')).not.toBeInTheDocument()
  expect(called).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: '경로 검색' })).toBeEnabled()
})

it('시간표 보완 실패는 일반 경로임을 알리고 사용자가 재검색할 수 있다', async () => {
  server.use(http.post('*/functions/v1/route-search', () => HttpResponse.json([{
    ...scheduled, schedule: undefined, segments: [], searchContext: { day: 1, time: '0800', timetableStatus: 'unavailable' },
  }])))
  const user = await setup()
  await user.click(screen.getByRole('button', { name: '경로 검색' }))
  expect(await screen.findByText('시간표 경로를 불러오지 못해 일반 경로를 표시해요.')).toBeInTheDocument()
  expect(screen.queryByText('시간표 경로')).not.toBeInTheDocument()
  expect(screen.getByText('일반 경로')).toBeInTheDocument()
})

it('출발 시각 초기값은 기기 시간대와 무관하게 서울 요일·시각을 쓴다', () => {
  expect(currentSeoulDeparture(new Date('2026-11-29T15:05:00Z'))).toEqual({ day: 1, time: '0005' })
  expect(currentSeoulDeparture(new Date('2026-11-28T01:05:00Z'))).toEqual({ day: 2, time: '1005' })
  expect(currentSeoulDeparture(new Date('2026-11-29T01:05:00Z'))).toEqual({ day: 3, time: '1005' })
})

it('시간표 미적용 일반 검색은 선택한 출발 시각을 반영했다고 표시하지 않는다', async () => {
  server.use(http.post('*/functions/v1/route-search', () => HttpResponse.json([{
    ...scheduled, schedule: undefined, segments: [], searchContext: { day: 1, time: '0800', timetableStatus: 'not_applicable' },
  }])))
  const user = await setup()
  await user.click(screen.getByRole('button', { name: '경로 검색' }))
  expect(await screen.findByText('일반 경로 · 시간표 미반영')).toBeInTheDocument()
  expect(screen.queryByText(/08:00 출발 기준/)).not.toBeInTheDocument()
})

it('시간표 호선명은 다른 코드체계의 기존 라벨로 덮어쓰지 않는다', async () => {
  server.use(http.post('*/functions/v1/route-search', () => HttpResponse.json([{
    ...scheduled, segments: [{ ...scheduled.segments[0], lines: [{ routeName: '신분당선', subwayCode: '1077', busRouteId: null, busType: null }] }],
  }])))
  const user = await setup()
  await user.click(screen.getByRole('button', { name: '경로 검색' }))
  expect(await screen.findByText('신분당선')).toBeInTheDocument()
  expect(screen.queryByText('신림선')).not.toBeInTheDocument()
})

it('명시된 내·외선은 공급자 숫자보다 우선하고 다른 방향은 기존 숫자로 변환한다', () => {
  expect(providerDirectionToUpdn(2, '내선순환')).toBe('up')
  expect(providerDirectionToUpdn(1, '외선순환')).toBe('down')
  expect(providerDirectionToUpdn(1, '용산')).toBe('up')
  expect(providerDirectionToUpdn(2, '성수')).toBe('down')
  expect(subwayApiCodeToLineName('1067')).toBe('경춘선')
  expect(subwayApiCodeToLineName('1077')).toBe('신분당선')
  expect(subwayApiCodeToLineName('1081')).toBe('경강선')
  expect(subwayApiCodeToLineName('1092')).toBe('우이신설선')
  expect(subwayApiCodeToLineName('1093')).toBe('서해선')
  expect(subwayApiCodeToLineName('1032')).toBe('GTX-A')
  expect(subwayApiCodeToLineName('1071')).toBe('1071')
})
