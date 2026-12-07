import { I18nProvider } from '@lingui/react'
import { MantineProvider } from '@mantine/core'
import { type Provenance, recordConfidenceOptions, type TargetFace } from '@rangefoundry/schema'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ConfidenceMark } from '../src/components/confidence-mark.tsx'
import {
  atStep,
  type Outcome,
  pressureConfidenceOf,
  resultNotes,
  warningsText,
} from '../src/components/workbench-outcome.ts'
import { Readouts } from '../src/components/workbench-readouts.tsx'
import { linguiOf } from '../src/i18n/lingui.ts'
import { english } from '../src/i18n/translate.ts'
import type { InteriorResponse } from '../src/lib/api-types.ts'
import {
  derivedInputConfidence,
  type PressureConfidenceInputs,
  photoFieldConfidence,
  simulationPressureConfidence,
} from '../src/lib/confidence.ts'
import { disciplineGroups } from '../src/lib/disciplines.ts'
import { powderOf } from '../src/lib/powder-designs.ts'
import { buildRows, bulletDataGroups } from '../src/lib/record-fields.ts'
import { targetFaceGroups, targetFaceStrip } from '../src/lib/target-faces.ts'
import { presetUnits } from '../src/lib/units.ts'
import { targetBullet } from './fixtures/bullets.ts'

type Ok = Extract<Outcome, { kind: 'ok' }>
const i18n = linguiOf('en')
const units = presetUnits('metric-grams')

const render = (node: React.ReactElement) =>
  renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <MantineProvider>{node}</MantineProvider>
    </I18nProvider>,
  )

const makerPowderProvenance: Provenance = {
  kind: 'fitted',
  sources: [{ title: 'Maker load table', origin: 'manufacturer', fields: ['interior'] }],
}

const communityPowderProvenance: Provenance = {
  kind: 'fitted',
  sources: [{ title: 'Community fit', origin: 'community', fields: ['interior'] }],
}

const cipProvenance: Provenance = {
  kind: 'published',
  sources: [{ title: 'C.I.P. TDCC', origin: 'standard' }],
}

const soundInputs = (): PressureConfidenceInputs => ({
  capacity: { volumeMeasured: true, waterFrom: 'measured' },
  bulletSeating: {
    bulletProvenance: targetBullet.provenance,
    cartridgeProvenance: cipProvenance,
    hasBulletLength: true,
  },
  powder: {
    powderProvenance: makerPowderProvenance,
    powderChosen: true,
    powderUnchanged: true,
  },
})

const makeOk = (
  confidenceInputs: PressureConfidenceInputs | undefined,
  extra: Partial<Ok> = {},
): Ok =>
  ({
    kind: 'ok',
    body: {
      result: {
        peakBreechPressure: 3e8,
        muzzleVelocity: 840,
        muzzleEnergy: 3840,
        burntFraction: 0.99,
        muzzleTime: 1.1e-3,
        tenPercentPressureTime: 1e-4,
      },
      pressureRange: {
        nominalPressure: 3e8,
        lowPressure: 2.8e8,
        highPressure: 3.2e8,
        tolerances: {
          chargeFraction: 0.01,
          volumeFraction: 0.02,
          bulletMassFraction: 0.005,
          startPressureFraction: 0.1,
        },
        cases: [],
      },
      warnings: [],
    } as unknown as InteriorResponse,
    load: {
      charge: 2.8e-3,
      propellantTemperature: 294.15,
      chamber: { volume: 3.6e-6 },
      barrel: { length: 0.55 },
      bullet: { mass: 10.886e-3 },
      propellant: { density: 1600 },
    } as Ok['load'],
    at: '12:00',
    id: 1,
    bulkDensity: 900,
    powderChosen: true,
    volumeMeasured: true,
    identity: { cartridge: '308 Win.', bullet: '168 gr', powder: 'Test' },
    printed: { seated: {}, gasFactor: 1.75, fromSeating: [], untyped: [] },
    announce: false,
    steps: [{ charge: 2.8e-3 }, { charge: 3.2e-3 }],
    selected: 0,
    direction: 'up',
    ladder: { kind: 'charge' },
    confidenceInputs,
    ...extra,
  }) as Ok

