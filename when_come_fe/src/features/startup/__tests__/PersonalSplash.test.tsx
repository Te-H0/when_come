import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PersonalSplash } from '../components/PersonalSplash';
import type { PersonalSplashRole } from '../services/personalSplashTarget';

const auth = vi.hoisted(() => {
  const listeners: Array<(userId: string | null) => void> = [];
  return { listeners, getCurrentUserId: vi.fn(), unsubscribe: vi.fn() };
});
vi.mock('@/lib/supabase', () => ({
  getCurrentUserId: auth.getCurrentUserId,
  subscribeCurrentUserId: (listener: (userId: string | null) => void) => { auth.listeners.push(listener); return auth.unsubscribe; },
}));
vi.mock('../services/iosStartupImages', () => ({ watchPersonalStartupImages: () => () => {} }));
beforeEach(() => {
  vi.useFakeTimers(); auth.listeners.length = 0; vi.clearAllMocks();
  auth.getCurrentUserId.mockResolvedValue('target-user');
});
afterEach(() => vi.useRealTimers());
function renderSplash(role: PersonalSplashRole | null, options?: {
  pending?: Promise<string>; photo?: () => Promise<string | null>; resolveRole?: () => Promise<PersonalSplashRole | null>;
}) {
  function Application() {
    useQuery({ queryKey: ['initial'], queryFn: () => options?.pending ?? Promise.resolve('ready'), retry: false });
    return <p>앱 화면</p>;
  }
  const loadPhoto = options?.photo ?? vi.fn(async () => '/photo.jpg');
  const loadLogo = vi.fn(async () => '/logo.png');
  render(<QueryClientProvider client={new QueryClient()}>
    <PersonalSplash resolveRole={options?.resolveRole ?? (async () => role)} loadLogo={loadLogo} loadPhoto={loadPhoto}><Application /></PersonalSplash>
  </QueryClientProvider>);
  return { loadPhoto, loadLogo };
}
async function tick(ms = 0) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
function pendingQuery() {
  let resolve: ((value: string) => void) | undefined;
  const pending = new Promise<string>(finish => { resolve = finish; });
  return { pending, finish: () => resolve?.('ready') };
}
async function finishLoading(finish: () => void) {
  await act(async () => { finish(); });
  await tick(1); await tick(120);
}

it('기본 계정은 로딩 중 로고만 표시하고 준비되면 1초를 강제로 기다리지 않는다', async () => {
  const query = pendingQuery(); const { loadPhoto } = renderSplash(null, query); await tick();
  const logo = screen.getByRole('img', { name: '언제와 로고' });
  expect(logo).toHaveAttribute('viewBox', '285 171 1205 595');
  expect(logo.querySelector('image')).toHaveAttribute('href', '/logo.png');
  expect(loadPhoto).not.toHaveBeenCalled();
  await finishLoading(query.finish);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText('앱 화면')).toBeVisible();
  expect(document.documentElement.style.backgroundColor).toBe('rgb(246, 247, 249)');
});
it('지우 계정은 로고 없이 로딩 중 사진만 표시하고 준비되면 바로 닫는다', async () => {
  const query = pendingQuery(); const { loadLogo } = renderSplash('jiwu', query); await tick();
  expect(loadLogo).not.toHaveBeenCalled();
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await finishLoading(query.finish);
  expect(screen.queryByRole('status')).toBeNull();
});
it('본인 계정은 데이터 로딩까지 로고를 유지한 뒤 사진을 정확히 1초만 표시한다', async () => {
  const query = pendingQuery(); renderSplash('owner', query); await tick();
  await tick(2000);
  expect(screen.getByRole('img', { name: '언제와 로고' })).toBeInTheDocument();
  expect(screen.queryByText('지우 화이팅')).toBeNull();
  await finishLoading(query.finish);
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: '언제와 로고' })).toBeNull();
  await tick(999); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(1); expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText('앱 화면')).toBeVisible();
});
it('빠른 기본·지우 계정은 최소 표시 지연을 추가하지 않는다', async () => {
  renderSplash('jiwu'); await tick(); await tick(121);
  expect(screen.queryByRole('status')).toBeNull();
});
it('본인의 늦은 사진은 실제 파일 준비 뒤 1초 표시하고 초기 조회를 다시 기다리지 않는다', async () => {
  let finishPhoto: ((value: string) => void) | undefined;
  renderSplash('owner', { photo: () => new Promise(resolve => { finishPhoto = resolve; }) });
  await tick(); await tick(121);
  expect(screen.getByRole('img', { name: '언제와 로고' })).toBeInTheDocument();
  await act(async () => { finishPhoto?.('/photo.jpg'); });
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(999); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(1); expect(screen.queryByRole('status')).toBeNull();
});
it('계정 확인 전에는 로고·사진을 노출하지 않고 앱 데이터는 병렬로 준비한다', async () => {
  let finishRole: ((value: PersonalSplashRole | null) => void) | undefined;
  renderSplash('owner', { resolveRole: () => new Promise(resolve => { finishRole = resolve; }) });
  await tick(100); expect(document.querySelector('img')).toBeNull();
  expect(screen.getByText('앱 화면')).not.toBeVisible();
  await act(async () => { finishRole?.('owner'); });
  await tick(121); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
});
it('8초 동안 준비되지 않으면 복구하고 늦은 사진을 다시 띄우지 않는다', async () => {
  let finishPhoto: ((value: string) => void) | undefined;
  renderSplash('owner', { photo: () => new Promise(resolve => { finishPhoto = resolve; }), pending: new Promise(() => {}) });
  await tick(); await tick(8000); expect(screen.queryByRole('status')).toBeNull();
  await act(async () => { finishPhoto?.('/late.jpg'); });
  expect(document.querySelector('img')).toBeNull();
  expect(document.documentElement.style.backgroundColor).toBe('rgb(246, 247, 249)');
});
it('계정 변경은 사진을 즉시 제거하고 배경도 정상 앱 색으로 복원한다', async () => {
  renderSplash('jiwu', { pending: new Promise(() => {}) }); await tick();
  act(() => { auth.listeners[0]('target-user'); });
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  act(() => { auth.listeners[0]('other-user'); });
  expect(screen.queryByText('지우 화이팅')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
  expect(document.documentElement.style.backgroundColor).toBe('rgb(246, 247, 249)');
});
it('한도 직전에 본인 사진이 열리더라도 추가 지연 없이 그 단계의 1초를 보장한다', async () => {
  let finishPhoto: ((value: string) => void) | undefined;
  renderSplash('owner', { photo: () => new Promise(resolve => { finishPhoto = resolve; }) });
  await tick(); await tick(7900);
  await act(async () => { finishPhoto?.('/photo.jpg'); });
  await tick(999); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(1); expect(screen.queryByRole('status')).toBeNull();
});
