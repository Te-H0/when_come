import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Home from '@/features/home/pages/Home'
import Favorites from '@/features/favorites/pages/Favorites'
import { server } from '@/test/server'
import { usePageVisibility } from '@/lib/usePageVisibility'

vi.mock('@/lib/supabase', () => ({ getJwt: async () => 'test-token' }))
vi.mock('@/lib/errorToast', () => ({ showApiErrorToast: vi.fn() }))

let hidden = false
const clients: QueryClient[] = []

beforeEach(() => {
  hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55421')
  vi.stubEnv('VITE_LOCAL_DEMO', 'false')
  server.use(http.post('*/functions/v1/client-log', () => HttpResponse.json({ ok: true })))
})

afterEach(() => {
  vi.useRealTimers()
  clients.forEach(client => client.clear())
  clients.length = 0
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

function setHidden(value: boolean) {
  hidden = value
  act(() => document.dispatchEvent(new Event('visibilitychange')))
}

const stop = {
  id: 'test-stop', odsay_stop_id: 'test-station', stop_name: '테스트역', stop_type: 'subway',
  sequence: 1, stop_routes: [], favorite_stop_routes: [],
}

function mountPage(Page: typeof Home) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })
  clients.push(client)
  client.setQueryData(['routes'], [{
    id: 'test-route', name: '테스트 경로', origin_name: null, destination_name: null,
    is_active: true, route_stops: [stop],
  }])
  client.setQueryData(['favorite-stops'], [stop])
  server.use(
    http.get('*/functions/v1/routes', () => HttpResponse.json(client.getQueryData(['routes']))),
    http.get('*/functions/v1/favorite-stops', () => HttpResponse.json([stop])),
  )
  return render(<QueryClientProvider client={client}>
    <MemoryRouter><Page /></MemoryRouter>
  </QueryClientProvider>)
}

for (const [name, Page] of [['홈', Home], ['즐겨찾기', Favorites]] as const) {
  describe(`${name} 도착정보 호출 수명`, () => {
    it('화면을 30분 켜둬도 로컬 카운트다운은 추가 API를 호출하지 않는다', async () => {
      let calls = 0
      server.use(http.get('*/functions/v1/arrival-info', () => {
        calls += 1
        return HttpResponse.json([])
      }))
      const view = mountPage(Page)
      await waitFor(() => expect(calls).toBe(1))
      await waitFor(() => expect(clients[0].isFetching()).toBe(0))
      vi.useFakeTimers()
      await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60 * 1000) })
      expect(calls).toBe(1)
      view.unmount()
      await act(async () => { await vi.advanceTimersByTimeAsync(60 * 1000) })
      expect(calls).toBe(1)
    })

    it('숨겨진 탭에서 시작하면 조회하지 않고 실제로 보일 때 한 번 조회한다', async () => {
      hidden = true
      let calls = 0
      server.use(http.get('*/functions/v1/arrival-info', () => {
        calls += 1
        return HttpResponse.json([])
      }))
      mountPage(Page)
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
      expect(calls).toBe(0)
      setHidden(false)
      await waitFor(() => expect(calls).toBe(1))
      await waitFor(() => expect(clients[0].isFetching()).toBe(0))
      setHidden(true)
      setHidden(false)
      await waitFor(() => expect(calls).toBe(2))
      await waitFor(() => expect(clients[0].isFetching()).toBe(0))
    })

    it('공급자 오류를 자동 재시도해서 호출 횟수를 추가 소비하지 않는다', async () => {
      let calls = 0
      server.use(
        http.post('*/functions/v1/client-log', () => HttpResponse.json({ ok: true })),
        http.get('*/functions/v1/arrival-info', () => {
          calls += 1
          return HttpResponse.json({ error: { code: 'ARRIVAL_PROVIDER_ERROR', message: '공급자 오류' } }, { status: 502 })
        }),
      )
      mountPage(Page)
      await waitFor(() => expect(calls).toBe(1))
      await waitFor(() => expect(clients[0].isFetching()).toBe(0))
      vi.useFakeTimers()
      await act(async () => { await vi.advanceTimersByTimeAsync(30 * 1000) })
      expect(calls).toBe(1)
    })
  })
}

it('pagehide 시 숨김 처리하고 숨겨진 bfcache 복원은 표시 상태로 바꾸지 않는다', () => {
  const { result, unmount } = renderHook(() => usePageVisibility())
  expect(result.current).toBe(true)
  act(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
  expect(result.current).toBe(false)
  hidden = true
  act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  expect(result.current).toBe(false)
  hidden = false
  act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  expect(result.current).toBe(true)
  unmount()
})
