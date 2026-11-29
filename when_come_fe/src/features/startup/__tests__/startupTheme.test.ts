import { afterEach, expect, it } from 'vitest';
import { acquireStartupTheme } from '../services/startupTheme';

afterEach(() => {
  document.getElementById('theme-test-root')?.remove();
  document.querySelector('meta[data-theme-test]')?.remove();
});
it('인증과 시작 화면이 겹쳐도 마지막 화면이 끝나면 html/body/root와 상태바 색을 복원한다', () => {
  const root = document.createElement('div'); root.id = 'root'; document.body.append(root);
  const meta = document.createElement('meta'); meta.name = 'theme-color'; meta.dataset.themeTest = 'true'; meta.content = '#F6F7F9'; document.head.append(meta);
  const releaseAuth = acquireStartupTheme();
  const releaseSplash = acquireStartupTheme();
  expect(document.documentElement.style.backgroundColor).toBe('rgb(222, 218, 212)');
  expect(meta.content).toBe('#DEDAD4');
  releaseAuth(); expect(document.body.style.backgroundColor).toBe('rgb(222, 218, 212)');
  releaseSplash();
  for (const element of [document.documentElement, document.body, root]) expect(element.style.backgroundColor).toBe('rgb(246, 247, 249)');
  expect(meta.content).toBe('#F6F7F9');
  releaseSplash(); expect(meta.content).toBe('#F6F7F9');
  root.remove();
});
