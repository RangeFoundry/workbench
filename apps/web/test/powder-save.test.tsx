import { type Messages, setupI18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { MantineProvider } from '@mantine/core'
import { type ChronographString, interior, powderModelValues } from '@rangefoundry/ballistics'
import { fromSi, type Powder, userRecord } from '@rangefoundry/schema'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { load } from '../../../packages/ballistics/test/powder-load.ts'
import { saveFailures, TuneNotes } from '../src/components/powder-tune.tsx'
import { linguiOf } from '../src/i18n/lingui.ts'
import { dayText, localDay } from '../src/lib/dates.ts'
import { nth } from '../src/lib/nth.ts'
import { fileData, fromFile } from '../src/lib/powder-designer.ts'
import { newerFit, powderDesigns, storedPowderDesign } from '../src/lib/powder-designs.ts'
import type { PowderFitReply } from '../src/lib/powder-fit.ts'
import { answerPowderFit } from '../src/lib/powder-fit-answer.ts'
import { activeFitConfidence, fitMark, loadFitMark } from '../src/lib/powder-record.ts'
import { fittedPowder, maxFitPoints, refitOf } from '../src/lib/powder-save.ts'
import type { TuneString } from '../src/lib/powder-tune.ts'
import { presetUnits } from '../src/lib/units.ts'

/** Rendered under the English Lingui instance the components read. */
const markup = (node: ReactNode) =>
  renderToStaticMarkup(<I18nProvider i18n={linguiOf('en')}>{node}</I18nProvider>)

const strings: TuneString[] = [2.6e-3, 2.65e-3, 2.7e-3, 2.8e-3, 2.9e-3].map((charge, i) => {
  const r = interior({ ...load(), charge })
  if (!r.valid) throw new Error(r.reason)
  const v = r.muzzleVelocity + nth([1.5, -2, 0.5, 1, -1], i)
  return { charge, shots: [v - 3, v, v + 3].map((value) => ({ velocity: { value } })) }
})
const chrono: ChronographString[] = strings.map((s) => ({
  charge: s.charge,
  velocities: s.shots.map((x) => x.velocity.value),
}))

const replies: PowderFitReply[] = []
answerPowderFit({ id: 1, load: load(0.38), strings: chrono }, (r) => replies.push(r))
const [fitted, ranged] = replies
if (fitted?.kind !== 'fit' || ranged?.kind !== 'range') throw new Error('no fit')

const date = new Date('2026-10-28T10:00:00Z')
const id = '0b9f6c1e-6a7d-4e0f-9b1a-2c3d4e5f6a7b'
const session = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const save = (base?: Powder, previous?: string, name = 'My fitted powder') =>
  fittedPowder({
    fit: fitted.fit,
    confidence: ranged.confidence,
    strings,
    base,
    sessions: [session],
    id,
    name,
    date,
    previous,
  })

describe('saving a fit as a user powder', () => {
  const record = save()
  if (!record) throw new Error('no record')

  it('writes a valid powder record whose fit input is the strings of the fit', () => {
    expect(userRecord.parse(record)).toEqual(record)
    const fit = record.data.fit
    expect(record.data.provenanceKind).toBe('fitted')
    expect(fit?.input.map((p) => p.charge.value)).toEqual(
      strings.map((s) => fromSi('mass', s.charge)),
    )
    expect(fit?.input.map((p) => p.shots)).toEqual([3, 3, 3, 3, 3])
    expect(fit?.input.map((p) => p.muzzleVelocity.value)).toEqual(
      chrono.map((s) => s.velocities.reduce((a, x) => a + x, 0) / s.velocities.length),
    )
    expect(fit?.parameters).toEqual(['burnRate'])
    expect(fit?.date).toBe(date.toISOString())
    expect(fit?.confidence).toBe('loose')
    expect(fit?.pressureModelError).toEqual({ bound: 0.381, basis: 'held-out-p90' })
    expect(fit?.sessions).toEqual([`user:${session}`])
  })

  it('stores the fitted values, which the workbench lists as a user powder', () => {
    const [design] = powderDesigns([record])
    const vivacity = nth(fitted.fit.parameters, 0)
    expect(design?.powder.interior?.vivacity).toEqual({
      value: vivacity.value,
      standardUncertainty: vivacity.standardUncertainty,
    })
    expect(design?.powder.interior?.fitted).toEqual(['vivacity'])
    expect(design?.fit).toEqual(record.data.fit)
  })

  it("keeps the base powder's other fields and bore-resistance law, not its identity", () => {
    const resistance = { stress: { value: 10 }, oversize: 0.1, engraving: 0.2 }
    const base = {
      ...nth(powderDesigns([record]), 0).powder,
      id: 'base',
      name: 'Base',
      bulkDensity: { value: 0.95 },
    }
    const withBase = save({
      ...base,
      interior: base.interior && { ...base.interior, resistance, trainingRows: 40 },
    })
    expect(withBase?.data.draft?.bulkDensity).toEqual({ value: 0.95 })
    expect(withBase?.data.draft?.interior?.resistance).toEqual(resistance)
    expect(withBase?.data.draft?.interior?.trainingRows).toBeUndefined()
    expect(withBase?.data.draft).not.toHaveProperty('name')
    expect(userRecord.safeParse(withBase).success).toBe(true)
  })

  it('keeps the fit through a designer save until a fitted value is edited', () => {
    const system = presetUnits('metric-grains')
    const opened = fromFile(record.data, record.name, system)
    expect(fileData(opened).fit).toEqual(record.data.fit)
    const key = 'interior.vivacity.value'
    const edited = {
      ...opened,
      fields: { ...opened.fields, [key]: { text: '0.5', si: 0.5 } },
    }
    expect(fileData(edited).fit).toBeUndefined()
  })
})

describe('a refit of a fitted user powder', () => {
  const old = save(undefined, undefined, 'FP40')
  if (!old) throw new Error('no record')
  const before = structuredClone(old)
  const base = nth(powderDesigns([old]), 0).powder
  const refitId = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f'

  it('saves "<name> (fit 2)" as a new record naming the old one, which stays unchanged', () => {
    const refit = refitOf(base, old.data.fit)
    expect(refit).toEqual({ name: 'FP40 (fit 2)', previous: `user:${id}` })
    const record = fittedPowder({
      fit: fitted.fit,
      confidence: ranged.confidence,
      strings,
      base,
      sessions: [],
      id: refitId,
      name: refit?.name ?? '',
      date,
      previous: refit?.previous,
    })
    expect(userRecord.safeParse(record).success).toBe(true)
    expect(record?.id).not.toBe(old.id)
    expect(record?.name).toBe('FP40 (fit 2)')
    expect(record?.data.fit?.previous).toBe(`user:${id}`)
    expect(old).toEqual(before)
    expect(old.data.fit).not.toHaveProperty('previous')
  })

  it('counts on from the name of a refit, in the language shown', () => {
    expect(refitOf({ ...base, name: 'FP40 (fit 2)' }, old.data.fit)?.name).toBe('FP40 (fit 3)')
    const german = setupI18n({
      locale: 'de',
      messages: { de: { 'powderSave.nameFit': [['name'], ' (Fit ', ['n'], ')'] } as Messages },
    })
    expect(refitOf({ ...base, name: 'FP40 (Fit 3)' }, old.data.fit, german)?.name).toBe(
      'FP40 (Fit 4)',
    )
  })

  it('has every English text of a refit without the tuning screen', () => {
    const missing: string[] = []
    const stop = linguiOf('en').on('missing', ({ id }) => missing.push(id))
    refitOf(base, old.data.fit)
    stop()
    expect(missing).toEqual([])
  })

  it('is no refit for a catalogue powder or a user powder saved without a fit', () => {
    expect(refitOf({ ...base, id: 'catalogue-powder' }, old.data.fit)).toBeUndefined()
    expect(refitOf(base, undefined)).toBeUndefined()
    expect(refitOf(undefined, old.data.fit)).toBeUndefined()
  })
})

describe("the newer fit of a load's powder", () => {
  const ids = ['a', 'b', 'c', 'd'].map((x) => `${x.repeat(8)}-6a7d-4e0f-9b1a-2c3d4e5f6a7b`)
  /** A chain of refits a <- b <- c <- d, one day apart. */
  const chain = ids.map((x, i) => {
    const r = fittedPowder({
      fit: fitted.fit,
      confidence: ranged.confidence,
      strings,
      sessions: [],
      id: x,
      name: i ? `FP40 (fit ${i + 1})` : 'FP40',
      date: new Date(date.getTime() + i * 86_400_000),
      previous: i ? `user:${nth(ids, i - 1)}` : undefined,
    })
    if (!r) throw new Error('no record')
    return r
  })
  const [a, b, c, d] = ids as [string, string, string, string]
  const designs = powderDesigns(chain)

  it('finds the newest record of the chain from any older one', () => {
    expect(newerFit(designs, a)?.id).toBe(d)
    expect(newerFit(designs, c)?.id).toBe(d)
  })

  it('finds none for the newest record or a powder never refitted', () => {
    expect(newerFit(designs, d)).toBeUndefined()
    expect(newerFit(designs, id)).toBeUndefined()
  })

  it('takes the later of two refits of one record', () => {
    // a <- b and a <- c, c the later
    const branch = designs.flatMap((x) =>
      x.id === d
        ? []
        : x.id === c && x.fit
          ? [{ ...x, fit: { ...x.fit, previous: `user:${a}` } }]
          : [x],
    )
    expect(newerFit(branch, a)?.id).toBe(c)
    expect(newerFit(branch, b)).toBeUndefined()
  })
})

describe('the fit mark', () => {
  it('names the strings and the day of the fit, or hand-tuned', () => {
    expect(fitMark(5, date.toISOString(), false, (d) => d)).toBe(
      `simulation parameters fitted to 5 strings, ${localDay(date)}`,
    )
    expect(fitMark(5, date.toISOString(), true, (d) => d)).toBe('simulation parameters, hand-tuned')
  })

  it('reads hand-tuned on the workbench once a typed value moves a fitted parameter', () => {
    const record = save()
    const design = record && nth(powderDesigns([record]), 0)
    const origin = design && powderModelValues(design.powder)
    if (!design || !origin) throw new Error('no design')
    const system = presetUnits('metric-grains')
    const mark = (values: Record<string, number>) =>
      loadFitMark(design, origin, values, system, (d) => d)
    expect(mark(origin)).toBe(`simulation parameters fitted to 5 strings, ${localDay(date)}`)
    // a value typed as the field shows it is no move
    const typed = Number(origin.vivacity?.toPrecision(3))
    expect(mark({ ...origin, vivacity: typed })).toContain('fitted to 5 strings')
    expect(mark({ ...origin, vivacity: (origin.vivacity ?? 0) * 1.05 })).toBe(
      'simulation parameters, hand-tuned',
    )
    const reopened = storedPowderDesign(record, record.id)
    expect(reopened?.fit).toEqual(record.data.fit)
    expect(activeFitConfidence(reopened, origin, origin, system)).toEqual({
      label: 'loose',
      modelError: { bound: 0.381, basis: 'held-out-p90' },
    })
    expect(activeFitConfidence(reopened, origin, { ...origin, gamma: 1.3 }, system)).toEqual({
      label: 'loose',
      modelError: { bound: 0.381, basis: 'held-out-p90' },
    })
    expect(
      activeFitConfidence(
        reopened,
        origin,
        { ...origin, vivacity: (origin.vivacity ?? 0) * 1.05 },
        system,
      ),
    ).toBeUndefined()
    expect(activeFitConfidence({ powder: design.powder }, origin, origin, system)).toBeUndefined()
    expect(activeFitConfidence(reopened, undefined, origin, system)).toBeUndefined()
    // an input of the fit is no fitted parameter
    expect(mark({ ...origin, gamma: 1.3 })).toContain('fitted to 5 strings')
    expect(loadFitMark({ powder: design.powder }, origin, origin, system, dayText)).toBe(undefined)
  })
})

describe('a fit of more strings than a record holds', () => {
  const many = (strings: TuneString[], sessions: string[]) =>
    fittedPowder({
      fit: fitted.fit,
      confidence: ranged.confidence,
      strings,
      sessions,
      id,
      name: 'Long ladder',
      date,
    })

  it('merges the strings of one charge and temperature and keeps 50 sessions', () => {
    const ids = Array.from(
      { length: 60 },
      (_, i) => `1c2d3e4f-5a6b-4c7d-8e9f-${String(i).padStart(12, '0')}`,
    )
    const record = many(Array.from({ length: 10 }, () => strings).flat(), ids)
    expect(userRecord.safeParse(record).success).toBe(true)
    const fit = record?.data.fit
    expect(fit?.input.map((p) => p.shots)).toEqual([30, 30, 30, 30, 30])
    for (const [i, p] of (save()?.data.fit?.input ?? []).entries())
      expect(fit?.input[i]?.muzzleVelocity.value).toBeCloseTo(p.muzzleVelocity.value, 9)
    expect(fit?.sessions).toHaveLength(50)
  })

  it('names the limit when more charges than a record holds remain', () => {
    const shots = nth(strings, 0).shots
    const record = many(
      Array.from({ length: maxFitPoints + 1 }, (_, i) => ({ charge: 2.6e-3 + i * 1e-5, shots })),
      [],
    )
    expect(record?.data.fit?.input).toHaveLength(maxFitPoints + 1)
    expect(userRecord.safeParse(record).success).toBe(false)
    expect(saveFailures.points.message).toContain(String(maxFitPoints))
  })
})

describe('the save on the tuning screen', () => {
  const disabledSave = /disabled=""><span[^>]*><span[^>]*>Save as a powder/
  // the mark shows today's day: a fixed clock keeps a run across midnight from failing
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
  const html = markup(
    <MantineProvider>
      <TuneNotes
        loaded={undefined}
        interior={load(0.38)}
        fit={{ fit: fitted, range: ranged, running: false }}
        strings={strings}
        save={{ sessions: ['s1'] }}
      />
    </MantineProvider>,
  )
  vi.useRealTimers()

  it('offers the save with the fitted mark and no control for the burn form', () => {
    expect(html).toContain('Save as a powder')
    expect(html).not.toMatch(disabledSave)
    expect(html).toContain(`simulation parameters fitted to 5 strings, ${dayText(localDay(date))}`)
    expect(html.match(/role="slider"/g)).toHaveLength(1)
    expect(html).not.toMatch(/form\.a|Burn form|Initial slope/)
  })

  it('shows the name typed before a new fit', () => {
    const named = markup(
      <MantineProvider>
        <TuneNotes
          loaded={undefined}
          interior={load(0.38)}
          fit={{ fit: fitted, range: ranged, running: false }}
          strings={strings}
          save={{ sessions: [], name: 'Ladder of May' }}
        />
      </MantineProvider>,
    )
    expect(named).toContain('value="Ladder of May"')
  })

  it('offers no save before the pressure range has arrived', () => {
    const waiting = markup(
      <MantineProvider>
        <TuneNotes
          loaded={undefined}
          interior={load(0.38)}
          fit={{ fit: fitted, running: true }}
          strings={strings}
          save={{ sessions: [] }}
        />
      </MantineProvider>,
    )
    expect(waiting).toMatch(disabledSave)
  })
})
