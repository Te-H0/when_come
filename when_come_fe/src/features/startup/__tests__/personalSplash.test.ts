import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { getPersonalSplashRole, isPersonalSplashUser } from '../services/personalSplash';

vi.mock('../services/personalSplashTarget', () => ({
  PERSONAL_SPLASH_USER_ROLES: {
    'b0821d0fd5d20da8113f41514fc985c6beecf9aa81030d9fde165f9e2244c902': 'jiwu',
    'e2dbd167d7bd479fd00ab34089f9d40dfaf6ddc94bbdbfcf9a818e8ea31869e0': 'owner',
  },
}));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it('기존 두 계정 해시를 지우와 본인 역할로 구분하고 다른 계정은 기본 로고를 사용한다', async () => {
  vi.stubGlobal('crypto', webcrypto); vi.stubEnv('VITE_PERSONAL_SPLASH_PREVIEW', 'false');
  expect(await getPersonalSplashRole(null)).toBeNull();
  expect(await getPersonalSplashRole('other-user')).toBeNull();
  expect(await getPersonalSplashRole('target-user')).toBe('jiwu');
  expect(await getPersonalSplashRole('second-target-user')).toBe('owner');
  expect(await isPersonalSplashUser('target-user')).toBe(true);
});
it('세 가지 미리보기는 개발용 가상 계정에서만 허용하며 운영에서는 무시한다', async () => {
  vi.stubGlobal('crypto', webcrypto); vi.stubEnv('DEV', true); vi.stubEnv('VITE_LOCAL_DEMO', 'true');
  for (const preview of ['owner', 'jiwu', 'default']) {
    vi.stubEnv('VITE_PERSONAL_SPLASH_PREVIEW', preview);
    expect(await getPersonalSplashRole('demo-local-user')).toBe(preview === 'default' ? null : preview);
    expect(await getPersonalSplashRole('another-user')).toBeNull();
  }
  vi.stubEnv('VITE_PERSONAL_SPLASH_PREVIEW', 'owner'); vi.stubEnv('DEV', false);
  expect(await getPersonalSplashRole('demo-local-user')).toBeNull();
});
