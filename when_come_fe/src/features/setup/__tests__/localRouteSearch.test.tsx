import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/server';
import type { ApiPlace } from '@/types/api';

const API = 'http://127.0.0.1:55421/functions/v1';
const MISSING_ID = 'NAVER_SEARCH_CLIENT_ID not configured';
const MISSING_SECRET = 'NAVER_SEARCH_CLIENT_SECRET not configured';
const ORIGIN = { name: '개봉', type: 'subway', lat: 37.4946, lng: 126.8587, id: '101', laneName: '수도권 1호선' };
const DESTINATION = { name: '뚝섬', type: 'subway', lat: 37.5472, lng: 127.0474, id: '201', laneName: '수도권 2호선' };

vi.mock('@/lib/supabase', () => ({ getJwt: async () => null }));

beforeEach(() => {
  vi.stubEnv('DEV', true);
  vi.stubEnv('MODE', 'localdev');
  vi.stubEnv('VITE_LOCAL_DEMO', 'false');
  vi.stubEnv('VITE_ENABLE_STOP_MAP', 'false');
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55421');
  server.use(http.post(`${API}/client-log`, () => new HttpResponse(null, { status: 204 })));
});

afterEach(() => vi.unstubAllEnvs());

describe('운영 장소 선택', () => {
  it.each(['false', 'true'])('지도 플래그가 %s이고 지도 ID가 없으면 목록에서 장소를 선택한다', async flag => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_ENABLE_STOP_MAP', flag);
    vi.stubEnv('VITE_NAVER_MAPS_CLIENT_ID', undefined);
    const place = { name: '테스트 장소', address: '테스트 주소', x: '126.8', y: '37.4' };
    server.use(http.get(`${API}/place-search`, () => HttpResponse.json([place])));
    const { default: PlacePicker } = await import('../components/PlacePicker');
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<PlacePicker label="출발지" placeholder="장소·주소 검색" value={null} onChange={onChange} />);

    await user.type(screen.getByRole('searchbox', { name: '출발지' }), '테스트');
    const option = await screen.findByRole('button', { name: /테스트 장소/ });
    if (flag === 'true') {
      const retry = await screen.findByRole('button', { name: '지도 다시 시도' });
      expect(retry.closest('[role="status"]')).not.toHaveAttribute('data-map-failure');
    } else {
      expect(screen.queryByRole('region', { name: '장소 위치 지도' })).toBeNull();
      expect(screen.queryByRole('button', { name: '지도 다시 시도' })).toBeNull();
    }
    expect(document.querySelector('script[data-when-come-maps]')).toBeNull();
    await user.click(option);
    await user.click(screen.getByRole('button', { name: '출발지로 선택' }));
    expect(onChange).toHaveBeenLastCalledWith(place);
  });

  it('장소 후보를 고르면 목록을 접고 재조회 없이 복원하며 확정한 장소를 변경할 수 있다', async () => {
    const placeSearch = vi.fn();
    const places = Array.from({ length: 8 }, (_, index) => ({ name: `테스트 장소 ${index + 1}`, address: '테스트 주소', x: '126.8', y: '37.4' }));
    server.use(http.get(`${API}/place-search`, () => {
      placeSearch();
      return HttpResponse.json(places);
    }));
    const { default: PlacePicker } = await import('../components/PlacePicker');
    function ControlledPlacePicker() {
      const [value, setValue] = useState<ApiPlace | null>(null);
      return <PlacePicker label="출발지" placeholder="장소·주소 검색" value={value} onChange={setValue} />;
    }
    const user = userEvent.setup();
    render(<ControlledPlacePicker />);
    const input = screen.getByRole('searchbox', { name: '출발지' });
    await user.type(input, '테스트');
    const lastCandidate = await screen.findByRole('button', { name: /테스트 장소 8/ });

    await user.click(lastCandidate);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: '출발지로 선택' });
    expect(confirm).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '검색 결과 다시 보기' }));
    await user.click(screen.getByRole('button', { name: /테스트 장소 8/ }));
    await user.click(screen.getByRole('button', { name: '출발지로 선택' }));
    expect(input).toHaveValue('테스트 장소 8');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(placeSearch).toHaveBeenCalledOnce();

    const change = screen.getByRole('button', { name: '출발지 변경' });
    expect(change).toHaveFocus();
    await user.click(change);
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(placeSearch).toHaveBeenCalledOnce();
  });
});

