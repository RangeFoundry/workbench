import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  checkSet,
  readRecords as readOnBase,
  validateSets,
} from '../../../packages/catalog-files/src/records.ts'
import { readRecords, validateRecords } from '../../src/catalog/catalog-records.ts'

const fixture = join(import.meta.dirname, 'fixtures', 'test-set')
const { bundle: catalog } = readRecords()

/** A change to a copy of the fixture: it gets the folder of the copy and a JSON writer under it. */
type Change = (dir: string, write: (path: string, json: object) => void) => void

/** `checkSet` on a copy of the fixture set after `change`, which gets the root and a JSON writer. */
function checkAfter(change: Change) {
  const dir = mkdtempSync(join(tmpdir(), 'data-set-'))
  const root = join(dir, 'test-set')
  cpSync(fixture, root, { recursive: true })
  try {
    change(root, (path, json) => writeFileSync(join(root, path), JSON.stringify(json)))
    return checkSet(root, catalog)
  } finally {
    rmSync(dir, { recursive: true })
  }
}

const errorsAfter = (change: Change) => checkAfter(change).errors

const json = (root: string, path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(root, path), 'utf8'))

describe('checkSet', () => {
  it('reads a set of two bullets and a powder with the built-in catalog', () => {
    const { errors, set, bundle } = checkSet(fixture, catalog)
    expect(errors).toEqual([])
    expect(set?.idPrefix).toBe('tst')
    expect(bundle.bullets.filter((b) => b.id.startsWith('tst-')).map((b) => b.id)).toEqual([
      'tst-hornady-test-308-178-gr',
      'tst-test-set-maker-lead-25-85-gr',
    ])
    expect(
      bundle.powders.find((p) => p.id === 'tst-hodgdon-test-powder')?.sourceModel?.burnRate,
    ).toBe(0.8429)
  })

  it('is the only reader of a set root: readRecords refuses one', () => {
    expect(readOnBase(fixture, catalog).errors).toEqual([
      `${join(fixture, 'set.json')}: a data set root, which only checkSet reads`,
    ])
  })

  it('refuses a set root without set.json', () => {
    expect(errorsAfter((root) => rmSync(join(root, 'set.json')))).toEqual(['set.json: missing'])
  })

  it('refuses a set.json whose id is not the folder name', () => {
    const errors = errorsAfter((root, write) =>
      write('set.json', { ...json(root, 'set.json'), id: 'other-set' }),
    )
    expect(errors).toEqual(['set.json: id "other-set" does not match the folder name'])
  })

  it('refuses a folder of a kind a set does not hold', () => {
    const errors = errorsAfter((root) => mkdirSync(join(root, 'cartridges')))
    expect(errors).toEqual(['cartridges/: not a folder of a data set'])
  })

  it('takes the folder name of a root given with a trailing dot', () => {
    expect(checkSet(`${fixture}/.`, catalog).errors).toEqual([])
  })

  it('refuses a record that does not cite the set source', () => {
    const errors = errorsAfter((root, write) => {
      const powder = json(root, 'powders/tst-hodgdon-test-powder.json')
      const other = {
        title: 'Other table',
        origin: 'public',
        url: 'https://example.org/other',
        fields: ['sourceModel'],
      }
      write('powders/tst-hodgdon-test-powder.json', {
        ...powder,
        provenance: { kind: 'published', sources: [other] },
      })
    })
    expect(errors).toEqual([
      `powders/tst-hodgdon-test-powder.json: does not cite the set's source "test-set-source"`,
      `powders/tst-hodgdon-test-powder.json: cites a source other than the set's source "test-set-source"`,
    ])
  })

  it('refuses an id the built-in catalog has, which lacks the set prefix too', () => {
    const errors = errorsAfter((root, write) => {
      const bullet = json(root, 'bullets/tst-hornady-test-308-178-gr.json')
      write('bullets/missouri-bullet-259085m.json', {
        ...bullet,
        id: 'missouri-bullet-259085m',
        name: 'Test .308 180 gr',
      })
    })
    expect(errors).toContain(
      'bullets/missouri-bullet-259085m.json: id "missouri-bullet-259085m" is also in the base bundle',
    )
    expect(errors).toContain(
      `bullets/missouri-bullet-259085m.json: id does not start with the set's prefix "tst-"`,
    )
    expect(errors).toContain('set.json: counts.bullets is 1, the set holds 2')
  })

  const bulletFile = 'bullets/tst-hornady-test-308-178-gr.json'
  it('takes a name the built-in catalog has, but refuses one another set record has', () => {
    const builtInName = '38 Cal. SWC, .358, 158 gr'
    expect(
      errorsAfter((root, write) =>
        write(bulletFile, { ...json(root, bulletFile), name: builtInName }),
      ),
    ).toEqual([])
    const other = 'bullets/tst-test-set-maker-lead-25-85-gr.json'
    const errors = errorsAfter((root, write) =>
      write(other, { ...json(root, other), manufacturer: 'hornady', name: 'Test .308 178 gr' }),
    )
    expect(errors).toEqual([
      `${other}: duplicate-name:Test .308 178 gr: "Test .308 178 gr" is also a name of ${bulletFile}`,
    ])
  })

  it('warns of an implausible bullet value instead of refusing it', () => {
    const { errors, warnings } = checkAfter((root, write) =>
      write(bulletFile, {
        ...json(root, bulletFile),
        ballisticCoefficients: [{ dragModel: 'G1', value: 0.03 }],
      }),
    )
    expect(errors).toEqual([])
    expect(warnings).toEqual([
      `${bulletFile}: ballistic-coefficient-range:G1: G1 BC 0.03 is outside 0.05 to 1.2`,
    ])
  })
})

