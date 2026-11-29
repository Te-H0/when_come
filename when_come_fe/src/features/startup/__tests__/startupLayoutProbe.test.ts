import { afterEach, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('@/lib/clientErrorLog', () => ({ logClientError: log.send }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); sessionStorage.removeItem('startup-layout-v1'); });

it('운영 진단은 실제 화면 좌표만 세션당 한 번 기록하고 페이지 내용·계정 정보는 담지 않는다', async () => {
  vi.resetModules(); vi.stubEnv('DEV', false); log.send.mockClear();
  vi.stubGlobal('screen', { width: 393, height: 852, availWidth: 393, availHeight: 852 });
  vi.stubGlobal('innerWidth', 393); vi.stubGlobal('innerHeight', 793);
  const overlay = document.createElement('div'); overlay.textContent = '절대 기록하지 않을 사용자 내용';
  const logo = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  vi.spyOn(overlay, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 393, 793));
  vi.spyOn(logo, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 319, 314, 155));
  const { reportStartupLayout } = await import('../services/startupLayoutProbe');
  reportStartupLayout('logo', overlay, logo);
  reportStartupLayout('photo', overlay, null);
  expect(log.send).toHaveBeenCalledOnce();
  const payload = log.send.mock.calls[0][0];
  expect(payload.path).toBe('/startup-layout');
  expect(payload.context.screen.height).toBe(852);
  expect(payload.context.window.innerHeight).toBe(793);
  expect(payload.context.overlay.height).toBe(793);
  expect(payload.context.logo.top).toBe(319);
  expect(JSON.stringify(payload)).not.toContain('사용자 내용');
  expect(JSON.stringify(payload)).not.toContain('userId');
});
it('개발 가상 체험에서는 진단 요청도 보내지 않는다', async () => {
  vi.resetModules(); vi.stubEnv('DEV', true); log.send.mockClear();
  const { reportStartupLayout } = await import('../services/startupLayoutProbe');
  reportStartupLayout('logo', document.createElement('div'), null);
  expect(log.send).not.toHaveBeenCalled();
});
