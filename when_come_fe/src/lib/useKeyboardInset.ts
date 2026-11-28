import { useEffect } from 'react'

/** Keep keyboard geometry shared between iOS visualViewport and Android resize-content. */
export function useKeyboardInset(): void {
  useEffect(() => {
    const viewport = window.visualViewport
    const root = document.documentElement
    let restingHeight = Math.max(window.innerHeight, viewport?.height ?? 0)

    const update = () => {
      const active = document.activeElement
      const editing = active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit'].includes(active.type)) ||
        (active instanceof HTMLElement && active.isContentEditable === true)
      const visibleHeight = viewport?.height ?? window.innerHeight
      const inset = Math.max(0, window.innerHeight - visibleHeight - (viewport?.offsetTop ?? 0))
      if (!editing) restingHeight = Math.max(window.innerHeight, visibleHeight)
      const keyboardOpen = editing && (inset > 120 || restingHeight - visibleHeight > 120)
      root.style.setProperty('--keyboard-inset-height', `${editing ? inset : 0}px`)
      root.dataset.keyboardOpen = String(keyboardOpen)
    }

    const handleFocusChange = () => queueMicrotask(update)
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    document.addEventListener('focusin', handleFocusChange)
    document.addEventListener('focusout', handleFocusChange)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      document.removeEventListener('focusin', handleFocusChange)
      document.removeEventListener('focusout', handleFocusChange)
      root.style.setProperty('--keyboard-inset-height', '0px')
      delete root.dataset.keyboardOpen
    }
  }, [])
}