/** The errors of `validateSets` on a sets folder with the fixture set and the switch `sets.json` after `change`, which gets the folder and a JSON writer. */
function setErrorsAfter(change: Change) {
  const dir = mkdtempSync(join(tmpdir(), 'data-sets-'))
  cpSync(fixture, join(dir, 'test-set'), { recursive: true })
  const write = (path: string, data: object) => writeFileSync(join(dir, path), JSON.stringify(data))
  write('sets.json', { shipped: ['test-set'], removed: [] })
  try {
    change(dir, write)
    return validateSets(dir, catalog).errors
  } finally {
    rmSync(dir, { recursive: true })
  }
}

const removed = {
  id: 'old-set',
  idPrefix: 'tst',
  title: 'Old Set',
  request: 'https://example.org/catalog/issues/1',
  date: '2026-11-30',
}

describe('validateSets', () => {
  it('passes the shipped fixture set', () => {
    expect(setErrorsAfter(() => {})).toEqual([])
  })

  const required = ['attribution', 'license', 'url', 'removalContact']
  it.each(required)('refuses a set without %s, one error naming the field', (field) => {
    const errors = setErrorsAfter((dir, write) => {
      const { [field]: _, ...rest } = json(dir, 'test-set/set.json')
      write('test-set/set.json', rest)
    })
    expect(errors).toEqual([
      `sets/test-set/set.json: ${field}: Invalid input: expected string, received undefined`,
    ])
  })

  it('refuses a folder the switch does not ship and a shipped set without a folder', () => {
    const errors = setErrorsAfter((dir, write) => {
      mkdirSync(join(dir, 'other-set'))
      write('sets.json', { shipped: ['test-set', 'gone-set'], removed: [] })
    })
    expect(errors).toEqual([
      'sets/other-set/: not listed in shipped of sets/sets.json',
      'sets/sets.json: shipped set "gone-set" has no folder',
    ])
  })

  it('refuses a shipped set that takes the id prefix of a removed set', () => {
    const errors = setErrorsAfter((_, write) =>
      write('sets.json', { shipped: ['test-set'], removed: [removed] }),
    )
    expect(errors).toEqual([
      'sets/sets.json: set "test-set" takes the id prefix "tst" of the removed set "old-set"',
    ])
  })

  it('refuses two shipped sets that share an id prefix and a record id', () => {
    const errors = setErrorsAfter((dir, write) => {
      cpSync(join(dir, 'test-set'), join(dir, 'other-set'), { recursive: true })
      write('other-set/set.json', { ...json(dir, 'other-set/set.json'), id: 'other-set' })
      write('sets.json', { shipped: ['test-set', 'other-set'], removed: [] })
    })
    expect(errors).toEqual([
      'sets/sets.json: sets "test-set" and "other-set" share the id prefix "tst"',
      'sets/other-set/manufacturers/test-set-maker.json: also in the set "test-set"',
      'sets/other-set/bullets/tst-hornady-test-308-178-gr.json: also in the set "test-set"',
      'sets/other-set/bullets/tst-test-set-maker-lead-25-85-gr.json: also in the set "test-set"',
      'sets/other-set/powders/tst-hodgdon-test-powder.json: also in the set "test-set"',
    ])
  })
})

