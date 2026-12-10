import { useLingui } from '@lingui/react'
import { type Load, parseRef, savedLoad, userRecord } from '@rangefoundry/schema'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { putRecords, requestPersistentStorage, storedRecord } from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import type { LinguiSay } from '../i18n/translate.ts'
import { fetchRecord } from '../lib/api-fetch.ts'
import { errorText } from '../lib/error-text.ts'
import { savedSteps, stepText } from '../lib/ladder-records.ts'
import { type ClosedDraftTab, closedDraftTabs, removeDraftTab } from '../lib/load-draft.ts'
import { newId } from '../lib/new-id.ts'
import { type ComponentKind, componentRefs, typedRounds } from '../lib/range-entry.ts'
import {
  addDayRounds,
  changeRecords,
  type RangeLoad,
  type RoundOffer,
  rangeDays,
  rangeLoads,
  roundOfferOf,
  withRecords,
} from '../lib/range-loads.ts'
import { storeErrorText } from '../lib/storage-failure-text.ts'
import { sayError } from '../lib/worded-error.ts'
import { confirmDialog } from './confirm.tsx'
import { useUnits } from './units-settings.tsx'
import type { EntryStep, RecordsChange } from './workbench-range.tsx'

const subscribe = (notify: () => void) => {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => {
    window.removeEventListener('online', notify)
    window.removeEventListener('offline', notify)
  }
}

/** Whether the browser reports a network; true while hydrating. */
export const useOnline = () =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  )

/** A browser record from the store, a catalogue record from the API; none for a reference that cannot be read (offline, or deleted). */
async function componentNames(load: Load) {
  const names = new Map<string, string>()
  // each record read once, so the manufacturer of two components too
  const reads = new Map<string, ReturnType<typeof namedRecord>>()
  const read = (kind: string, ref: string | undefined) => {
    const key = `${kind} ${ref}`
    const next = reads.get(key) ?? namedRecord(kind, ref).catch(() => undefined)
    reads.set(key, next)
    return next
  }
  await Promise.all(
    componentRefs(load).map(async ([kind, ref]) => {
      const record = await read(kind, ref)
      if (typeof record?.name !== 'string') return
      // a bullet, powder or primer record names its product only ("2015"): its manufacturer first
      const maker =
        kind === 'bullets' || kind === 'powders' || kind === 'primers'
          ? (await read('manufacturers', manufacturerRef(record.manufacturer)))?.name
          : undefined
      const name = typeof maker === 'string' && !record.name.startsWith(maker) ? `${maker} ${record.name}` : record.name
      names.set(`${kind} ${ref}`, name)
    }),
  )
  return (kind: ComponentKind, ref: string) => names.get(`${kind} ${ref}`)
}

/** A catalogue manufacturer id or a reference as a reference, undefined for anything else. */
const manufacturerRef = (m: unknown) => (typeof m !== 'string' ? undefined : parseRef(m) ? m : `catalogue:${m}`)

/** The record a reference names, from this browser's store or the API; undefined when it cannot be read. */
async function namedRecord(
  kind: string,
  ref: string | undefined,
): Promise<{ name?: unknown; manufacturer?: unknown } | undefined> {
  const target = ref ? parseRef(ref) : undefined
  if (!target) return undefined
  if (target.scope === 'user') {
    const r = await storedRecord(target.id).catch(() => undefined)
    const data = r?.data as { manufacturer?: unknown } | undefined
    return r && { name: r.name, manufacturer: data?.manufacturer }
  }
  return fetchRecord<{ name?: unknown; manufacturer?: unknown }>(kind, target.id).catch(() => undefined)
}

/** The step a load opens on: the middle one of a ladder around its charge, else the first. */
const mainStep = (load: Load, steps: number) =>
  load.analysis?.ladder?.direction === 'around' ? Math.floor((steps - 1) / 2) : 0

/** The page's address with `key` set, without a reload. */
function setParam(key: string, value: string | undefined) {
  const url = new URL(window.location.href)
  if (value === undefined) url.searchParams.delete(key)
  else url.searchParams.set(key, value)
  window.history.replaceState(window.history.state, '', url)
}

