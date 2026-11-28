import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '@/test/server';

vi.mock('@/lib/supabase', () => ({ getJwt: async () => null }));

afterEach(() => vi.unstubAllEnvs());

it('방향 조회 실패 후 자동으로 등록하지 않고 재시도한 방향을 직접 선택한다', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55421');
  vi.stubEnv('VITE_LOCAL_DEMO', 'false');
  const { SubwayDirectionPicker } = await import('./SubwayDirectionPicker');
  let attempts = 0;
  server.use(http.post('*/functions/v1/client-log', () => HttpResponse.json({ ok: true })), http.get('*/functions/v1/subway-station-directions', () => {
    attempts += 1;
    if (attempts === 1) return HttpResponse.json({ error: { code: 'COMMON_INTERNAL_ERROR', message: '조회 실패' } }, { status: 500 });
    return HttpResponse.json({ stationName: '시청', lineName: '2호선', subwayCode: '1002', directions: [{ updn: 'down', nextStop: '을지로입구' }] });
  }));
  const onComplete = vi.fn();
  render(<SubwayDirectionPicker stop={{ id: '201', name: '시청', type: 'subway', lat: null, lng: null }} onBack={vi.fn()} onComplete={onComplete} />);
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(onComplete).not.toHaveBeenCalled();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '방향 다시 조회' }));
  await user.click(await screen.findByRole('button', { name: '을지로입구 방면' }));
  expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ laneName: '2호선', subwayCode: '1002' }), { updn: 'down', nextStop: '을지로입구' });
});
