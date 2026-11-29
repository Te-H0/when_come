import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Startup } from '../Startup';

afterEach(() => vi.useRealTimers());
it('빠른 인증에서는 안내 문구나 로딩 표시를 띄우지 않고 앱을 연다', async () => {
  vi.useFakeTimers();
  const initialize = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  render(<Startup initialize={initialize}><p>바로 열린 앱</p></Startup>);
  expect(screen.queryByText('앱을 준비하고 있어요')).not.toBeInTheDocument();
  expect(screen.queryByText('잠시만 기다려 주세요.')).not.toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByText('바로 열린 앱')).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

it('인증 대기는 같은 배경만 유지하고 인증 전에는 앱을 마운트하지 않는다', async () => {
  vi.useFakeTimers();
  let finish: (() => void) | undefined;
  const initialize = () => new Promise<void>(resolve => { finish = resolve; });
  const mounted = vi.fn();
  function AppContent() { mounted(); return <p>인증된 앱</p>; }
  render(<Startup initialize={initialize}><AppContent /></Startup>);
  expect(mounted).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(499); });
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('status')).toHaveClass('sr-only');
  expect(mounted).not.toHaveBeenCalled();
  await act(async () => { finish?.(); });
  expect(screen.getByText('인증된 앱')).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

it('인증 실패도 빈 화면 대신 재시도를 보여 주고 성공 시 앱을 연다', async () => {
  const initialize = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
  render(<Startup initialize={initialize}><p>앱 준비 완료</p></Startup>);
  await userEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText('앱 준비 완료')).toBeInTheDocument();
  expect(initialize).toHaveBeenCalledTimes(2);
  expect(document.documentElement.style.backgroundColor).toBe('rgb(246, 247, 249)');
});
it('응답 없는 인증은 8초 후 복구 화면을 열고 늦은 성공으로 덮지 않는다', async () => {
  vi.useFakeTimers();
  let finish: (() => void) | undefined;
  const initialize = () => new Promise<void>(resolve => { finish = resolve; });
  render(<Startup initialize={initialize}><p>늦은 앱</p></Startup>);
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(document.documentElement.style.backgroundColor).toBe('rgb(246, 247, 249)');
  await act(async () => { finish?.(); });
  expect(screen.queryByText('늦은 앱')).toBeNull();
});
