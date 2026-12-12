// A worker thread of harness.mts: reads the rows and records once, then scores each job it is sent
import { parentPort, workerData } from 'node:worker_threads'
import { DataError } from '../src/errors.ts'
import { loadModel, type Model } from '../src/model.ts'
import { loadRecords } from '../src/records.ts'
import { readRows } from '../src/rows.ts'
import { type Job, type JobResult, scoreSource } from './harness.mts'

const data: { rows: string; records: string[] } = workerData
const { rows } = readRows(data.rows)
const records = loadRecords(data.records)
const models = new Map<string, Model>()

parentPort?.on('message', async ({ model, source }: Job) => {
  const loaded = models.get(model) ?? (await loadModel(model))
  models.set(model, loaded)
  let result: JobResult
  try {
    result = scoreSource(rows, records, loaded.interior, source)
  } catch (error) {
    // a model that throws is the variant's fault; its message may name a row, so it is not passed on
    if (!(error instanceof DataError)) throw error
    result = { failed: true }
  }
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker thread, not a window: no origin
  parentPort?.postMessage(result)
})
