import { useCallback, useEffect, useState } from 'react'

type State<T> = { data?: T; error?: string; loading: boolean }

/**
 * Loads data with explicit loading and error states. `fetcher` must be memoized (useCallback);
 * a new fetcher or a call to `reload` fetches again. `reload(true)` refreshes without showing the spinner.
 */
export function useAsyncData<T>(fetcher: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ loading: true })
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let active = true
    fetcher().then(
      (data) => { if (active) setState({ data, loading: false }) },
      (cause: unknown) => { if (active) setState((current) => ({ data: current.data, loading: false, error: cause instanceof Error ? cause.message : 'No se pudo cargar la información.' })) },
    )
    return () => { active = false }
  }, [fetcher, nonce])

  const reload = useCallback((silent = false) => {
    if (!silent) setState((current) => ({ data: current.data, loading: true }))
    setNonce((value) => value + 1)
  }, [])
  const setData = useCallback((data: T) => setState({ data, loading: false }), [])

  return { ...state, reload, setData }
}
