import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyToRecordsDir,
  type CsrCaliber,
  caliberSourceRecord,
  convertChamberSimCapacities,
  grainGrams,
  isFromDrawing,
  main,
  sourceId,
  summarizeComparisons,
} from '../../src/catalog/chambersim-capacities.ts'

describe('isFromDrawing', () => {
  it('flags drawing geometry, outline estimates, parent assumptions and unmarked CIP sheets', () => {
    expect(
      isFromDrawing({
        origin: 'cip-bobp.org',
        descr: 'V estimated from the sheet geometry (wall 0.45 mm, head 0.50 x P1)',
      }),
    ).toBe(true)
    expect(
      isFromDrawing({
        origin: 'en.wikipedia.org',
        descr: 'Dimensions from the Wikipedia infobox; case capacity estimated from the outline',
      }),
    ).toBe(true)
    expect(isFromDrawing({ origin: 'Zeglin', descr: 'Dimensions read off the case drawing; V from the drawing' })).toBe(
      true,
    )
    expect(
      isFromDrawing({
        origin: 'cip-bobp.org',
        descr:
          'V estimated from the sheet geometry; case capacity of the parent .348 Winchester case (Wikipedia, 79.9 gr H2O)',
      }),
    ).toBe(true)
    expect(isFromDrawing({ origin: 'cip-bobp.org', descr: '' })).toBe(true)
  })

  it('keeps Wikipedia infobox capacities and published overrides unflagged', () => {
    expect(
      isFromDrawing({
        origin: 'en.wikipedia.org',
        descr: 'Dimensions from the Wikipedia infobox (published cartridge drawing values)',
      }),
    ).toBe(false)
    expect(
      isFromDrawing({
        origin: 'cip-bobp.org',
        descr:
          'V estimated from the sheet geometry (wall 0.45 mm, head 0.50 x P1); case capacity from Wikipedia (39.9 gr H2O)',
      }),
    ).toBe(false)
    expect(
      isFromDrawing({
        origin: 'cip-bobp.org',
        descr: 'V estimated from the sheet geometry; case capacity 70.1 gr H2O (published, American Hunter)',
      }),
    ).toBe(false)
  })
})

describe('convertChamberSimCapacities', () => {
  const cartridges = [
    { id: '308-win', name: '308 Win.', aliases: ['308 Winchester'] },
    { id: '7-mm-precision-rifle-cartridge', name: '7 mm Precision Rifle Cartridge', aliases: ['7 mm PRC'] },
    { id: '224-valkyrie', name: '224 Valkyrie', aliases: [] },
    { id: '300-precision-rifle-cartridge', name: '300 Precision Rifle Cartridge', aliases: ['300 PRC'] },
  ]
  const existingCapacities = new Map<string, number>([
    ['308-win', 3.629],
    ['7-mm-precision-rifle-cartridge', 5.21],
  ])
  const calibers = new Map<string, CsrCaliber>([
    [
      '308-win',
      {
        cipname: '308 Win.',
        origin: 'cip-bobp.org',
        V: 57.4,
        descr: 'V estimated from the sheet geometry (wall 0.45 mm, head 0.50 x P1)',
      },
    ],
    [
      '7-mm-prc',
      {
        cipname: '7 mm PRC',
        origin: 'cip-bobp.org',
        V: 83.2,
        descr: 'V estimated from the sheet geometry (wall 0.45 mm, head 0.50 x P1)',
      },
    ],
    [
      '224-valkyrie',
      { cipname: '224 Valkyrie', origin: 'en.wikipedia.org', V: 34.5, descr: 'Dimensions from the Wikipedia infobox' },
    ],
    [
      '300-prc',
      {
        cipname: '300 PRC',
        origin: 'cip-bobp.org',
        V: 97.9,
        descr: 'V estimated from the sheet geometry (wall 0.45 mm, head 0.50 x P1)',
      },
    ],
    ['empty-v', { cipname: 'Empty', origin: 'cip-bobp.org', V: 0 }],
  ])

  it('checks direct and alias overlaps and converts both published and drawing records', () => {
    const all = convertChamberSimCapacities(calibers, { cartridges, existingCapacities })
    expect(all.source).toEqual(caliberSourceRecord())
    expect(all.comparisons.map((c) => [c.cartridgeId, c.directSlug])).toEqual([
      ['308-win', true],
      ['7-mm-precision-rifle-cartridge', false],
    ])
    expect(all.summaryDirectSlug.count).toBe(1)
    expect(all.summaryAll.count).toBe(2)
    expect(all.records.map((r) => [r.id, r.fromDrawing ?? false, r.waterCapacity.value])).toEqual([
      ['224-valkyrie-chambersim-reloaded', false, Number((34.5 * grainGrams).toFixed(4))],
      ['300-precision-rifle-cartridge-chambersim-reloaded', true, Number((97.9 * grainGrams).toFixed(4))],
    ])
    expect(all.records[1]?.provenance.sources[0]).toMatchObject({
      source: sourceId,
      kind: 'computed',
      lowered: { class: 'low' },
    })

    const pubOnly = convertChamberSimCapacities(calibers, { cartridges, existingCapacities }, { includeDrawing: false })
    expect(pubOnly.records.map((r) => r.id)).toEqual(['224-valkyrie-chambersim-reloaded'])
    expect(summarizeComparisons([]).count).toBe(0)
  })
})

