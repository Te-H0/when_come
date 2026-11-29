export interface StartupLogoBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Original PNG dimensions and alpha>4 content bounds, padded by 8 source pixels for its soft shadow. */
export const STARTUP_LOGO_IMAGE = { width: 1774, height: 887 };
export const STARTUP_LOGO_CONTENT: Readonly<StartupLogoBounds> = { x: 285, y: 171, width: 1205, height: 595 };

/** Source-image metadata only: viewport size never changes which pixels make up the logo. */
export function startupLogoBounds(imageWidth: number, imageHeight: number): StartupLogoBounds {
  const expectedRatio = STARTUP_LOGO_IMAGE.width / STARTUP_LOGO_IMAGE.height;
  if (Math.abs(imageWidth / imageHeight - expectedRatio) > 0.001) {
    return { x: 0, y: 0, width: imageWidth, height: imageHeight };
  }
  const scale = imageWidth / STARTUP_LOGO_IMAGE.width;
  return {
    x: STARTUP_LOGO_CONTENT.x * scale,
    y: STARTUP_LOGO_CONTENT.y * scale,
    width: STARTUP_LOGO_CONTENT.width * scale,
    height: STARTUP_LOGO_CONTENT.height * scale,
  };
}
