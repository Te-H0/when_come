import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { server } from '@/test/server'

vi.mock('@/lib/supabase', () => ({ getJwt: async () => 'test-token' }))
vi.mock('@/lib/errorToast', () => ({ showApiErrorToast: vi.fn() }))
afterEach(() => vi.unstubAllEnvs())

it('버스 즐겨찾기 수정은 기존 노선을 보존하고 실패한 선택을 유지하여 재저장한다', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55421')
  vi.stubEnv('VITE_LOCAL_DEMO', 'false')
  const requests: unknown[] = []
  let shouldFail = true
  const favorite = {
    id: 'saved-stop', odsay_stop_id: '7001', stop_name: '테스트 정류장', stop_type: 'bus',
    ars_id: '12345', lat: 37.5, lng: 127, alias: '회사', display_order: 4,
    favorite_stop_routes: [{
      id: 'saved-route', route_name: '101', odsay_route_id: 'saved-odsay-id', bus_type: 11,
      bus_route_id: 'saved-bus-id', st_id: 'saved-station', station_ord: 3,
      station_name: '테스트 정류장', gbis_route_id: 'gbis-route', gbis_sta_order: 9,
    }],
  }
  server.use(
    http.post('*/functions/v1/client-log', () => HttpResponse.json({ ok: true })),
    http.get('*/functions/v1/favorite-stops', () => HttpResponse.json([favorite])),
    // 현재 조회 목록에서 사라진 저장 노선도 편집 중 지워지지 않아야 한다.
    http.get('*/functions/v1/stop-buses', ({ request }) => {
      expect(new URL(request.url).searchParams.get('arsId')).toBe('12345')
      return HttpResponse.json([{ routeName: '102', busRouteId: 'new-bus-id', busRouteType: 4 }])
    }),
    http.patch('*/functions/v1/favorite-stops/saved-stop', async ({ request }) => {
      requests.push(await request.json())
      if (shouldFail) return HttpResponse.json({ error: { code: 'COMMON_INTERNAL_ERROR', message: '실패' } }, { status: 500 })
      return HttpResponse.json(favorite)
    }),
  )
  const { default: AddFavorite } = await import('../pages/AddFavorite')
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/favorites/add?edit=saved-stop']}><AddFavorite /></MemoryRouter>
  </QueryClientProvider>)
  const user = userEvent.setup()
  const storedRoute = await screen.findByRole('button', { name: /101번/ })
  const newRoute = screen.getByRole('button', { name: /102번/ })
  const save = screen.getByRole('button', { name: '변경사항 저장' })
  expect(storedRoute).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByDisplayValue('회사')).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  await user.click(storedRoute)
  expect(save).toBeDisabled()
  await user.click(storedRoute)
  await user.click(newRoute)
  await user.click(save)
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(storedRoute).toHaveAttribute('aria-pressed', 'true')
  expect(newRoute).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => expect(save).toBeEnabled())
  shouldFail = false
  await user.click(save)
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(requests[1]).toEqual({ alias: '회사', routes: [
    { odsayRouteId: 'saved-odsay-id', routeName: '101', busType: 11, stId: 'saved-station', busRouteId: 'saved-bus-id', stationOrd: 3, stationName: '테스트 정류장', gbisRouteId: 'gbis-route', gbisStaOrder: 9 },
    { odsayRouteId: 'new-bus-id', routeName: '102', busType: 12, stId: null, busRouteId: 'new-bus-id', stationName: '테스트 정류장' },
  ] })
})