describe('applyToRecordsDir and CLI main', () => {
  it('writes records and cartridge defaults, removes drawing records with --without-drawing, and validates tolerance', () => {
    const root = mkdtempSync(join(tmpdir(), 'csr-cap-test-'))
    try {
      const csrDir = join(root, 'calibers')
      const recDir = join(root, 'records')
      for (const d of [csrDir, join(recDir, 'cartridges'), join(recDir, 'capacities'), join(recDir, 'sources')]) {
        mkdirSync(d, { recursive: true })
      }
      writeFileSync(
        join(recDir, 'cartridges', '308-win.json'),
        JSON.stringify({
          id: '308-win',
          name: '308 Win.',
          defaults: { capacity: 'catalogue:308-win-wikipedia' },
          provenance: { kind: 'published', sources: [{ source: 'cip' }] },
        }),
      )
      writeFileSync(
        join(recDir, 'cartridges', '224-valkyrie.json'),
        JSON.stringify({
          id: '224-valkyrie',
          name: '224 Valkyrie',
          provenance: { kind: 'published', sources: [{ source: 'cip' }] },
        }),
      )
      writeFileSync(
        join(recDir, 'cartridges', '30-06-spring.json'),
        JSON.stringify({
          id: '30-06-spring',
          name: '30-06 Spring.',
          defaults: { primerSize: 'large-rifle' },
          provenance: { kind: 'published', sources: [{ source: 'cip' }] },
        }),
      )
      writeFileSync(
        join(recDir, 'capacities', '308-win-wikipedia.json'),
        JSON.stringify({
          id: '308-win-wikipedia',
          origin: 'catalogue',
          cartridge: 'catalogue:308-win',
          waterCapacity: { value: 3.629 },
        }),
      )
      writeFileSync(
        join(csrDir, '308-win.json'),
        JSON.stringify({
          cipname: '308 Win.',
          origin: 'cip-bobp.org',
          V: 57.4,
          descr: 'V estimated from the sheet geometry',
        }),
      )
      writeFileSync(
        join(csrDir, '224-valkyrie.json'),
        JSON.stringify({
          cipname: '224 Valkyrie',
          origin: 'en.wikipedia.org',
          V: 34.5,
          descr: 'Dimensions from the Wikipedia infobox',
        }),
      )
      writeFileSync(
        join(csrDir, '30-06-spring.json'),
        JSON.stringify({
          cipname: '30-06 Spring.',
          origin: 'cip-bobp.org',
          V: 68.2,
          descr: 'V estimated from the sheet geometry',
        }),
      )

      expect(main([])).toBe(2)
      expect(main(['--from', csrDir, '--records', recDir])).toBe(0)
      expect(existsSync(join(recDir, 'sources', `${sourceId}.json`))).toBe(true)
      expect(existsSync(join(recDir, 'capacities', '30-06-spring-chambersim-reloaded.json'))).toBe(true)
      const c3006 = JSON.parse(readFileSync(join(recDir, 'cartridges', '30-06-spring.json'), 'utf8'))
      expect(c3006.defaults).toEqual({
        capacity: 'catalogue:30-06-spring-chambersim-reloaded',
        primerSize: 'large-rifle',
      })

      expect(main(['--from', csrDir, '--records', recDir, '--without-drawing'])).toBe(0)
      expect(existsSync(join(recDir, 'capacities', '30-06-spring-chambersim-reloaded.json'))).toBe(false)
      expect(existsSync(join(recDir, 'capacities', '224-valkyrie-chambersim-reloaded.json'))).toBe(true)
      const c3006After = JSON.parse(readFileSync(join(recDir, 'cartridges', '30-06-spring.json'), 'utf8'))
      expect(c3006After.defaults).toEqual({ primerSize: 'large-rifle' })

      writeFileSync(
        join(csrDir, '308-win.json'),
        JSON.stringify({ cipname: '308 Win.', origin: 'cip-bobp.org', V: 90 }),
      )
      expect(() => applyToRecordsDir(csrDir, recDir)).toThrow(/exceeded tolerance/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
