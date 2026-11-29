import { describe, expect, it } from 'vitest';
import { startupLogoViewportOffset } from '../services/startupLogoViewport';
const iphone = {
  isIOS: true, standalone: true, statusBarStyle: 'default',
  screenWidth: 393, screenHeight: 852, width: 393, height: 793,
  viewportWidth: 393, viewportHeight: 793, viewportTop: 0, scale: 1,
  safeTop: 0, editing: false,
};
describe('iOS 설치 앱의 로고 화면 중앙', () => {
  it('실제 기기의 제외된 상태바 높이를 절반 보정해 물리 화면 중앙에 놓는다', () => {
    const offset = startupLogoViewportOffset(iphone);
    expect(offset).toBe(-29.5);
    expect(59 + iphone.height / 2 + offset).toBe(iphone.screenHeight / 2);
    expect(startupLogoViewportOffset({ ...iphone, height: 832, viewportHeight: 832 })).toBe(-10);
  });
  it.each([
    { isIOS: false }, { standalone: false }, { statusBarStyle: 'black-translucent' },
    { height: 852, viewportHeight: 852 }, { safeTop: 59 }, { scale: 1.5 },
    { viewportTop: 10 }, { editing: true }, { viewportHeight: 400 },
    { width: 300 }, { height: 400, viewportHeight: 400 }, { screenHeight: NaN },
  ])('브라우저·확대·키보드·불일치 영역에는 보정하지 않는다: %j', changes => {
    expect(startupLogoViewportOffset({ ...iphone, ...changes })).toBe(0);
  });
  it('가로 회전에서는 화면 축을 맞추고 전체 높이면 보정하지 않는다', () => {
    expect(startupLogoViewportOffset({ ...iphone, width: 852, height: 393, viewportWidth: 852, viewportHeight: 393 })).toBe(0);
  });
});