describe('수동 정류장 선택', () => {
  it('20개 이후 정류장도 재검색 없이 더 보고 선택하며 새 검색은 처음부터 표시한다', async () => {
    const stopSearch = vi.fn();
    const stops = Array.from({ length: 25 }, (_, index) => ({ ...DESTINATION, type: 'bus', id: String(index + 1), name: `정류장 ${index + 1}` }));
    server.use(http.get(`${API}/search-stops`, () => {
      stopSearch();
      return HttpResponse.json(stops);
    }));
    const { default: UnifiedStopPicker } = await import('@/features/stop-picker/UnifiedStopPicker');
    const onComplete = vi.fn();
    const user = userEvent.setup();
    render(<UnifiedStopPicker onComplete={onComplete} />);
    const input = screen.getByRole('searchbox', { name: '정류장/역 검색' });
    await user.type(input, '정류장');
    const list = await screen.findByRole('list', { name: '지도 정류장 목록' });
    expect(within(list).getAllByRole('button')).toHaveLength(20);
    expect(screen.queryByRole('button', { name: /정류장 25/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '더 보기 (남은 5개)' }));
    expect(within(list).getAllByRole('button')).toHaveLength(25);
    expect(stopSearch).toHaveBeenCalledOnce();
    await user.click(within(list).getByRole('button', { name: /정류장 25/ }));
    await user.click(screen.getByRole('button', { name: '이 정류장 선택' }));
    expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ stop: expect.objectContaining({ id: '25' }) }));
    await user.type(input, '정류장');
    const nextList = await screen.findByRole('list', { name: '지도 정류장 목록' });
    expect(within(nextList).getAllByRole('button')).toHaveLength(20);
    expect(stopSearch).toHaveBeenCalledTimes(2);
  });

  it('전철은 역 확정 뒤 양방향을 직접 골라 완료한다', async () => {
    const stopSearch = vi.fn();
    server.use(http.get(`${API}/search-stops`, () => {
      stopSearch();
      return HttpResponse.json([ORIGIN, DESTINATION]);
    }));
    const { default: UnifiedStopPicker } = await import('@/features/stop-picker/UnifiedStopPicker');
    server.use(http.get(`${API}/subway-station-directions`, () => HttpResponse.json({ stationName: '뚝섬', lineName: null, subwayCode: null, directions: [] })));
    const onComplete = vi.fn();
    const user = userEvent.setup();
    render(<UnifiedStopPicker onComplete={onComplete} />);
    const input = screen.getByRole('searchbox', { name: '정류장/역 검색' });
    await user.type(input, '역');
    const list = await screen.findByRole('list', { name: '지도 정류장 목록' });
    await user.click(within(list).getByRole('button', { name: /뚝섬/ }));
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: '이 정류장 선택' });
    expect(confirm).toHaveFocus();
    await user.click(confirm);

    expect(onComplete).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '다른 역 선택' }));
    const restoredList = screen.getByRole('list', { name: '지도 정류장 목록' });
    expect(within(restoredList).getAllByRole('button')).toHaveLength(2);
    expect(stopSearch).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.getByRole('searchbox', { name: '정류장/역 검색' })).toHaveFocus());
    await user.click(within(restoredList).getByRole('button', { name: /뚝섬/ }));
    await user.click(screen.getByRole('button', { name: '이 정류장 선택' }));
    await user.click(await screen.findByRole('button', { name: '양방향으로 보기' }));
    expect(onComplete).toHaveBeenCalledWith({ type: 'subway', stop: { ...DESTINATION, arsId: null, subwayCode: null }, direction: { updn: null, nextStop: null } });
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: '정류장/역 검색' })).toHaveValue('');
    expect(stopSearch).toHaveBeenCalledOnce();
  });
});

