import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearPersonalStartupImages, installPersonalStartupImages, renderPersonalStartupImage, renderBrandStartupImage, watchPersonalStartupImages } from '../services/iosStartupImages';

const mocks = vi.hoisted(() => {
  const listeners: Array<(userId: string | null) => void> = [];
  return { listeners, getCurrentUserId: vi.fn(), loadImage: vi.fn(), loadLogo: vi.fn(), unsubscribe: vi.fn() };
});

vi.mock('@/lib/supabase', () => ({
  getCurrentUserId: mocks.getCurrentUserId,
  subscribeCurrentUserId: (listener: (userId: string | null) => void) => {
    mocks.listeners.push(listener);
    return mocks.unsubscribe;
  },
}));
vi.mock('../services/personalSplash', () => ({
  getPersonalSplashRole: async (userId: string | null) => userId === 'target-user' ? 'jiwu' : userId === 'owner-user' ? 'owner' : null,
  loadPersonalSplashImage: mocks.loadImage,
  loadStartupLogoImage: mocks.loadLogo,
}));

function loadedImage(): HTMLImageElement {
  const image = document.createElement('img');
  Object.defineProperties(image, { naturalWidth: { value: 747 }, naturalHeight: { value: 1101 } });
  return image;
}

function drawingContext() {
  return {
    scale: vi.fn(), fillStyle: '', fillRect: vi.fn(), save: vi.fn(), beginPath: vi.fn(),
    roundRect: vi.fn(), clip: vi.fn(), drawImage: vi.fn(), restore: vi.fn(),
    font: '', textAlign: 'center', textBaseline: 'middle', fillText: vi.fn(), globalCompositeOperation: 'source-over',
  } satisfies Pick<CanvasRenderingContext2D,
    'scale' | 'fillStyle' | 'fillRect' | 'save' | 'beginPath' | 'roundRect' | 'clip' |
    'drawImage' | 'restore' | 'font' | 'textAlign' | 'textBaseline' | 'fillText' | 'globalCompositeOperation'>;
}

