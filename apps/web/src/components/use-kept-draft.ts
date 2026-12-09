import type { UserRecord } from '@rangefoundry/schema'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  putRecords,
  requestPersistentStorage,
  type StorageFailure,
  storageFailure,
} from '@/platform/user-store.ts'

/** What the browser holds of the draft shown: nothing yet, a write under way, done or refused. */
export type Kept = 'blank' | 'saving' | 'saved' | 'failed'

/** The data of a record of `kind`. */
export type KeptData<K extends UserRecord['kind']> = Extract<UserRecord, { kind: K }>['data']

/** Written 400 ms after the last change and when the page is hidden or goes; `stored` is what the browser has for the record shown, so opening a record is no change to save; `key` stands for the name and the data; `failure` is the kind of the last refused write. */
export function useKeptDraft<K extends UserRecord['kind']>(
  kind: K,
  fallbackName: string,
  blankKey: string,
  recordId: string,
  name: string,
  data: KeptData<K>,
  key: string,
) {
  const [kept, setKept] = useState<Kept>('blank')
  const [failure, setFailure] = useState<StorageFailure>()
  const stored = useRef({ key: blankKey, written: false })
  const current = useRef(recordId)
  useEffect(() => {
    current.current = recordId
  }, [recordId])
  const pending = useRef<{ record: UserRecord; key: string }>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const writing = useRef({ id: recordId, done: Promise.resolve(true) })
  /** Writes the pending draft now; settles true once the last write is in the browser, false when it was refused. */
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const p = pending.current
    pending.current = undefined
    // another record's refused write is not this one's
    if (!p)
      return writing.current.id === current.current ? writing.current.done : Promise.resolve(true)
    const done = putRecords([p.record]).then(
      () => {
        if (current.current !== p.record.id) return true
        stored.current = { key: p.key, written: true }
        setKept('saved')
        void requestPersistentStorage()
        return true
      },
      (e: unknown) => {
        if (current.current !== p.record.id) return false
        setFailure(storageFailure(e))
        setKept('failed')
        return false
      },
    )
    writing.current = { id: p.record.id, done }
    return done
  }, [])
  /** Forgets the unwritten draft: a record opened over it has the same id and is the one to keep. */
  const drop = useCallback(() => {
    clearTimeout(timer.current)
    pending.current = undefined
  }, [])
  useEffect(() => {
    if (key === stored.current.key) {
      pending.current = undefined
      setKept(stored.current.written ? 'saved' : 'blank')
      return
    }
    setKept('saving')
    pending.current = {
      key,
      record: {
        kind,
        id: recordId,
        name: name.trim().slice(0, 200) || fallbackName,
        saved: new Date().toISOString(),
        data,
      } as UserRecord,
    }
    timer.current = setTimeout(flush, 400)
    return () => clearTimeout(timer.current)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the name and the data
  }, [key, recordId])
  useEffect(() => {
    // a write begun in pagehide can be aborted with the page: hidden comes while it is still live
    const hidden = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])
  return { kept, failure, flush, drop, stored }
}
