/** Web Worker of the Import entry: reads tables, builds and plans their records and writes them, `importWorker`. */

import type { UserRecord } from '@rangefoundry/schema'
import { putRecords, storedRecords } from '@/platform/user-store.ts'
import { importWorker } from './import-entry.ts'
import { storageMessageOf } from './storage-failure-text.ts'

/** A full or unavailable store reaches the page as its kind's message, which the page words in its language. */
const put = (records: UserRecord[]) =>
  putRecords(records).catch((e: unknown) => {
    const m = storageMessageOf(e)
    throw m ? new Error(m) : e
  })

const answer = importWorker({ records: storedRecords, put }, (r) => self.postMessage(r))

self.onmessage = (e: MessageEvent) => void answer(e.data)