beforeEach(() => {
  mocks.listeners.length = 0;
  vi.clearAllMocks();
  mocks.getCurrentUserId.mockResolvedValue('target-user');
  mocks.loadImage.mockResolvedValue(loadedImage());
  mocks.loadLogo.mockImplementation(() => new Promise(() => {}));
});
afterEach(() => {
  clearPersonalStartupImages();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('현재 기기 해상도에 맞춰 사진 비율·여백·응원 문구를 PNG로 렌더링한다', () => {
  const context = drawingContext();
  const canvas = { width: 0, height: 0, getContext: () => context, toDataURL: vi.fn(() => 'data:image/png;base64,preview') };
  const image = loadedImage();
  expect(renderPersonalStartupImage(image, { width: 393, height: 852, pixelRatio: 3 }, canvas)).toBe('data:image/png;base64,preview');
  expect(canvas.width).toBe(1179);
  expect(canvas.height).toBe(2556);
  expect(context.scale).toHaveBeenCalledWith(3, 3);
  const [, left, top, width, height] = context.drawImage.mock.calls[0];
  expect(left).toBeGreaterThan(0);
  expect(top).toBeGreaterThan(0);
  expect(width / height).toBeCloseTo(747 / 1101);
  expect(context.fillText).toHaveBeenCalledWith('지우 화이팅', 196.5, expect.any(Number));
});

it('Apple 기기에서만 세로·가로 시작 이미지 링크를 등록하고 실패하면 모두 제거한다', () => {
  vi.stubGlobal('navigator', { standalone: true });
  vi.stubGlobal('screen', { width: 393, height: 852 });
  vi.stubGlobal('devicePixelRatio', 3);
  const context = drawingContext();
  const canvas = { width: 0, height: 0, getContext: () => context, toDataURL: vi.fn(() => 'data:image/png;base64,preview') };
  installPersonalStartupImages(loadedImage(), () => canvas);
  const links = document.querySelectorAll<HTMLLinkElement>('link[data-personal-startup-image]');
  expect(links).toHaveLength(2);
  expect(links[0].rel).toBe('apple-touch-startup-image');
  expect(links[0].media).toContain('(orientation: portrait)');
  expect(links[1].media).toContain('(orientation: landscape)');
  expect(links[0].media).toContain('(device-width: 393px)');

  canvas.toDataURL.mockImplementation(() => { throw new Error('unavailable'); });
  installPersonalStartupImages(loadedImage(), () => canvas);
  expect(document.querySelectorAll('link[data-personal-startup-image]')).toHaveLength(0);
});

it('계정이 바뀌면 링크를 즉시 제거하고 늦게 준비된 이전 사진도 등록하지 않는다', async () => {
  vi.stubGlobal('navigator', { standalone: true });
  let resolveImage: ((image: HTMLImageElement) => void) | undefined;
  mocks.loadImage.mockImplementation(() => new Promise<HTMLImageElement>(resolve => { resolveImage = resolve; }));
  const stop = watchPersonalStartupImages();
  await vi.waitFor(() => expect(mocks.loadImage).toHaveBeenCalledOnce());
  const old = document.createElement('link');
  old.dataset.personalStartupImage = 'true';
  document.head.append(old);
  mocks.listeners[0]('other-user');
  expect(document.querySelectorAll('link[data-personal-startup-image]')).toHaveLength(0);
  resolveImage?.(loadedImage());
  await Promise.resolve();
  await Promise.resolve();
  expect(document.querySelectorAll('link[data-personal-startup-image]')).toHaveLength(0);
  stop();
  expect(mocks.unsubscribe).toHaveBeenCalledOnce();
});

it('기본 로고 시작 이미지는 응원 문구나 개인 사진 없이 같은 배경에 로고만 그린다', () => {
  const context = drawingContext();
  const canvas = { width: 0, height: 0, getContext: () => context, toDataURL: () => 'data:image/png;base64,logo' };
  expect(renderBrandStartupImage(loadedImage(), { width: 393, height: 852, pixelRatio: 3 }, canvas)).toContain('data:image/png');
  expect(context.drawImage).toHaveBeenCalledOnce();
  expect(context.fillText).not.toHaveBeenCalled();
  expect(context.clip).not.toHaveBeenCalled();
  expect(context.roundRect).not.toHaveBeenCalled();
});
it('본인과 기본 계정의 다음 시작 이미지는 개인 사진 대신 로고를 요청한다', async () => {
  vi.stubGlobal('navigator', { standalone: true });
  mocks.getCurrentUserId.mockResolvedValue('owner-user');
  const stop = watchPersonalStartupImages();
  await vi.waitFor(() => expect(mocks.loadLogo).toHaveBeenCalledOnce());
  expect(mocks.loadImage).not.toHaveBeenCalled();
  stop();
});

it('iOS에서도 원본 여백이 아닌 보이는 로고 경계를 화면 정중앙에 배치한다', () => {
  const context = drawingContext();
  const canvas = { width: 0, height: 0, getContext: () => context, toDataURL: () => 'data:image/png;base64,logo' };
  const image = document.createElement('img');
  Object.defineProperties(image, { naturalWidth: { value: 1774 }, naturalHeight: { value: 887 } });
  renderBrandStartupImage(image, { width: 393, height: 852, pixelRatio: 3 }, canvas);
  const [source, x, y, width, height, left, top, displayWidth, displayHeight] = context.drawImage.mock.calls[0];
  expect(source).toBe(image);
  expect([x, y, width, height]).toEqual([285, 171, 1205, 595]);
  expect(left + displayWidth / 2).toBeCloseTo(393 / 2);
  expect(top + displayHeight / 2).toBeCloseTo(852 / 2);
  expect(displayWidth / displayHeight).toBeCloseTo(1205 / 595);
});
