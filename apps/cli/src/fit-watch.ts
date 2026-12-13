import { type MessagePort, parentPort, Worker, workerData } from 'node:worker_threads'
import { stopped, wake } from './fit-threads.ts'

const { spec, signal, worker }: { spec: string; signal: Int32Array; worker: string } = workerData

// the main thread sees no worker event while it blocks, and a thread that runs out of heap runs no exit hook, so its parent reports its end
parentPort?.on('message', (port: MessagePort) => {
  const thread = new Worker(new URL(worker), { workerData: { spec, port, signal }, transferList: [port] })
  // its exit follows and stops the run
  thread.on('error', () => undefined)
  thread.on('exit', () => {
    Atomics.store(signal, stopped, 1)
    wake(signal)
  })
})
