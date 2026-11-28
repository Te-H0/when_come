import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { PersonalSplash } from '../components/PersonalSplash';

afterEach(() => vi.useRealTimers());

function renderSplash(loadPhoto: () => Promise<string | null>, pending?: Promise<string>) {
  function Application() {
    useQuery({ queryKey: ['initial'], queryFn: () => pending ?? Promise.resolve('ready'), retry: false });
    return <p>앱 화면</p>;
  }
  return render(<QueryClientProvider client={new QueryClient()}>
    <PersonalSplash loadPhoto={loadPhoto}><Application /></PersonalSplash>
  </QueryClientProvider>);
}

it('다른 계정이면 사진을 표시하지 않고 앱을 열며 이미지 실패도 복구한다', async () => {
  const first = renderSplash(async () => null);
  expect(await screen.findByText('앱 화면')).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
  expect(document.querySelector('img')).toBeNull();
  first.unmount();
  renderSplash(async () => { throw new Error('image unavailable'); });
  expect(await screen.findByText('앱 화면')).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
});

it('앱 데이터는 사진 뒤에서 조회하고 준비가 끝난 뒤 부드럽게 닫는다', async () => {
  vi.useFakeTimers();
  let finishQuery: ((value: string) => void) | undefined;
  const pending = new Promise<string>(resolve => { finishQuery = resolve; });
  renderSplash(async () => '/photo.jpg', pending);
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(document.querySelector('img')).toHaveAttribute('src', '/photo.jpg');
  expect(screen.getByRole('status', { name: '앱 준비 중' })).toBeInTheDocument();
  await act(async () => { finishQuery?.('ready'); });
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText('앱 화면')).toBeVisible();
});

it('늦게 로드된 사진이나 끝나지 않는 초기 조회가 앱을 계속 가리지 않는다', async () => {
  vi.useFakeTimers();
  let finishPhoto: ((value: string) => void) | undefined;
  renderSplash(() => new Promise(resolve => { finishPhoto = resolve; }), new Promise(() => {}));
  await act(async () => { await vi.advanceTimersByTimeAsync(8100); });
  expect(screen.queryByRole('status')).toBeNull();
  await act(async () => { finishPhoto?.('/late.jpg'); });
  expect(document.querySelector('img')).toBeNull();
  expect(screen.getByText('앱 화면')).toBeVisible();
});