describe('record and designer value confidence', () => {
  it('derives high for maker bullet fields, medium for computed rows, and low for lowered target fields', () => {
    const groups = bulletDataGroups(targetBullet)
    const size = groups.find((g) => g.rows.some((r) => r.symbol === 'd'))
    const diameter = size?.rows.find((r) => r.symbol === 'd')
    expect(diameter?.confidence?.confidence).toBe('high')
    const computed = groups.find((g) =>
      g.rows.some((r) => r.value?.quantity === 'sectionalDensity'),
    )
    const sd = computed?.rows.find((r) => r.value?.quantity === 'sectionalDensity')
    expect(sd?.confidence?.confidence).toBe('medium')

    const face: TargetFace = {
      id: 'sample-face',
      name: 'Sample face',
      federation: 'bds',
      rings: [{ value: 10, diameter: { value: 50 } }],
      blackDiameter: { value: 50 },
      bulls: [{ x: { value: 0 }, y: { value: 0 } }],
      events: [{ id: 'e1', name: '300 m', distance: { value: 300000 } }],
      provenance: {
        kind: 'published',
        sources: [
          {
            title: 'Rule book',
            origin: 'standard',
            fields: ['rings', 'blackDiameter', 'events'],
          },
          {
            title: 'Rule book',
            origin: 'standard',
            fields: ['bulls'],
            lowerConfidence: { to: 'low', reason: 'Measured from the sheet figure' },
          },
        ],
      },
    }
    const faceGroups = targetFaceGroups(face, i18n)
    const allRows = faceGroups.flatMap((g) => g.rows)
    const bulls = allRows.find((r) => r.text === '1')
    const ring = allRows.find((r) => r.value?.quantity === 'length')
    expect(bulls?.confidence?.confidence).toBe('low')
    expect(bulls?.confidence?.reasons).toEqual(['Measured from the sheet figure'])
    expect(ring?.confidence?.confidence).toBe('high')

    if (!bulls?.confidence) throw new Error('expected bulls confidence')
    const html = render(<ConfidenceMark info={bulls.confidence} />)
    expect(html).toContain('data-confidence="low"')
    expect(html).toContain('Measured from the sheet figure')
  })

  it('gives low to photo-measured dimensions except caliper scale-basis diameter or length', () => {
    expect(photoFieldConfidence('length', 'ruler').confidence).toBe('low')
    expect(photoFieldConfidence('diameter', 'ruler').confidence).toBe('low')
    expect(photoFieldConfidence('length', 'diameter').confidence).toBe('low')
    expect(photoFieldConfidence('diameter', 'diameter').confidence).toBe('high')
    expect(photoFieldConfidence('length', 'length').confidence).toBe('high')
    expect(photoFieldConfidence('length', 'diameter+length').confidence).toBe('high')
    expect(photoFieldConfidence('noseLength', 'diameter+length').confidence).toBe('low')
  })

  it('caps derived designer confidence at medium and never above its lowest input', () => {
    expect(derivedInputConfidence(['high', 'high'])?.confidence).toBe('medium')
    expect(derivedInputConfidence(['high', 'medium'])?.confidence).toBe('low')
    expect(derivedInputConfidence(['high', 'low'])?.confidence).toBe('low')
    expect(derivedInputConfidence([])).toBeUndefined()
  })

  it('builds truthful provenance in powderOf without fabricating methods or maker origins', () => {
    const missingMethod = powderOf({ origin: 'user', provenanceKind: 'measured' }, 'P', 'p1')
    expect('issues' in missingMethod).toBe(true)

    const measured = powderOf(
      { origin: 'user', provenanceKind: 'measured', measurementMethod: 'scale' },
      'P',
      'p2',
    )
    expect('powder' in measured).toBe(true)
    if ('powder' in measured) {
      expect(measured.powder.provenance?.sources[0]?.method).toBe('scale')
    }

    const noOrigin = powderOf({ origin: 'user', provenanceKind: 'published' }, 'P', 'p3')
    expect('powder' in noOrigin).toBe(true)
    if ('powder' in noOrigin) {
      expect(noOrigin.powder.provenance?.sources[0]?.lowerConfidence?.to).toBe('low')
    }
  })
})

