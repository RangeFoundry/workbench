import { I18nProvider } from '@lingui/react'
import { MantineProvider } from '@mantine/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { type Outcome, resultNotes } from '../src/components/workbench-outcome.ts'
import { peakFacts, Readouts } from '../src/components/workbench-readouts.tsx'
import { linguiOf } from '../src/i18n/lingui.ts'
import { english } from '../src/i18n/translate.ts'
import type { InteriorResponse } from '../src/lib/api-types.ts'
import { workbenchPressureNote, workbenchPressureValue } from '../src/lib/powder-confidence-text.ts'
import { presetUnits } from '../src/lib/units.ts'

type Ok = Extract<Outcome, { kind: 'ok' }>
const system = presetUnits('metric-grains')

const makeOk = (powderFitConfidence?: Ok['powderFitConfidence']): Ok =>
  ({
    kind: 'ok',
    id: 1,
    at: '12:00',
    announce: false,
    steps: [],
    selected: 0,
    direction: 'up',
    ladder: { kind: 'charge' },
    identity: {},
    bulkDensity: 900,
    powderChosen: true,
    volumeMeasured: true,
    powderDesign: powderFitConfidence ? 'Fitted powder' : undefined,
    powderFitConfidence,
    printed: { seated: {}, gasFactor: 1.25, fromSeating: [], untyped: [] },
    load: {
      charge: 2.5e-3,
      chamber: { volume: 3.4e-6, boreArea: 3.75e-5, boreDiameter: 6.9e-3 },
      barrel: { length: 0.6, twist: 0.254 },
      bullet: { mass: 0.0095 },
      propellant: { density: 1600 },
      propellantTemperature: 294.15,
    } as Ok['load'],
    body: {
      result: {
        peakBreechPressure: 3.2e8,
        muzzleBreechPressure: 4.5e7,
        muzzleVelocity: 840,
        muzzleEnergy: 3350,
        barrelTime: 1.2e-3,
        tenPercentPressureTime: 2e-4,
        maxPressureTime: 5e-4,
        maxPressureTravel: 0.04,
        muzzleBurntFraction: 1,
        burnout: { time: 9e-4, travel: 0.45 },
      },
      pressureRange: {
        nominalPressure: 3.2e8,
        lowPressure: 3.0e8,
        highPressure: 3.4e8,
        complete: true,
        cases: [],
        tolerances: {
          chargeFraction: 0.01,
          volumeFraction: 0.01,
          massFraction: 0,
          burnRateFraction: 0.01,
          temperatureKelvin: 5,
          startPressureFraction: 0.1,
        },
      },
      warnings: [],
    } as unknown as InteriorResponse,
  }) as Ok

const renderReadouts = (ok: Ok) =>
  renderToStaticMarkup(
    <I18nProvider i18n={linguiOf('en')}>
      <MantineProvider>
        <Readouts ok={ok} system={system} stale={false} />
      </MantineProvider>
    </I18nProvider>,
  ).replaceAll('&#x27;', "'")

describe('fitted powder pressure label on the workbench', () => {
  it('shows the held-out P90 model error in readouts, peak facts, and result notes', () => {
    const ok = makeOk({ label: 'loose', modelError: { bound: 1.184, basis: 'held-out-p90' } })
    const expected =
      'Fitted powder pressure label: loose (includes 118.4 % held-out pressure P90 model error)'
    expect(renderReadouts(ok)).toContain(expected)
    expect(peakFacts(ok, system, english.t)).toContain(`${expected}.`)
    expect(resultNotes(ok, [], system, english.t)).toContainEqual({
      kind: 'note',
      line: expected,
    })
  })

  it('shows a one-sided conformal upper bound and a legacy fit with no model error', () => {
    const conformal = makeOk({
      label: 'moderate',
      modelError: { bound: 0.18, basis: 'conformal' },
    })
    expect(renderReadouts(conformal)).toContain(
      'Fitted powder pressure label: moderate (includes +18.0 % conformal pressure upper bound)',
    )
    expect(
      workbenchPressureValue({
        label: 'moderate',
        modelError: { bound: 0.18, basis: 'conformal' },
      }),
    ).toBe('moderate (includes +18.0 % conformal pressure upper bound)')

    const legacy = makeOk({ label: 'tight' })
    const legacyLine = 'Fitted powder pressure label: tight (input spread only, no model error)'
    expect(renderReadouts(legacy)).toContain(legacyLine)
    expect(resultNotes(legacy, [], system, english.t)).toContainEqual({
      kind: 'message',
      line: legacyLine,
    })
  })

  it('omits the fitted powder pressure label when none is active (catalogue or hand-tuned)', () => {
    const plain = makeOk(undefined)
    expect(renderReadouts(plain)).not.toContain('Fitted powder pressure label')
    expect(peakFacts(plain, system, english.t)).not.toContain('Fitted powder pressure label')
    expect(workbenchPressureNote({ label: 'loose' })).not.toMatch(/\bsafe/i)
  })
})
