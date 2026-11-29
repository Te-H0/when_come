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
  subscribeCurrentUserId: (listener: (userId: string | null) => void) => {
    auth.listeners.push(listener); return auth.unsubscribe;
  },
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

it('기본 계정은 사진 요청 없이 실제 로고를 최소 1초 보여 준다', async () => {
  const { loadPhoto } = renderSplash(null); await tick();
  expect(screen.getByAltText('언제와 로고')).toHaveAttribute('src', '/logo.png');
  expect(screen.getByAltText('언제와 로고')).toHaveStyle({ 'border-radius': '20%' });
  expect(loadPhoto).not.toHaveBeenCalled();
  await tick(999); expect(screen.getByAltText('언제와 로고')).toBeInTheDocument();
  await tick(121); await tick(300); expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText('앱 화면')).toBeVisible();
});
it('본인 계정은 로고 1초 뒤 사진과 응원 문구를 최소 1초 보여 준다', async () => {
  renderSplash('owner'); await tick();
  expect(screen.getByAltText('언제와 로고')).toBeInTheDocument();
  expect(screen.queryByText('지우 화이팅')).toBeNull();
  await tick(999); expect(screen.queryByText('지우 화이팅')).toBeNull();
  await tick(1); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  expect(screen.queryByAltText('언제와 로고')).toBeNull();
  await tick(999); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(121); await tick(300); expect(screen.queryByRole('status')).toBeNull();
});
it('지우 계정은 로고 단계를 거치지 않고 사진만 최소 1초 표시한다', async () => {
  const { loadLogo } = renderSplash('jiwu'); await tick();
  expect(loadLogo).not.toHaveBeenCalled();
  expect(screen.queryByAltText('언제와 로고')).toBeNull();
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(999); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(121); await tick(300); expect(screen.queryByRole('status')).toBeNull();
});
it('사진 파일이 준비된 시점부터 1초를 보장하며 마지막 단계는 초기 조회를 기다린다', async () => {
  let finishPhoto: ((value: string) => void) | undefined;
  let finishQuery: ((value: string) => void) | undefined;
  const pending = new Promise<string>(resolve => { finishQuery = resolve; });
  renderSplash('owner', { pending, photo: () => new Promise(resolve => { finishPhoto = resolve; }) });
  await tick(); await tick(2000); expect(screen.getByAltText('언제와 로고')).toBeInTheDocument();
  await act(async () => { finishPhoto?.('/photo.jpg'); });
  await tick();
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(999); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await tick(500); expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  await act(async () => { finishQuery?.('ready'); });
  await tick(1);
  await tick(121); await tick(300); expect(screen.queryByRole('status')).toBeNull();
});
it('계정 확인 전에는 로고·사진을 노출하지 않고 앱 데이터는 병렬로 준비한다', async () => {
  let finishRole: ((value: PersonalSplashRole | null) => void) | undefined;
  renderSplash('jiwu', { resolveRole: () => new Promise(resolve => { finishRole = resolve; }) });
  await tick(100); expect(document.querySelector('img')).toBeNull();
  expect(screen.getByText('앱 화면')).toBeInTheDocument();
  expect(screen.getByText('앱 화면')).not.toBeVisible();
  await act(async () => { finishRole?.('jiwu'); });
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
});
it('응답 없는 사진·초기 조회는 안전 한도 뒤 닫고 늦은 사진이 재등장하지 않는다', async () => {
  let finishPhoto: ((value: string) => void) | undefined;
  renderSplash('jiwu', { photo: () => new Promise(resolve => { finishPhoto = resolve; }), pending: new Promise(() => {}) });
  await tick(8100); expect(screen.queryByRole('status')).toBeNull();
  await act(async () => { finishPhoto?.('/late.jpg'); });
  expect(document.querySelector('img')).toBeNull();
  expect(screen.getByText('앱 화면')).toBeVisible();
});
it('계정 변경은 표시 중 사진을 즉시 제거하고 이전 로딩 완료를 무시한다', async () => {
  renderSplash('jiwu', { pending: new Promise(() => {}) }); await tick();
  act(() => { auth.listeners[0]('target-user'); });
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  act(() => { auth.listeners[0]('other-user'); });
  expect(screen.queryByText('지우 화이팅')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
  await tick(1500); expect(document.querySelector('img')).toBeNull();
});

it('준비 한도에서 로고를 닫는 동안 늦은 사진을 잠깐 끼워 넣지 않는다', async () => {
  let finishPhoto: ((value: string) => void) | undefined;
  renderSplash('owner', { photo: () => new Promise(resolve => { finishPhoto = resolve; }), pending: new Promise(() => {}) });
  await tick(); await tick(8000);
  await act(async () => { finishPhoto?.('/late-photo.jpg'); });
  await tick(1);
  expect(screen.queryByText('지우 화이팅')).toBeNull();
  await tick(300);
  expect(screen.queryByRole('status')).toBeNull();
});
it('한도 직전 실제로 열린 사진 단계도 최소 1초를 보장한다', async () => {
  let finishPhoto: ((value: string) => void) | undefined;
  renderSplash('owner', { photo: () => new Promise(resolve => { finishPhoto = resolve; }), pending: new Promise(() => {}) });
  await tick(); await tick(7900);
  await act(async () => { finishPhoto?.('/photo.jpg'); }); await tick();
  await tick(900);
  expect(screen.getByText('지우 화이팅')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveStyle({ opacity: 1 });
  await tick(100); await tick(300);
  expect(screen.queryByRole('status')).toBeNull();
});