describe('validateRecords', () => {
  it('keeps the maker-source findings of a built-in record that cites a data set source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'set-source-'))
    cpSync(join(import.meta.dirname, 'fixtures', 'valid'), dir, { recursive: true })
    const sourceFile = join('sources', 'test-set-source.json')
    cpSync(join(fixture, sourceFile), join(dir, sourceFile))
    const { retired: _, ...bullet } = json(fixture, 'bullets/tst-test-set-maker-lead-25-85-gr.json')
    const provenance = {
      kind: 'published',
      sources: [{ source: 'test-set-source', fields: ['diameter', 'mass', 'length'] }],
    }
    writeFileSync(
      join(dir, 'bullets', 'test-lead.json'),
      JSON.stringify({ ...bullet, id: 'test-lead', manufacturer: 'test-manufacturer', provenance }),
    )
    const source = 'source "Test Set project database" (not a listed non-maker source)'
    try {
      expect(validateRecords(dir).errors.filter((e) => e.includes(source))).toEqual([
        `bullets/test-lead.json: ${source}: needs a terms URL`,
        `bullets/test-lead.json: ${source}: carries a license`,
      ])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })

  it('refuses retired on a built-in record', () => {
    const dir = mkdtempSync(join(tmpdir(), 'retired-'))
    cpSync(join(import.meta.dirname, 'fixtures', 'valid'), dir, { recursive: true })
    const bullet = json(fixture, 'bullets/tst-test-set-maker-lead-25-85-gr.json')
    const provenance = {
      kind: 'published',
      sources: [{ source: 'test-fixture', fields: ['diameter', 'mass', 'length'] }],
    }
    writeFileSync(
      join(dir, 'bullets', 'test-lead.json'),
      JSON.stringify({ ...bullet, id: 'test-lead', manufacturer: 'test-manufacturer', provenance }),
    )
    try {
      expect(validateRecords(dir).errors).toContain(
        'bullets/test-lead.json: retired, which only a data set record carries',
      )
    } finally {
      rmSync(dir, { recursive: true })
    }
  })

  it('refuses a test fixture, a record that cites the test data source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'test-data-'))
    cpSync(join(import.meta.dirname, 'fixtures', 'valid'), dir, { recursive: true })
    const fixtures = join(import.meta.dirname, '..', '..', '..', 'tooling', 'test-kit', 'records')
    for (const file of ['sources/synthetic-test-data.json', 'bullets/fixture-bullet-150.json'])
      cpSync(join(fixtures, file), join(dir, file))
    const bullet = json(dir, 'bullets/fixture-bullet-150.json')
    writeFileSync(
      join(dir, 'bullets', 'fixture-bullet-150.json'),
      JSON.stringify({ ...bullet, manufacturer: 'test-manufacturer' }),
    )
    try {
      expect(validateRecords(dir).errors).toContain(
        'bullets/fixture-bullet-150.json: cites "synthetic-test-data", test data the public catalog refuses',
      )
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})
