let startupOwners = 0;

function applyBackground(color: string) {
  document.documentElement.style.backgroundColor = color;
  document.body.style.backgroundColor = color;
  const root = document.getElementById('root');
  if (root) root.style.backgroundColor = color;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', color);
}

/** Auth and splash share a lease so their handoff cannot leave the warm launch color behind. */
export function acquireStartupTheme(): () => void {
  startupOwners += 1;
  const style = getComputedStyle(document.documentElement);
  applyBackground(style.getPropertyValue('--surface-startup-photo').trim() || '#DEDAD4');
  let released = false;
  return () => {
    if (released) return;
    released = true;
    startupOwners = Math.max(0, startupOwners - 1);
    if (startupOwners === 0) {
      const normal = getComputedStyle(document.documentElement).getPropertyValue('--surface-page').trim() || '#F6F7F9';
      applyBackground(normal);
    }
  };
}
