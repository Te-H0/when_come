import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '@/test/server';

vi.mock('@/lib/supabase', () => ({ getJwt: async () => 'test-jwt' }));
afterEach(() => vi.unstubAllEnvs());

it('수동 역 등록은 방향을 고른 뒤 그 방향과 기존 호선 코드를 저장한다', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55421');
  vi.stubEnv('VITE_LOCAL_DEMO', 'false');
  vi.stubEnv('VITE_ENABLE_STOP_MAP', 'false');
  const saved = vi.fn();
  server.use(
    http.get('*/functions/v1/search-stops', () => HttpResponse.json([{ id: '101', name: '개봉', type: 'subway', lat: 37.49, lng: 126.85, laneName: '수도권 1호선', subwayCode: '1001' }])),
    http.get('*/functions/v1/subway-station-directions', () => HttpResponse.json({ stationName: '개봉', lineName: null, subwayCode: null, directions: [{ updn: 'up', nextStop: '구일' }, { updn: 'down', nextStop: '오류동' }] })),
    http.post('*/functions/v1/routes', async ({ request }) => { saved(await request.json()); return HttpResponse.json({ id: 'saved-subway-route' }); }),
  );
  const { default: SetupRoute } = await import('../pages/SetupRoute');
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SetupRoute /></MemoryRouter></QueryClientProvider>);
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: '수동 등록' }));
  await user.type(screen.getByRole('textbox', { name: '경로 이름' }), '수동 출근');
  await user.type(screen.getByRole('searchbox', { name: '정류장/역 검색' }), '개봉');
  await user.click(await screen.findByRole('button', { name: /개봉/ }));
  await user.click(screen.getByRole('button', { name: '이 정류장 선택' }));
  expect(screen.queryByRole('button', { name: '경로 저장하기' })).not.toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: '구일 방면' }));
  await user.click(screen.getByRole('button', { name: '경로 저장하기' }));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.objectContaining({
    originName: null, destinationName: null,
    stops: [expect.objectContaining({ directionUpdn: 'up', directionNextStop: '구일', stopRoutes: [expect.objectContaining({ subwayCode: '1001' })] })],
  })));
});
