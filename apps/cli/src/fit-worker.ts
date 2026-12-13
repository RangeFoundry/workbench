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

// on an uncaught throw too, so the main thread does not wait for a thread that is gone
process.on('exit', () => {
  Atomics.store(signal, stopped, 1)
  wake()
})

const model = loadModel(spec)
// a model that does not load is the reply to each task
model.catch(() => undefined)
/** The batches of the run the thread fits, by their index in it. */
let current: { run: number; batches: Map<number, FitBatch> } = { run: 0, batches: new Map() }

port.on('message', async (request: Request) => {
  if ('context' in request) {
    if (current.run !== request.run) current = { run: request.run, batches: new Map() }
    current.batches.set(request.batch, deserialize(request.context))
    return
  }
  const { run, batch, index } = request
  try {
    const { interior } = await model
    const context = current.run === run ? current.batches.get(batch) : undefined
    const task = context?.tasks[index]
    if (!context || !task) throw new Error(`no task ${index} of the fit batch ${batch}`)
    reply({ run, batch, index, fit: fitTask(task, context, interior) })
  } catch (error) {
    if (error instanceof ExpectedError)
      reply({ run, batch, index, expected: { kind: error.kind, message: error.message, details: error.details } })
    else reply({ run, batch, index, error })
  }
})
