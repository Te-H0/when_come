import { useEffect } from 'react';

/** Leave enough idle time to finish Korean composition before revealing the map. */
export function useSearchKeyboardDismiss(inputId: string, resultsKey: string, hasResults: boolean, isComposing: boolean): void {
  useEffect(() => {
    if (!hasResults || isComposing || !window.matchMedia?.('(pointer: coarse)').matches) return;
    const timer = window.setTimeout(() => {
      const input = document.getElementById(inputId);
      if (input instanceof HTMLInputElement && document.activeElement === input) input.blur();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [inputId, resultsKey, hasResults, isComposing]);
}
