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
export type Reply = Address &
  (
    | { fit: Fitted | NotFitted }
    | { error: unknown }
    | { expected: { kind: ExpectedError['kind']; message: string; details: ExpectedError['details'] } }
  )

/** What a fit thread is sent: a batch of a run, serialized once for all threads, before its first task of it, or a task. */
export type Request = { run: number; batch: number; context: Uint8Array } | Address

/** The slots of the signal the threads share with the main thread: replies posted, and threads stopped. */
const posted = 0
export const stopped = 1

/** Wakes the main thread, which blocks until a reply or a stop. */
export function wake(signal: Int32Array) {
  Atomics.add(signal, posted, 1)
  Atomics.notify(signal, posted)
}

const expectedKinds = { usage: UsageError, data: DataError, 'no-input': NoInputError, refused: Refusal }

/** The fit threads of one model, started as batches need them by their watcher, the ports they reply on, and the signal they post to. */
type Pool = { watcher: Worker; threads: MessagePort[]; signal: Int32Array }

const pools = new Map<string, Pool>()
let runs = 0

/** This module's sibling `name`, `.ts` under the tests and `.js` once built. */
const sibling = (name: string) => new URL(`./${name}${extname(fileURLToPath(import.meta.url))}`, import.meta.url)

/** A new fit thread of `pool`, started by its watcher, and the port it replies on. */
function start(pool: Pool) {
  const { port1, port2 } = new MessageChannel()
  pool.watcher.postMessage(port2, [port2])
  return port1
}

/** Ends the threads of `spec` after one of them stopped, so the next batch starts new ones; they end with their watcher. */
function drop(spec: string, pool: Pool) {
  pools.delete(spec)
  void pool.watcher.terminate()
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
  let pool = pools.get(spec)
  if (!pool) {
    const signal = new Int32Array(new SharedArrayBuffer(8))
    const workerData = { spec, signal, worker: sibling('fit-worker').href }
    pool = { watcher: new Worker(sibling('fit-watch'), { workerData }), threads: [], signal }
    // idle threads do not keep a finished run alive
    pool.watcher.unref()
    pools.set(spec, pool)
  }
  while (pool.threads.length < wanted) pool.threads.push(start(pool))
  return pool
}

function send(port: MessagePort, request: Request) {
  port.postMessage(request)
}

/** The batches of one call on their threads: the tasks in order, the next to give, the replies so far, the fits, the batch of the next task serialized once, the batch each thread has, and the first failure in task order. */
type Run = {
  id: number
  batches: readonly FitBatch[]
  order: readonly (readonly [batch: number, index: number])[]
  next: number
  done: number
  fits: (Fitted | NotFitted)[][]
  context?: { batch: number; bytes: Uint8Array }
  sent: Map<MessagePort, number>
  failed?: { at: number; error: unknown }
}

/** Gives `t` the next task, before it the context of its batch where `t` has another; the tasks go out in batch order, so a thread never needs an earlier batch again. */
function give(run: Run, t: MessagePort) {
  const [batch, index] = run.order[run.next] ?? []
  if (run.failed || batch === undefined || index === undefined) return
  run.next++
  if (run.sent.get(t) !== batch) {
    if (run.context?.batch !== batch) run.context = { batch, bytes: serialize(nth(run.batches, batch)) }
    send(t, { run: run.id, batch, context: run.context.bytes })
    run.sent.set(t, batch)
  }
  send(t, { run: run.id, batch, index })
}

/** Takes the replies `t` has posted, gives it the next task for each, and whether one was of `run`; a failure stops the giving and is kept where it comes first in task order. */
function collect(run: Run, t: MessagePort) {
  let taken = false
  for (let m = receiveMessageOnPort(t); m; m = receiveMessageOnPort(t)) {
    const reply: Reply = m.message
    // a reply to an earlier run that threw before its tasks were back is stale
    if (reply.run !== run.id) continue
    run.done++
    taken = true
    if ('fit' in reply) nth(run.fits, reply.batch)[reply.index] = reply.fit
    else {
      const at = run.order.findIndex(([b, i]) => b === reply.batch && i === reply.index)
      if (!run.failed || at < run.failed.at) run.failed = { at, error: errorOf(reply) }
    }
    give(run, t)
  }
  return taken
}

/** Fits the tasks of `batches` on up to one thread per core that loads the model `spec` itself; blocks until all are back, as the fit is synchronous. A failing task fails the run with the error one thread would meet first, once the tasks given before it are back. */
function runOn(spec: string, batches: readonly FitBatch[]) {
  const order = batches.flatMap((b, batch) => b.tasks.map((_, index) => [batch, index] as const))
  const wanted = Math.min(order.length, availableParallelism())
  const pool = poolOf(spec, wanted)
  const threads = pool.threads.slice(0, wanted)
  const run: Run = { id: ++runs, batches, order, next: 0, done: 0, fits: batches.map(() => []), sent: new Map() }
  for (const t of threads) give(run, t)
  while (run.done < (run.failed ? run.next : order.length)) {
    const seen = Atomics.load(pool.signal, posted)
    // every thread's replies are taken before the next wait
    if (threads.map((t) => collect(run, t)).includes(true)) continue
    if (Atomics.load(pool.signal, stopped) !== 0) {
      drop(spec, pool)
      throw new Error('a fit thread stopped before its powder was fitted')
    }
    Atomics.wait(pool.signal, posted, seen)
  }
  if (run.failed) throw run.failed.error
  return run.fits
}

/** The {@link FitThreads} of the model `spec`, as `loadModel` reads it. */
export const fitThreads =
  (spec: string): FitThreads =>
  (batches) =>
    runOn(spec, batches)