describe('simulation peak-pressure confidence', () => {
  it('returns medium when capacity, bullet and seating, and maker-fitted powder are all within range', () => {
    const sim = simulationPressureConfidence(
      soundInputs(),
      { charge: 2.8e-3, propellantTemperature: 294.15, warningCodes: [], solidFill: false },
      i18n,
    )
    expect(sim.confidence).toBe('medium')
    expect(sim.lowDrivers).toHaveLength(0)
  })

  it('drops to low for approximate capacity, photo bullet length, community powder, or out-of-range ladder steps', () => {
    const approx = soundInputs()
    approx.capacity = { volumeMeasured: false, cartridgeDesignName: 'Wildcat' }
    expect(
      simulationPressureConfidence(
        approx,
        { charge: 2.8e-3, propellantTemperature: 294.15, warningCodes: [], solidFill: false },
        i18n,
      ).lowDrivers.map((d) => d.key),
    ).toEqual(['capacity'])

    const photoBullet = soundInputs()
    photoBullet.bulletSeating.bulletPhoto = { scaleBasis: 'ruler', hasLength: true }
    expect(
      simulationPressureConfidence(
        photoBullet,
        { charge: 2.8e-3, propellantTemperature: 294.15, warningCodes: [], solidFill: false },
        i18n,
      ).lowDrivers.map((d) => d.key),
    ).toEqual(['bulletSeating'])

    const caliperPhoto = soundInputs()
    caliperPhoto.bulletSeating.bulletPhoto = { scaleBasis: 'length', hasLength: true }
    expect(
      simulationPressureConfidence(
        caliperPhoto,
        { charge: 2.8e-3, propellantTemperature: 294.15, warningCodes: [], solidFill: false },
        i18n,
      ).confidence,
    ).toBe('medium')

    const community = soundInputs()
    community.powder.powderProvenance = communityPowderProvenance
    expect(
      simulationPressureConfidence(
        community,
        { charge: 2.8e-3, propellantTemperature: 294.15, warningCodes: [], solidFill: false },
        i18n,
      ).lowDrivers.map((d) => d.key),
    ).toEqual(['powder'])

    // ladder step switching updates confidence dynamically via atStep
    const userFit = soundInputs()
    userFit.powder.userFitChargeRange = [2.7e-3, 2.9e-3]
    const baseOk = makeOk(userFit)
    expect(pressureConfidenceOf(baseOk, i18n)?.confidence).toBe('medium')
    const outOfRange = atStep(baseOk, 1)
    expect(pressureConfidenceOf(outOfRange, i18n)?.confidence).toBe('low')
    expect(pressureConfidenceOf(outOfRange, i18n)?.lowDrivers.map((d) => d.key)).toEqual(['powder'])
  })

  it('emits a warning entry in resultNotes and renders a low indicator in Readouts when confidence is low', () => {
    const mediumOk = makeOk(soundInputs())
    expect(
      resultNotes(mediumOk, [], units, english.t, i18n).filter((n) => n.kind === 'warning'),
    ).toEqual([])
    const mediumHtml = render(<Readouts ok={mediumOk} system={units} stale={false} />)
    expect(mediumHtml).toContain('data-confidence="medium"')

    const lowInputs = soundInputs()
    lowInputs.powder.unlistedCartridge = '308 Win.'
    const lowOk = makeOk(lowInputs)
    const notes = resultNotes(lowOk, [], units, english.t, i18n)
    const warning = notes.find((n) => n.kind === 'warning')
    expect(warning?.kind).toBe('warning')
    expect(warning?.text).toBeDefined()
    expect(warningsText(lowOk, english.t, i18n)).not.toBe('')
    const lowHtml = render(<Readouts ok={lowOk} system={units} stale={false} />)
    expect(lowHtml).toContain('data-confidence="low"')
  })

  it('derives case capacity from brass provenance and drops bulletSeating on user-edited cartridge or missing bullet length provenance', () => {
    const step = {
      charge: 2.8e-3,
      propellantTemperature: 294.15,
      warningCodes: [] as string[],
      solidFill: false,
    }
    const brassNoProv = soundInputs()
    brassNoProv.capacity = { volumeMeasured: false, waterFrom: 'case' }
    expect(
      simulationPressureConfidence(brassNoProv, step, i18n).lowDrivers.map((d) => d.key),
    ).toEqual(['capacity'])

    const brassThirdParty = soundInputs()
    brassThirdParty.capacity = {
      volumeMeasured: false,
      waterFrom: 'case',
      waterProvenance: {
        kind: 'published',
        sources: [{ title: 'Magazine', origin: 'third-party', fields: ['waterCapacity'] }],
      },
    }
    const brassSim = simulationPressureConfidence(brassThirdParty, step, i18n)
    expect(brassSim.drivers.find((d) => d.key === 'capacity')?.confidence).toBe('medium')

    const editedCart = soundInputs()
    editedCart.bulletSeating.cartridgeUserEdited = true
    expect(
      simulationPressureConfidence(editedCart, step, i18n).lowDrivers.map((d) => d.key),
    ).toEqual(['bulletSeating'])

    const noLengthProv = soundInputs()
    noLengthProv.bulletSeating.bulletProvenance = {
      kind: 'published',
      sources: [{ title: 'Maker', origin: 'manufacturer', fields: ['diameter'] }],
    }
    expect(
      simulationPressureConfidence(noLengthProv, step, i18n).lowDrivers.map((d) => d.key),
    ).toEqual(['bulletSeating'])
  })

  it('attaches confidence to subpath-cited construction, target-face distance, and discipline rule rows', () => {
    const leadRows = buildRows(
      { raw: 'FMJ lead core', core: { material: 'lead' } },
      {
        kind: 'published',
        sources: [
          { title: 'Maker', origin: 'manufacturer', fields: ['construction.raw'] },
          {
            title: 'Mapping',
            kind: 'derived',
            fields: ['construction.core.material'],
            derivedFrom: ['construction.raw'],
          },
        ],
      },
    )
    expect(leadRows.at(-1)?.confidence?.confidence).toBe('medium')

    const face = {
      id: 'f1',
      name: 'Face',
      organization: 'ISSF',
      rings: [{ score: 10, diameter: { value: 50 } }],
      blackDiameter: { value: 100 },
      events: [{ id: 'e1', name: '25 m', distance: 25 }],
      provenance: {
        kind: 'published' as const,
        sources: [
          { title: 'Rule book', origin: 'standard' as const, fields: ['rings', 'blackDiameter'] },
          { title: 'Rule book', origin: 'standard' as const, fields: ['events.distance'] },
        ],
      },
    } as unknown as Parameters<typeof targetFaceStrip>[0]
    const distanceCard = targetFaceStrip(face, i18n).find((s) => s.icon === 'distance')
    expect(distanceCard?.row.confidence?.confidence).toBe('high')

    const discGroups = disciplineGroups(
      {
        section: '2.1',
        page: '12',
        rules: { firearm: 'short-gun' },
        provenance: {
          kind: 'published',
          sources: [
            { title: 'Rules', origin: 'standard', fields: ['section', 'page', 'rules.firearm'] },
          ],
        },
      },
      [],
      i18n,
    )
    expect(discGroups[1]?.rows[0]?.confidence?.confidence).toBe('high')
  })

  it('downgrades unmapped cross-company powder fits to low peak-pressure confidence and emits a warning', () => {
    const makers = new Map([
      [
        'licensed-brand',
        { id: 'licensed-brand', name: 'Licensed', licensees: { powders: 'Maker Co.' } },
      ],
      ['unmapped-brand', { id: 'unmapped-brand', name: 'Unmapped' }],
    ])
    const crossCompanyFit: Provenance = {
      kind: 'fitted',
      sources: [
        {
          title: 'Maker Co. manual',
          publisher: 'Maker Co.',
          origin: 'manufacturer',
          fields: ['interior'],
        },
      ],
    }
    const mappedInputs = soundInputs()
    mappedInputs.powder.powderProvenance = crossCompanyFit
    mappedInputs.powder.makerOptions = recordConfidenceOptions(
      'powders',
      { manufacturer: 'licensed-brand' },
      makers,
    )
    const mappedOk = makeOk(mappedInputs)
    expect(pressureConfidenceOf(mappedOk, i18n)?.confidence).toBe('medium')
    expect(
      resultNotes(mappedOk, [], units, english.t, i18n).filter((n) => n.kind === 'warning'),
    ).toEqual([])

    const unmappedInputs = soundInputs()
    unmappedInputs.powder.powderProvenance = crossCompanyFit
    unmappedInputs.powder.makerOptions = recordConfidenceOptions(
      'powders',
      { manufacturer: 'unmapped-brand' },
      makers,
    )
    const unmappedOk = makeOk(unmappedInputs)
    expect(pressureConfidenceOf(unmappedOk, i18n)?.confidence).toBe('low')
    expect(
      resultNotes(unmappedOk, [], units, english.t, i18n).filter((n) => n.kind === 'warning'),
    ).toHaveLength(1)
  })
})