/** Range mode: the step records (`Load.ladderRecords`) of this browser's loads, the workbench's unsaved one too, entered where the workbench reads them. */
export function useRangeMode() {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { system } = useUnits()
  const [loads, setLoads] = useState<RangeLoad[]>()
  /** The unsaved loads of closed workbench tabs. */
  const [loadDrafts, setLoadDrafts] = useState<ClosedDraftTab[]>([])
  const opening = useRef(false)
  const listDrafts = () => closedDraftTabs().then(setLoadDrafts, () => setLoadDrafts([]))
  const [failure, setFailure] = useState<string>()
  const [value, setValue] = useState<string>()
  const [selected, setSelected] = useState(0)
  // worded where shown, so a language switch rewords them
  const [problem, setProblem] = useState<{ say: LinguiSay }>()
  const [saved, setSaved] = useState<{ say: LinguiSay }>()
  const [saving, setSaving] = useState(false)
  /** The writes in the order typed: each reads what the one before it wrote. */
  const writes = useRef<Promise<unknown>>(Promise.resolve())
  /** The changes typed but not written yet, shown on top of what a write gives back. */
  const queued = useRef<{ value: string; f: Parameters<RecordsChange>[0] }[]>([])
  const [roundOffer, setRoundOffer] = useState<RoundOffer>()
  const [rounds, setRounds] = useState('')
  const roundsTyped = typedRounds(rounds)
  const prefilled = useRef('')

  function choose(next: string | undefined, step?: number, list = loads) {
    const l = list?.find((x) => x.value === next)
    setValue(l?.value)
    const n = l ? savedSteps(l.data).length : 0
    const asked = step !== undefined && step >= 0 && step < n
    setSelected(l && !asked ? mainStep(l.data, n) : (step ?? 0))
    setProblem(undefined)
    setSaved(undefined)
    setParam('load', l?.value)
    setParam('step', asked ? String(step + 1) : undefined)
  }

  useEffect(() => {
    rangeLoads()
      .then(({ loads: list, shown }) => {
        setLoads(list)
        const query = new URLSearchParams(window.location.search)
        const asked = query.get('load') ?? shown
        const first = list.find((l) => l.value === asked) ?? (list.length === 1 ? list[0] : undefined)
        const step = Number(query.get('step')) - 1
        if (first) choose(first.value, Number.isInteger(step) ? step : undefined, list)
      })
      .catch((e: unknown) => setFailure(errorText(e)))
    void listDrafts()
  }, [])

  /** Saves a draft's load as a new browser load, never over a saved one, takes it out of the draft and chooses it. */
  async function openDraft(d: ClosedDraftTab) {
    // a second tap while the first writes would find the draft taken
    if (opening.current) return
    opening.current = true
    try {
      await saveDraft(d)
    } finally {
      opening.current = false
    }
  }

  async function saveDraft(d: ClosedDraftTab) {
    setFailure(undefined)
    const data = savedLoad.safeParse(d.tab.data)
    if (!data.success)
      return setFailure(
        t('{name} has no cartridge yet: choose it in the workbench, which opens this draft.', {
          name: d.tab.name,
        }),
      )
    const record = {
      kind: 'load' as const,
      id: newId(),
      name: d.tab.name,
      saved: new Date().toISOString(),
      data: data.data,
    }
    // a record the store would keep as invalid (a name over the limit) leaves the draft as it is
    if (!userRecord.safeParse(record).success)
      return setFailure(
        t('{name} cannot be saved here: the workbench opens this draft and says why.', {
          name: d.tab.name,
        }),
      )
    const copy = { done: false }
    try {
      // a draft changed or taken by a workbench tab before the copy is neither copied nor removed
      const removed = await removeDraftTab(d, async () => {
        await putRecords([record])
        copy.done = true
      })
      if (!copy.done) {
        setFailure(t('The draft changed meanwhile and was not opened.'))
        return await listDrafts()
      }
      if (!removed) setFailure(t('Saved as a copy; the draft changed meanwhile and stays.'))
    } catch (e) {
      if (!copy.done)
        return setFailure(
          t('Not saved in this browser: {error} The draft stays; the workbench opens it.', {
            error: storeErrorText(e, t),
          }),
        )
      setFailure(
        t('Saved; the draft could not be removed and stays: {error}', {
          error: storeErrorText(e, t),
        }),
      )
    }
    const added: RangeLoad = { value: record.id, name: record.name, data: record.data, id: record.id, draft: undefined }
    setLoads((ls) => [...(ls ?? []), added])
    choose(added.value, undefined, [added])
    await listDrafts()
  }

  /** Deletes a draft's load once the user confirmed. */
  async function deleteDraft(d: ClosedDraftTab) {
    setFailure(undefined)
    const sure = await confirmDialog({
      title: t('Delete the draft {name}? Its unsaved changes are lost.', { name: d.tab.name }),
      confirmLabel: t('Delete'),
      danger: true,
    })
    if (!sure) return
    if (!(await removeDraftTab(d).catch(() => false))) setFailure(t('The draft changed meanwhile and was not deleted.'))
    await listDrafts()
  }

  const load = loads?.find((l) => l.value === value)
  const steps: EntryStep[] = load ? savedSteps(load.data).map((key) => ({ key, name: stepText(key, system) })) : []

  // the names of the chosen load's cartridge, bullet, powder and primer, once read
  const [nameOf, setNameOf] = useState<(kind: ComponentKind, ref: string) => string | undefined>()
  const loadData = load?.data
  useEffect(() => {
    setNameOf(undefined)
    if (!loadData) return
    let current = true
    componentNames(loadData).then(
      (f) => current && setNameOf(() => f),
      () => current && setNameOf(() => () => undefined),
    )
    return () => {
      current = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the components, not the records
  }, [value, loadData && JSON.stringify(componentRefs(loadData))])

  // the round count offer, read again after each write
  useEffect(() => {
    setRoundOffer(undefined)
    if (!load || saving) return
    let current = true
    roundOfferOf(load)
      .then((offer) => {
        if (!current) return
        setRoundOffer(offer)
        // another day or a new shot prefills the field again
        const key = offer ? `${offer.day}:${offer.shots}` : ''
        if (offer && key !== prefilled.current) setRounds(String(offer.shots))
        prefilled.current = key
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [load, saving])

  /** Shows a change of the chosen load's step records at once and writes it where the workbench reads them, one write after another; a write shows the load as written with the changes still queued, a failed one says why and shows what is stored. */
  const setRecords: RecordsChange = (f) => {
    if (!load) return
    void requestPersistentStorage()
    setProblem(undefined)
    const at = load
    const entry = { value: at.value, f }
    queued.current.push(entry)
    setLoads((ls) => ls?.map((l) => (l.value === at.value ? { ...l, data: withRecords(l.data, f) } : l)))
    writes.current = writes.current
      .then(() =>
        changeRecords(at, f).finally(() => {
          queued.current = queued.current.filter((q) => q !== entry)
        }),
      )
      .then(
        (written) => {
          const later = queued.current.filter((q) => q.value === at.value)
          const data = later.reduce((d, q) => withRecords(d, q.f), written)
          setLoads((ls) => ls?.map((l) => (l.value === at.value ? { ...l, data } : l)))
        },
        async (e: unknown) => {
          const reason = sayError(e)
          setProblem({ say: (t, i18n) => t('Not saved in this browser: {reason}', { reason: reason(t, i18n) }) })
          const { loads: stored } = await rangeLoads()
          setLoads(stored)
        },
      )
      .catch(() => {})
  }

  /** Adds the typed rounds to the firearm's count, unless the count changed since the offer. */
  async function addRounds() {
    const offer = roundOffer
    if (!offer || saving) return
    const n = roundsTyped
    if (n === undefined) return setProblem({ say: (t) => t('Enter a whole number of rounds, 1 or more.') })
    setSaving(true)
    setProblem(undefined)
    try {
      const count = await addDayRounds(offer, n)
      setSaved({
        say: (t) =>
          count !== undefined
            ? t('Round count of {name}: {count}.', { name: offer.name, count })
            : t('The round count of {name} changed meanwhile and stays as it is; check the offer again.', {
                name: offer.name,
              }),
      })
    } catch (e) {
      setProblem({ say: sayError(e) })
    } finally {
      setSaving(false)
    }
  }

  return {
    system,
    loads,
    loadDrafts,
    openDraft,
    deleteDraft,
    failure,
    load,
    nameOf,
    choose: (next: string | undefined, step?: number) => choose(next, step),
    steps,
    selected,
    select: (i: number) => {
      setSelected(i)
      setParam('step', String(i + 1))
    },
    records: load?.data.ladderRecords ?? [],
    setRecords,
    days: loads ? rangeDays(loads) : [],
    problem: problem?.say(t, i18n),
    saved: saved?.say(t, i18n) ?? '',
    saving,
    roundOffer,
    rounds,
    roundsTyped,
    setRounds,
    addRounds,
  }
}
