import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { isPersonalSplashUser } from '../services/personalSplash';

vi.mock('../services/personalSplashTarget', () => ({
  PERSONAL_SPLASH_USER_HASHES: [
    'b0821d0fd5d20da8113f41514fc985c6beecf9aa81030d9fde165f9e2244c902',
    'e2dbd167d7bd479fd00ab34089f9d40dfaf6ddc94bbdbfcf9a818e8ea31869e0',
  ],
}));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('허용된 두 계정의 SHA-256이 일치할 때만 개인 사진을 허용한다', async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubEnv('VITE_PERSONAL_SPLASH_PREVIEW', 'false');
  expect(await isPersonalSplashUser(null)).toBe(false);
  expect(await isPersonalSplashUser('other-user')).toBe(false);
  expect(await isPersonalSplashUser('target-user')).toBe(true);
  expect(await isPersonalSplashUser('second-target-user')).toBe(true);
});

it('로컬 미리보기는 가상 모드의 가상 계정만 허용하고 운영에서는 무시한다', async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubEnv('DEV', true);
  vi.stubEnv('VITE_LOCAL_DEMO', 'true');
  vi.stubEnv('VITE_PERSONAL_SPLASH_PREVIEW', 'true');
  expect(await isPersonalSplashUser('demo-local-user')).toBe(true);
  expect(await isPersonalSplashUser('another-user')).toBe(false);
  vi.stubEnv('DEV', false);
  expect(await isPersonalSplashUser('demo-local-user')).toBe(false);
});