describe('로컬 자동 경로 등록', () => {
  it('검색 ID가 없으면 좌표가 있는 역을 선택하여 경로를 검색한다', async () => {
    const routeSearch = vi.fn();
    server.use(
      http.get(`${API}/place-search`, () => HttpResponse.json({ error: MISSING_ID }, { status: 500 })),
      http.get(`${API}/search-stops`, ({ request }) => {
        const query = new URL(request.url).searchParams.get('q');
        return HttpResponse.json(query === '개봉역' ? [
          ORIGIN,
          { ...ORIGIN, id: '102', laneName: '수도권 2호선' },
          { ...ORIGIN, id: '103', lat: 91 },
          { ...ORIGIN, id: '104', lng: null },
        ] : query === '뚝섬' ? [DESTINATION] : []);
      }),
      http.post(`${API}/route-search`, async ({ request }) => {
        routeSearch(await request.json());
        return HttpResponse.json([{ id: 'candidate', totalMinutes: 25, transferCount: 0, segments: [] }]);
      }),
    );

    const { default: SetupRoute } = await import('../pages/SetupRoute');
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/setup']}><SetupRoute /></MemoryRouter>
    </QueryClientProvider>);

    await user.type(screen.getByRole('searchbox', { name: '출발지' }), '개봉역');
    const origins = within(await screen.findByRole('list', { name: '출발지 검색 결과' }));
    const origin = await origins.findByRole('button', { name: /개봉.*지하철역.*수도권 1호선.*역 ID 101/ });
    expect(screen.getByText('장소·주소 검색을 사용할 수 없어 역·정류장 검색 결과를 표시해요.')).toBeInTheDocument();
    expect(origins.getByRole('button', { name: /개봉.*수도권 2호선.*역 ID 102/ })).toBeInTheDocument();
    expect(origins.getAllByRole('button')).toHaveLength(2);
    await user.click(origin);
    await user.click(screen.getByRole('button', { name: '출발지로 선택' }));

    await user.type(screen.getByRole('searchbox', { name: '도착지' }), '뚝섬');
    await user.click(await screen.findByRole('button', { name: /뚝섬.*수도권 2호선.*역 ID 201/ }));
    await user.click(screen.getByRole('button', { name: '도착지로 선택' }));
    await user.click(screen.getByRole('button', { name: '경로 검색' }));

    expect(await screen.findByText('25분')).toBeInTheDocument();
    expect(routeSearch).toHaveBeenCalledWith({
      startName: ORIGIN.name,
      endName: DESTINATION.name,
      startX: ORIGIN.lng,
      startY: ORIGIN.lat,
      endX: DESTINATION.lng,
      endY: DESTINATION.lat,
    });
  });

  it('장소 검색이 성공하면 실제 장소 응답을 그대로 사용한다', async () => {
    const place = { name: '테스트 장소', address: '테스트 주소', x: '126.8', y: '37.4' };
    server.use(http.get(`${API}/place-search`, () => HttpResponse.json([place])));

    const { searchRoutePlaces } = await import('../services/searchRoutePlaces');
    expect(await searchRoutePlaces('테스트')).toEqual([place]);
  });

  it.each([
    { dev: true, mode: 'development', status: 500, message: MISSING_ID },
    { dev: true, mode: 'demo', status: 500, message: MISSING_ID },
    { dev: false, mode: 'localdev', status: 500, message: MISSING_ID },
    { dev: true, mode: 'localdev', status: 502, message: MISSING_ID },
    { dev: true, mode: 'localdev', status: 500, message: `${MISSING_ID}!` },
  ])('DEV=$dev, MODE=$mode, $status $message 응답에서 기존 오류를 보존한다', async ({ dev, mode, status, message }) => {
    vi.stubEnv('DEV', dev);
    vi.stubEnv('MODE', mode);
    server.use(http.get(`${API}/place-search`, () => HttpResponse.json({ error: message }, { status })));

    const { searchRoutePlaces } = await import('../services/searchRoutePlaces');
    await expect(searchRoutePlaces('개봉역')).rejects.toMatchObject({ status, message });
  });

  it('검색 secret 누락으로 시작한 정류장 검색도 취소할 수 있다', async () => {
    const stopSearch = vi.fn();
    server.use(
      http.get(`${API}/place-search`, () => HttpResponse.json({ error: MISSING_SECRET }, { status: 500 })),
      http.get(`${API}/search-stops`, async () => {
        stopSearch();
        await delay(300);
        return HttpResponse.json([ORIGIN]);
      }),
    );

    const { searchRoutePlaces } = await import('../services/searchRoutePlaces');
    const controller = new AbortController();
    const result = expect(searchRoutePlaces('개봉역', controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await waitFor(() => expect(stopSearch).toHaveBeenCalledOnce());
    controller.abort();
    await result;
  });
});
