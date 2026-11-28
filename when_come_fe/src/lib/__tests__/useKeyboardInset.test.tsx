import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useKeyboardInset } from '../useKeyboardInset';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each(['ios', 'android'])('%s 키보드가 열리면 하단 UI를 숨기고 포커스 해제 시 복원한다', async platform => {
  const viewport = new EventTarget();
  let height = 800;
  Object.defineProperties(viewport, {
    height: { get: () => height },
    offsetTop: { value: 0 },
  });
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('innerHeight', 800);
  const { unmount } = renderHook(useKeyboardInset);
  const input = document.createElement('input');
  document.body.append(input);
  await act(async () => { input.focus(); });
  expect(document.documentElement.dataset.keyboardOpen).toBe('false');

  act(() => {
    height = 480;
    if (platform === 'android') vi.stubGlobal('innerHeight', height);
    viewport.dispatchEvent(new Event('resize'));
  });
  expect(document.documentElement.dataset.keyboardOpen).toBe('true');
  expect(document.documentElement.style.getPropertyValue('--keyboard-inset-height')).toBe(platform === 'ios' ? '320px' : '0px');

  await act(async () => { input.blur(); });
  expect(document.documentElement.dataset.keyboardOpen).toBe('false');
  input.remove();
  unmount();
  expect(document.documentElement.dataset.keyboardOpen).toBeUndefined();
});

it('지도 검색 결과가 안정된 뒤에만 키보드를 내리고 한글 조합 중에는 유지한다', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const input = document.createElement('input');
  input.id = 'search-keyboard-test';
  document.body.append(input);
  input.focus();
  const { useSearchKeyboardDismiss } = await import('@/features/search/hooks/useSearchKeyboardDismiss');
  const { rerender, unmount } = renderHook(
    ({ ready, composing }) => useSearchKeyboardDismiss(input.id, 'results', ready, composing),
    { initialProps: { ready: true, composing: false } },
  );
  act(() => { vi.advanceTimersByTime(899); });
  expect(document.activeElement).toBe(input);
  rerender({ ready: true, composing: true });
  act(() => { vi.advanceTimersByTime(1000); });
  expect(document.activeElement).toBe(input);
  rerender({ ready: true, composing: false });
  act(() => { vi.advanceTimersByTime(900); });
  expect(document.activeElement).not.toBe(input);
  input.focus();
  act(() => { vi.advanceTimersByTime(1000); });
  expect(document.activeElement).toBe(input);
  unmount();
  input.remove();
  vi.useRealTimers();
});
