import { useEffect, useRef } from 'react'

/** Llama a `callback` cada `intervalMs` mientras la pestaña está visible, y al volver a ella. No hace nada con la pestaña oculta. */
export function useAutoRefresh(callback: () => void, intervalMs: number) {
  const latest = useRef(callback)
  useEffect(() => { latest.current = callback })
  useEffect(() => {
    const run = () => { if (document.visibilityState === 'visible') latest.current() }
    const timer = window.setInterval(run, intervalMs)
    document.addEventListener('visibilitychange', run)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', run) }
  }, [intervalMs])
}
