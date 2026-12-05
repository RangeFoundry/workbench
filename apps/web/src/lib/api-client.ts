/** Requests of the Powders tab through `apiFetch`: powder records and summaries, runs. */

import type { Powder } from '@rangefoundry/schema'
import { anySignal } from './any-signal.ts'
import { apiFetch, fetchRecord } from './api-fetch.ts'
import type { ErrorBody, InteriorResponse, PowderSummary } from './api-types.ts'

/** A request that has not answered after this many ms counts as failed (a ladder answers within 15 s, `ladderBudgetMs` of the API). */
export const requestTimeout = 20_000

const records = new Map<string, Powder>()

/** Kept for the session; undefined on 404, a throw for any other refusal. */
export async function fetchPowder(id: string, signal?: AbortSignal): Promise<Powder | undefined> {
  const known = records.get(id)
  if (known) return known
  const record = await fetchRecord<Powder>('powders', id, signal)
  if (record) records.set(id, record)
  return record
}

/** Every powder summary, in pages of 200 (the API cap). */
export async function fetchPowderList(signal: AbortSignal): Promise<PowderSummary[]> {
  const items: PowderSummary[] = []
  for (let page = 0; page < 50; page++) {
    const res = await apiFetch(`powders?limit=200&offset=${page * 200}`, { signal })
    if (!res.ok) throw new Error(`Error ${res.status}.`)
    const json = (await res.json()) as { total: number; items: PowderSummary[] }
    items.push(...json.items)
    if (items.length >= json.total || json.items.length === 0) break
  }
  return items
}

/** The answer, the reason there is none (`refusal`: the body of a 422), or undefined after an abort. */
type Posted<T> = { answer: T } | { reason: string; refusal?: ErrorBody | undefined } | undefined

/** Any refusal ends the powder's row. Undefined once `signal` aborted. */
export async function postJson<T>(
  path: string,
  body: object,
  signal: AbortSignal,
): Promise<Posted<T>> {
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: anySignal([signal, AbortSignal.timeout(requestTimeout)]),
    })
    const json = (await res.json().catch(() => undefined)) as (T & ErrorBody) | undefined
    // a body cut by the abort is no answer
    if (signal.aborted) return undefined
    if (res.ok && json) return { answer: json }
    if (res.status === 503 && json?.reason === 'timeout')
      return { reason: 'The run passed the time limit.' }
    return {
      reason: json?.message ?? `Error ${res.status}.`,
      ...(res.status === 422 && json && { refusal: json }),
    }
  } catch {
    if (signal.aborted) return undefined
    return {
      reason: 'A data file did not load or the computation failed. Check the connection and retry.',
    }
  }
}

/** One `POST /interior` run: the answer without its points, or the reason it gave none. */
export async function postInteriorRun(
  body: object,
  signal: AbortSignal,
): Promise<
  { answer: InteriorResponse } | { reason: string; refusal?: ErrorBody | undefined } | undefined
> {
  const run = await postJson<InteriorResponse>('interior', body, signal)
  return run && 'answer' in run
    ? { answer: { ...run.answer, result: { ...run.answer.result, points: [] } } }
    : run
}
