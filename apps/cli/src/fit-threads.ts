import { availableParallelism } from 'node:os'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serialize } from 'node:v8'
import { MessageChannel, type MessagePort, receiveMessageOnPort, Worker } from 'node:worker_threads'
import { DataError, type ExpectedError, NoInputError, Refusal, UsageError } from './errors.ts'
import type { FitBatch, FitTask, FitThreads, Fitted, NotFitted } from './fit.ts'

/** What a fit thread posts for a task: its fit, or the error it ended with, an `ExpectedError` as its kind, message and details. */
export type Reply = { batch: number; index: number } & (
  | { fit: Fitted | NotFitted }
  | { error: unknown }
  | { expected: { kind: ExpectedError['kind']; message: string; details: ExpectedError['details'] } }
)

/** What a fit thread is sent: the batch it fits next, serialized once for all threads, or a task of it. */
export type Request = { batch: number; context: Uint8Array } | { batch: number; index: number; task: FitTask }

/** The slots of the signal the threads share with the main thread: replies posted, and threads stopped. */
export const posted = 0
export const stopped = 1

const expectedKinds = { usage: UsageError, data: DataError, 'no-input': NoInputError, refused: Refusal }

type Thread = { worker: Worker; port: MessagePort }

/** The fit threads of one model, started as batches need them, and the signal they post to. */
type Pool = { threads: Thread[]; signal: Int32Array }

const pools = new Map<string, Pool>()
let batches = 0

/** This module's sibling `fit-worker`, `.ts` under the tests and `.js` once built. */
const workerFile = new URL(`./fit-worker${extname(fileURLToPath(import.meta.url))}`, import.meta.url)

function start(spec: string, signal: Int32Array): Thread {
  const { port1, port2 } = new MessageChannel()
  const worker = new Worker(workerFile, { workerData: { spec, port: port2, signal }, transferList: [port2] })
  // idle threads do not keep a finished run alive
  worker.unref()
  return { worker, port: port1 }
}

/** Ends the threads of `spec` after one of them stopped, so the next batch starts new ones. */
function drop(spec: string, pool: Pool) {
  pools.delete(spec)
  for (const t of pool.threads) void t.worker.terminate()
}

/** The error `reply` carries as the main thread throws it. */
function errorOf(reply: Reply) {
  if ('expected' in reply) {
    const { kind, message, details } = reply.expected
    return new expectedKinds[kind](message, details)
  }
  return 'error' in reply ? reply.error : new Error('a fit thread replied without a fit')
}

/** The threads of `spec` (`m3` or a module path), at least `wanted` of them. */
function poolOf(spec: string, wanted: number) {
  const pool = pools.get(spec) ?? { threads: [], signal: new Int32Array(new SharedArrayBuffer(8)) }
  pools.set(spec, pool)
  while (pool.threads.length < wanted) pool.threads.push(start(spec, pool.signal))
  return pool
}

function send(port: MessagePort, request: Request) {
  port.postMessage(request)
}

/** A batch on its threads: its id, its tasks, their fits so far and the next task to give. */
type Run = { id: number; tasks: readonly FitTask[]; fits: (Fitted | NotFitted)[]; next: number; done: number }

function give(run: Run, t: Thread) {
  const task = run.tasks[run.next]
  if (task) send(t.port, { batch: run.id, index: run.next++, task })
}

/** Takes the replies `t` has posted, gives it the next task for each, and whether one was of `run`. */
function collect(run: Run, t: Thread) {
  let taken = false
  for (let m = receiveMessageOnPort(t.port); m; m = receiveMessageOnPort(t.port)) {
    const reply: Reply = m.message
    // a reply to a batch an error ended is stale
    if (reply.batch !== run.id) continue
    if (!('fit' in reply)) throw errorOf(reply)
    run.fits[reply.index] = reply.fit
    run.done++
    taken = true
    give(run, t)
  }
  return taken
}

/** Fits `tasks` on up to one thread per core that loads the model `spec` itself; blocks until all are back, as the fit is synchronous. */
function runOn(spec: string, batch: FitBatch, tasks: readonly FitTask[]) {
  const wanted = Math.min(tasks.length, availableParallelism())
  const pool = poolOf(spec, wanted)
  const threads = pool.threads.slice(0, wanted)
  const run: Run = { id: ++batches, tasks, fits: [], next: 0, done: 0 }
  const context = serialize(batch)
  for (const t of threads) {
    send(t.port, { batch: run.id, context })
    give(run, t)
  }
  while (run.done < tasks.length) {
    const seen = Atomics.load(pool.signal, posted)
    // every thread's replies are taken before the next wait
    if (threads.map((t) => collect(run, t)).includes(true)) continue
    if (Atomics.load(pool.signal, stopped) !== 0) {
      drop(spec, pool)
      throw new Error('a fit thread stopped before its powder was fitted')
    }
    Atomics.wait(pool.signal, posted, seen)
  }
  return run.fits
}

/** The {@link FitThreads} of the model `spec`, as `loadModel` reads it. */
export const fitThreads =
  (spec: string): FitThreads =>
  (batch, tasks) =>
    runOn(spec, batch, tasks)
