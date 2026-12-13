import { deserialize } from 'node:v8'
import { type MessagePort, workerData } from 'node:worker_threads'
import { ExpectedError } from './errors.ts'
import { type FitBatch, fitTask } from './fit.ts'
import { posted, type Reply, type Request, stopped } from './fit-threads.ts'
import { loadModel } from './model.ts'

const { spec, port, signal }: { spec: string; port: MessagePort; signal: Int32Array } = workerData

/** Wakes the main thread, which blocks until a reply or a stop. */
function wake() {
  Atomics.add(signal, posted, 1)
  Atomics.notify(signal, posted)
}

function reply(message: Reply) {
  port.postMessage(message)
  wake()
}

// on an uncaught throw too, so the main thread does not wait for a thread that is gone; a heap exhaustion ends the thread without it
process.on('exit', () => {
  Atomics.store(signal, stopped, 1)
  wake()
})

const model = loadModel(spec)
// a model that does not load is the reply to each task
model.catch(() => undefined)
/** The batch the thread fits, the one of its last context; the main thread sends a new one before the first task of another batch. */
let current: { run: number; batch: number; context: FitBatch } | undefined

port.on('message', async (request: Request) => {
  if ('context' in request) {
    current = { run: request.run, batch: request.batch, context: deserialize(request.context) }
    return
  }
  const { run, batch, index } = request
  try {
    const { interior } = await model
    const task = current?.run === run && current.batch === batch ? current.context.tasks[index] : undefined
    if (!current || !task) throw new Error(`no task ${index} of the fit batch ${batch}`)
    reply({ run, batch, index, fit: fitTask(task, current.context, interior) })
  } catch (error) {
    if (error instanceof ExpectedError)
      reply({ run, batch, index, expected: { kind: error.kind, message: error.message, details: error.details } })
    else reply({ run, batch, index, error })
  }
})
