import { useCallback, useEffect, useState } from 'react'
import { dataFile } from '../lib/data-file.ts'
import { recordFile } from '../lib/data-sets.ts'

/** A record read from its data file: still loading, read, no such file, or a failed read. */
export type RecordState<T> =
  | { status: 'loading' }
  | { status: 'ok'; data: T }
  | { status: 'notFound' }
  | { status: 'error' }

/** `kind` as `cartridges`; read in the browser once the page mounts, as the record pages' HTML holds only the head tags and a loading state; `retry` reads again after a failure. */
export function useRecord<T>(kind: string, id: string) {
  const [state, setState] = useState<RecordState<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    recordFile(kind, id)
      .then((file) => dataFile<T>(file))
      .then(
        (data) =>
          current && setState(data === undefined ? { status: 'notFound' } : { status: 'ok', data }),
        () => current && setState({ status: 'error' }),
      )
    return () => {
      current = false
    }
  }, [kind, id, attempt])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { state, retry }
}

/** Once per attempt; `load` is not a dependency, as it closes over the record, which does not change while the page is mounted. */
export function useRead<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<RecordState<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const read = new AbortController()
    load(read.signal).then(
      (data) => setState({ status: 'ok', data }),
      () => read.signal.aborted || setState({ status: 'error' }),
    )
    return () => read.abort()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `attempt` reads again
  }, [attempt])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { state, retry }
}
