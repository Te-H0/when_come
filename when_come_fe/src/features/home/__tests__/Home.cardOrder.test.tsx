import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DndContextProps, DragEndEvent } from '@dnd-kit/core'
import Home from '../pages/Home'
import type { SaveRouteStop } from '@/lib/api'
import type { ApiRoute, ApiRouteStop } from '@/types/api'
import { server } from '@/test/server'

const { dragHandlers } = vi.hoisted(() => ({ dragHandlers: [] as Array<NonNullable<DndContextProps['onDragEnd']>> }))
vi.mock('@dnd-kit/core', async importOriginal => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>()
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      if (props.onDragEnd) dragHandlers.push(props.onDragEnd)
      return createElement(actual.DndContext, props)
    },
  }
})
vi.mock('@/lib/supabase', () => ({ getJwt: async () => 'test-token' }))
vi.mock('@/lib/errorToast', () => ({ showApiErrorToast: vi.fn() }))

function stop(name: string, sequence: number, group: number): ApiRouteStop {
  return {
    id: name, odsay_stop_id: name, stop_name: name, stop_type: 'bus', sequence,
    step_group: group, stop_routes: [],
  }
}
function route(id: string, stops: ApiRouteStop[]): ApiRoute {
  return { id, name: id, origin_name: null, destination_name: null, origin_coords: null,
    destination_coords: null, is_active: true, created_at: '', route_stops: stops }
}
function dragEvent(activeId: string, overId: string): DragEndEvent {
  return {
    active: { id: activeId, data: { current: undefined }, rect: { current: { initial: null, translated: null } } },
    over: { id: overId, disabled: false, data: { current: undefined }, rect: new DOMRect(0, 0, 100, 100) },
    activatorEvent: new Event('pointerdown'), collisions: null, delta: { x: 100, y: 0 },
  }
}
let client: QueryClient
beforeEach(() => {
  dragHandlers.length = 0
  localStorage.clear()
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55421')
  vi.stubEnv('VITE_LOCAL_DEMO', 'false')
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})
afterEach(() => { client.clear(); vi.unstubAllEnvs() })

it('저장 후 재생성된 정류장을 다시 조회하고 경로를 왕복해도 앞서 바꾼 대안 순서를 보존한다', async () => {
  const user = userEvent.setup()
  const routeA = route('route-a', [stop('A', 1, 1), stop('B', 2, 1), stop('C', 3, 2), stop('D', 4, 2)])
  let routes = [routeA, route('route-b', [stop('E', 1, 1)])]
  const payloads: SaveRouteStop[][] = []
  let revision = 0
  client.setQueryData(['routes'], routes)
  server.use(
    http.get('*/functions/v1/routes', () => HttpResponse.json(routes)),
    http.get('*/functions/v1/arrival-info', () => HttpResponse.json({ provider: 'seoul', items: [] })),
    http.patch('*/functions/v1/routes/route-a', async ({ request }) => {
      const body = await request.json() as { stops: SaveRouteStop[] }
      payloads.push(body.stops)
      revision += 1
      routes = routes.map(item => item.id === 'route-a' ? {
        ...item, route_stops: body.stops.map(input => ({
          ...stop(input.stopName, input.sequence, input.stepGroup ?? input.sequence),
          id: `${input.stopName}-${revision}`,
        })),
      } : item)
      return HttpResponse.json({ ok: true })
    }),
  )
  render(<QueryClientProvider client={client}><MemoryRouter><Home /></MemoryRouter></QueryClientProvider>)

  // Invoke the real Home drop handler; geometry-based pointer targeting belongs to browser QA.
  await act(async () => { await dragHandlers.at(-2)?.(dragEvent('A', 'B')) })
  await waitFor(() => expect(client.getQueryData<ApiRoute[]>(['routes'])?.[0].route_stops[0].id).toBe('A-1'))
  await user.click(screen.getByRole('button', { name: 'route-b' }))
  await user.click(screen.getByRole('button', { name: 'route-a' }))
  const firstGroup = screen.getByRole('region', { name: '1번째 교통수단' })
  expect(within(firstGroup).getAllByRole('button').map(button => button.textContent)).toEqual(['B', 'A'])

  await act(async () => { await dragHandlers.at(-1)?.(dragEvent('C-1', 'D-1')) })
  await waitFor(() => expect(payloads).toHaveLength(2))
  expect(payloads[1].map(input => [input.stopName, input.sequence])).toEqual([
    ['B', 1], ['A', 2], ['C', 4], ['D', 3],
  ])
  await waitFor(() => expect(client.getQueryData<ApiRoute[]>(['routes'])?.[0].route_stops[0].id).toBe('B-2'))
})
