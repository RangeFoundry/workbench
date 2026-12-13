import { availableParallelism } from 'node:os'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serialize } from 'node:v8'
import { MessageChannel, type MessagePort, receiveMessageOnPort, Worker } from 'node:worker_threads'
import { nth } from '@rangefoundry/statistics'
import { DataError, type ExpectedError, NoInputError, Refusal, UsageError } from './errors.ts'
import type { FitBatch, FitThreads, Fitted, NotFitted } from './fit.ts'

/** A task of a run: its run, its batch and its index in the batch. */
type Address = { run: number; batch: number; index: number }

/** What a fit thread posts for a task: its fit, or the error it ended with, an `ExpectedError` as its kind, message and details. */
export type Reply = Address & (
  | { fit: Fitted | NotFitted }
  | { error: unknown }
  | { expected: { kind: ExpectedError['kind']; message: string; details: ExpectedError['details'] } }
)

/** What a fit thread is sent: a batch of a run, serialized once for all threads, before its first task of it, or a task. */
export type Request = { run: number; batch: number; context: Uint8Array } | Address

/** The slots of the signal the threads share with the main thread: replies posted, and threads stopped. */
export const posted = 0
export const stopped = 1

const expectedKinds = { usage: UsageError, data: DataError, 'no-input': NoInputError, refused: Refusal }

type Thread = { worker: Worker; port: MessagePort }

/** The fit threads of one model, started as batches need them, and the signal they post to. */
type Pool = { threads: Thread[]; signal: Int32Array }

const pools = new Map<string, Pool>()
let runs = 0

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

/** The batches of one call on their threads: the tasks in order, the next to give, the fits so far, each batch serialized once and the batches each thread has. */
type Run = {
  id: number
  batches: readonly FitBatch[]
  order: readonly (readonly [batch: number, index: number])[]
  next: number
  done: number
  fits: (Fitted | NotFitted)[][]
  contexts: Uint8Array[]
  sent: Map<Thread, Set<number>>
}

function give(run: Run, t: Thread) {
  const [batch, index] = run.order[run.next] ?? []
  if (batch === undefined || index === undefined) return
  run.next++
  const has = run.sent.get(t) ?? new Set()
  run.sent.set(t, has)
  if (!has.has(batch)) {
    run.contexts[batch] ??= serialize(nth(run.batches, batch))
    send(t.port, { run: run.id, batch, context: nth(run.contexts, batch) })
    has.add(batch)
  }
  send(t.port, { run: run.id, batch, index })
}

/** Takes the replies `t` has posted, gives it the next task for each, and whether one was of `run`. */
function collect(run: Run, t: Thread) {
  let taken = false
  for (let m = receiveMessageOnPort(t.port); m; m = receiveMessageOnPort(t.port)) {
    const reply: Reply = m.message
    // a reply to a run an error ended is stale
    if (reply.run !== run.id) continue
    if (!('fit' in reply)) throw errorOf(reply)
    nth(run.fits, reply.batch)[reply.index] = reply.fit
    run.done++
    taken = true
    give(run, t)
  }
  return taken
}

/** Fits the tasks of `batches` on up to one thread per core that loads the model `spec` itself; blocks until all are back, as the fit is synchronous. */
function runOn(spec: string, batches: readonly FitBatch[]) {
  const order = batches.flatMap((b, batch) => b.tasks.map((_, index) => [batch, index] as const))
  const wanted = Math.min(order.length, availableParallelism())
  const pool = poolOf(spec, wanted)
  const threads = pool.threads.slice(0, wanted)
  const run: Run = {
    id: ++runs,
    batches,
    order,
    next: 0,
    done: 0,
    fits: batches.map(() => []),
    contexts: [],
    sent: new Map(),
  }
  for (const t of threads) give(run, t)
  while (run.done < order.length) {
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
  (batches) =>
    runOn(spec, batches)
