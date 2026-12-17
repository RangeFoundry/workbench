import { readdirSync, readFileSync } from 'node:fs'
import { setupI18n } from '@lingui/core'
import { buildOpenApi } from '@rangefoundry/api/openapi'
import { pressureMethod } from '@rangefoundry/schema'
import { advisoryText } from '@rangefoundry/use-cases'
import { refusalTemplates } from '@rangefoundry/use-cases/advisories'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { limitCheck, type Warning } from '../../../packages/use-cases/dist/limits.js'
import { missingValuesAnswer } from '../../../packages/use-cases/dist/load-file.js'
import de from '../src/i18n/de.json'
import { linguiOf, loadLingui } from '../src/i18n/lingui.ts'
import type { Catalogue } from '../src/i18n/translate.ts'
import { coreMessages, installCoreMessages, type WarningCode, warningMessages } from '../src/lib/core-message-table.ts'
import { translateMessage } from '../src/lib/core-messages.ts'
import { refusalWords } from '../src/lib/refusal-words.ts'
import { linkReasonText, readLink, shareLink } from '../src/lib/share-link.ts'
import { parseUserDataFile, userDataText } from '../src/lib/user-data.ts'
import { reasonText } from '../src/lib/user-data-wording.ts'

const germanLingui = await loadLingui('de')
const german = installCoreMessages(germanLingui, de as Catalogue, 'de')
/** Messages of their own for the templates the matcher cases use, compiled as Lingui writes them: they check the matching, not the catalogs. */
const ownLingui = setupI18n({
  locale: 'de-x-own',
  messages: {
    'de-x-own': {
      'coreMessage.code.stuck': 'steckt',
      'coreMessage.answer.interior': ['Innen: ', ['reason']],
      'coreMessage.code.unreachable': 'unerreichbar',
      'coreMessage.answer.truingDetail': ['Truing: ', ['reason'], ' (', ['detail'], ')'],
      'coreMessage.code.apex': 'Scheitel',
      'coreMessage.request.error': ['Fehler ', ['status'], '.'],
      'coreMessage.schema.loadOrFactory': 'Eine Munition genügt.',
      'refusal.rangeNotPositive': 'Entfernung zu klein',
      'refusal.rangeInvalid': ['Entfernung ', ['range']],
      'refusal.entryRangeInvalid': ['Entfernung von ', ['kind']],
      'refusal.priorUnknown': ['Prior ', ['name']],
      'refusal.priorNotPositive': ['Prior ', ['name'], ' zu klein'],
      'refusal.rangeNotReached': [['range'], ' m verfehlt'],
      'refusal.zeroRangeNotReached': ['Fleck ', ['range'], ' m verfehlt (', ['stop'], ')'],
      'refusal.valueMissing': ['Zahl für ', ['field'], '.'],
      'refusal.bulletWithoutLength': ['Geschoss ', ['bullet'], ' ohne Länge'],
      'refusal.ladderLowestChargeNotPositive': ['Ladung ', ['charge'], ' kg zu klein'],
      'userData.at': ['→ bei ', ['path']],
      'coreMessage.zod.invalidType': ['erwartet ', ['expected'], ', erhalten ', ['received']],
      'coreMessage.zodType.number': 'Zahl',
      'coreMessage.zodType.string': 'Text',
    },
  },
})
/** The same for the labels, which the old catalogue words. */
const own = installCoreMessages(
  ownLingui,
  {
    Pressure: 'Druck',
  },
  'de',
)
/** Every message mapped to a marker: a message shows the marker only if a template matched it. */
const markerLingui = setupI18n({
  locale: 'de-x-marker',
  messages: { 'de-x-marker': Object.fromEntries(coreMessages.map(({ id }) => [id, 'MAPPED'])) },
})
installCoreMessages(markerLingui, {}, 'de')
const englishLingui = linguiOf('en')

const byText = (a: string, b: string) => a.localeCompare(b)

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never

describe('the message table', () => {
  it('leaves a text that no message matches as it is', () => {
    for (const text of ['Hello', 'The cartridge is fine.', '', 'range']) {
      expect(translateMessage(text, germanLingui)).toBe(text)
    }
  })

  it('refuses a file and a share link of 1000 invalid records quickly, naming the first problems', async () => {
    const records = Array.from({ length: 1000 }, () => ({})) as never
    const file = parseUserDataFile(userDataText(records))
    const link = await readLink(new URL((await shareLink(records, 'https://example.org/workbench')) as string).hash)
    for (const [read, shown] of [
      [file, reasonText],
      [link, linkReasonText],
    ] as const) {
      if (read?.ok !== false) throw new Error('not refused')
      expect(read.reason).toMatch(/\nand 997 more problems$/)
      shown(read.reason, { ...german, i18n: germanLingui })
    }
  })

  it('translates the rule text of a refused record in a file, keeping the marks and the path', () => {
    const entry = {
      kind: 'shootingLogEntry',
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Range day',
      saved: '2026-01-01T00:00:00.000Z',
      data: {
        date: '2026-01-01',
        rounds: 30,
        load: 'user:00000000-0000-4000-8000-000000000002',
        ammunition: 'Factory 9 mm Luger',
      },
    }
    const read = parseUserDataFile(userDataText([entry] as never))
    if (read.ok) throw new Error('not refused')
    const rule = 'Give a load or factory ammunition, not both.'
    expect(read.reason).toContain(`✖ ${rule}`)
    const shown = reasonText(read.reason, { ...own, i18n: ownLingui })
    expect(shown).toContain('✖ Eine Munition genügt.')
    expect(shown).toContain('→ bei records[0].data')
  })

  it("translates zod's own message of a refused record in a file", () => {
    const entry = {
      kind: 'shootingLogEntry',
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Range day',
      saved: '2026-01-01T00:00:00.000Z',
      data: { date: '2026-01-01', rounds: 'thirty', ammunition: 'Factory 9 mm Luger' },
    }
    const read = parseUserDataFile(userDataText([entry] as never))
    if (read.ok) throw new Error('not refused')
    expect(read.reason).toContain('✖ Invalid input: expected number, received string')
    const shown = reasonText(read.reason, { ...own, i18n: ownLingui })
    expect(shown).toContain('✖ erwartet Zahl, erhalten Text')
  })

  it('translates for the Proxy of the instance that useLingui hands out', () => {
    expect(translateMessage('Invalid ISO date', new Proxy(markerLingui, {}))).toBe('MAPPED')
  })

  it('matches each message of the installed zod that the table covers to its template', () => {
    const either = z.discriminatedUnion('k', [z.object({ k: z.literal('a') }), z.object({ k: z.literal('b') })])
    const cases: [string, z.ZodType, unknown][] = [
      ['coreMessage.zod.invalidInput', z.union([z.number(), z.boolean()]), 'x'],
      ['coreMessage.zod.isoDate', z.iso.date(), 'x'],
      ['coreMessage.zod.isoDatetime', z.iso.datetime(), 'x'],
      ['coreMessage.zod.url', z.url(), 'x'],
      ['coreMessage.zod.invalidType', z.number(), 'x'],
      ['coreMessage.zod.invalidValue', z.literal('a'), 'b'],
      ['coreMessage.zod.invalidOption', z.enum(['a', 'b']), 'c'],
      ['coreMessage.zod.tooBigBelow', z.number().lt(1), 1],
      ['coreMessage.ladder.tooBig', z.number().lte(1), 2],
      ['coreMessage.zod.intTooBig', z.int(), 1e16],
      ['coreMessage.zod.intTooSmall', z.int(), -1e16],
      ['coreMessage.zod.tooSmall', z.number().gte(1), 0],
      ['coreMessage.zod.tooSmallAbove', z.number().gt(0), 0],
      ['coreMessage.zod.tooLong', z.string().max(2), 'abc'],
      ['coreMessage.zod.tooShort', z.string().min(2), 'a'],
      ['coreMessage.zod.tooMany', z.array(z.number()).max(1), [1, 2]],
      ['coreMessage.zod.tooFew', z.array(z.number()).min(1), []],
      ['coreMessage.zod.unknownKey', z.strictObject({}), { a: 1 }],
      ['coreMessage.zod.unknownKeys', z.strictObject({}), { a: 1, b: 2 }],
      ['coreMessage.zod.startsWith', z.string().startsWith('a'), 'b'],
      ['coreMessage.zod.pattern', z.string().regex(/^a$/), 'b'],
      ['coreMessage.zod.discriminator', either, { k: 'c' }],
    ]
    const idLingui = setupI18n({
      locale: 'de-x-id',
      messages: { 'de-x-id': Object.fromEntries(coreMessages.map(({ id }) => [id, id])) },
    })
    installCoreMessages(idLingui, {}, 'de')
    for (const [id, schema, input] of cases) {
      const message = schema.safeParse(input).error?.issues[0]?.message ?? ''
      expect(translateMessage(message, idLingui), message).toBe(id)
    }
    const typeLingui = setupI18n({
      locale: 'de-x-type',
      messages: {
        'de-x-type': {
          ...Object.fromEntries(coreMessages.map(({ id }) => [id, 'TYPE'])),
          'coreMessage.zod.invalidType': [['expected'], ' / ', ['received']],
        },
      },
    })
    installCoreMessages(typeLingui, {}, 'de')
    const types: [z.ZodType, unknown][] = [
      [z.number(), 'x'],
      [z.int(), null],
      [z.string(), 1],
      [z.boolean(), []],
      [z.array(z.number()), {}],
      [z.object({}), undefined],
      [z.number(), true],
      [z.tuple([z.number()]), 'x'],
    ]
    for (const [schema, input] of types) {
      const message = schema.safeParse(input).error?.issues[0]?.message ?? ''
      expect(translateMessage(message, typeLingui), message).toBe('TYPE / TYPE')
    }
  })

  it('leaves a long text as it is without matching it', () => {
    const text = 'x'.repeat(1_000_000)
    expect(translateMessage(text, germanLingui)).toBe(text)
  })

  it('prefers the most specific template', () => {
    expect(translateMessage('range must be positive', ownLingui)).toBe('Entfernung zu klein')
    expect(translateMessage('qx range', ownLingui)).toBe('Entfernung von qx')
    expect(translateMessage('range 12', ownLingui)).toBe('Entfernung 12')
    expect(translateMessage('prior qx must be positive', ownLingui)).toBe('Prior qx zu klein')
  })

  it('fills the values: a code or a message inside a message, a label, a number, a status', () => {
    expect(translateMessage('interior: stuck', ownLingui)).toBe('Innen: steckt')
    expect(translateMessage('truing: unreachable (range 500 m not reached)', ownLingui)).toBe(
      'Truing: unerreichbar (500 m verfehlt)',
    )
    expect(translateMessage('zero range 5 m not reached (apex)', ownLingui)).toBe('Fleck 5 m verfehlt (Scheitel)')
    expect(translateMessage('Enter a number for Qx label.', ownLingui)).toBe('Zahl für Qx label.')
    // a value that is a label of the catalogue is translated too
    expect(translateMessage('Enter a number for Pressure.', ownLingui)).toBe('Zahl für Druck.')
    // a number takes the decimal mark of the language, a name keeps its point
    expect(translateMessage('ladder charge 0.0025 kg must be above 0', ownLingui)).toBe('Ladung 0,0025 kg zu klein')
    expect(translateMessage('bullet 6.5 Creedmoor has no length', ownLingui)).toBe('Geschoss 6.5 Creedmoor ohne Länge')
    expect(translateMessage('Error 503.', ownLingui)).toBe('Fehler 503.')
  })

  it('gives English text back unchanged under the English translator', () => {
    for (const text of ['interior: stuck', 'ladder charge 0.0025 kg must be above 0', 'busy']) {
      expect(translateMessage(text, englishLingui)).toBe(text)
    }
  })
})

describe('reason codes', () => {
  /** The members of the string union `name` of a package source file, given from `packages/`. */
  const union = (file: string, name: string) => {
    const source = readFileSync(new URL(`../../../packages/${file}`, import.meta.url), 'utf8')
    const start = source.indexOf(`type ${name} =`)
    expect(start, `${file}: ${name}`).toBeGreaterThan(-1)
    const body = source.slice(start, source.indexOf('\n\n', start))
    return [...body.matchAll(/'([\w-]+)'/g)].map((m) => m[1] ?? '')
  }

  const reasons = [
    ...union('ballistics/src/exterior/truing.ts', 'TruingReason'),
    ...union('ballistics/src/interior/model.ts', 'InteriorReason'),
    ...union('ballistics/src/interior/charge-solver.ts', 'ChargeRefusal'),
    ...union('ballistics/src/interior/fit.ts', 'PowderFitReason'),
    ...union('ballistics/src/exterior/range-strings.ts', 'WeakReason'),
    // set where the reason is not a union: a range case, the API's 422 and 503 answers
    'outsideModel',
    'nonFinite',
    'outputTooLarge',
    'missingValues',
    'timeout',
    'busy',
    // the reason of a limit that is not compared: no value, or the measuring method
    'noValue',
    ...pressureMethod.options,
    // where a zero search stopped
    'apex',
    'atmosphere',
    'maxTime',
    'yaw',
    'done',
  ]

  it('reads the unions of the sources', () => {
    expect(union('ballistics/src/exterior/truing.ts', 'TruingReason')).toContain('step-budget')
    expect(union('ballistics/src/interior/charge-solver.ts', 'ChargeRefusal')).toContain('toleranceNotReached')
    expect(union('ballistics/src/interior/model.ts', 'InteriorReason')).toEqual([
      'input',
      'chamberVolume',
      'noShotStart',
      'stuck',
      'integration',
      'maxTime',
    ])
  })

  it('maps each reason', () => {
    for (const reason of new Set(reasons)) {
      expect(translateMessage(reason, markerLingui), reason).toBe('MAPPED')
    }
  })
})

describe('the warnings of an interior answer', () => {
  it('has a message for every code the API lists', async () => {
    const doc = JSON.stringify(await buildOpenApi())
    const found = /"enum":\[("limitExceeded"[^\]]*)\]/.exec(doc)?.[1]
    const codes = (found ?? '').split(',').map((c) => JSON.parse(c) as string)
    expect(codes.length).toBeGreaterThan(5)
    expect(Object.keys(warningMessages).sort(byText)).toEqual([...codes].sort(byText))
    // the code table has the type of the API's codes
    const same: Equal<WarningCode, Warning['code']> = true
    expect(same).toBe(true)
  })

  const range = (cases: { maxPressure: number | null; reason?: string }[]) =>
    ({
      quantity: 'maxPressure',
      nominalPressure: 4.2e8,
      lowPressure: 3.9e8,
      highPressure: 4.4e8,
      complete: cases.every((c) => c.maxPressure !== null),
      tolerances: {},
      cases: cases.map((c) => ({ input: 'charge', side: 1, ...c })),
    }) as unknown as Parameters<typeof limitCheck>[0]
  const sheet = (method: 'transducer' | 'crusher', value: number) =>
    ({
      id: 'test-cartridge',
      name: 'Test Cartridge 6.5',
      published: '2020-01-01',
      revised: '2021-02-03',
      pressureMethod: method,
      provenance: { kind: 'published', sources: [{ title: 'Test sheet' }] },
      values: [{ symbol: 'Pmax', value }],
    }) as unknown as NonNullable<Parameters<typeof limitCheck>[1]>
  const done = [{ maxPressure: 4e8 }]
  const small = (startPressure: number, ignitionPressure: number) => ({
    result: { maxMeanPressure: 1e6 },
    load: {
      startPressure,
      ignitionPressure,
      barrel: { length: 0.6, twist: 0.3 },
      bullet: { mass: 0.01 },
    },
  })

  /** The warnings the API writes, from its own limit check. */
  const produced: Warning[] = [
    ...limitCheck(range(done), undefined).warnings,
    ...limitCheck(range(done), sheet('crusher', 3800)).warnings,
    // the nominal pressure above the limit, then only the upper end of the range
    ...limitCheck(range(done), sheet('transducer', 3800)).warnings,
    ...limitCheck(range(done), sheet('transducer', 4300)).warnings,
    ...limitCheck(
      range([
        { maxPressure: null, reason: 'input' },
        { maxPressure: null, reason: 'maxTime' },
      ]),
      sheet('transducer', 9000),
    ).warnings,
    ...limitCheck(range(done), sheet('transducer', 9000), small(1e7, 1e6)).warnings,
    ...limitCheck(range(done), sheet('transducer', 9000), small(1e6, 1e7)).warnings,
    // a typed Pmax in place of the sheet's, as above: the nominal, then the upper end of the range
    ...limitCheck(range(done), undefined, undefined, 3800e5).warnings,
    ...limitCheck(range(done), undefined, undefined, 4300e5).warnings,
  ]
  // the load file route writes these with the words of the workbench's own check
  const fromLoadFile = [
    'Simulation: the parameters of Example Fitted were fitted with a bore-resistance law this run cannot apply (missing: boreFriction, engravingPressure); the results are biased.',
    'Simulation: load ratio 1.76 is above 1.71, solid fill 0.64 for this powder; the model is outside the range it was built for.',
    'Simulation: solid fill 0.66 is above 0.64; the model is outside the range it was built for.',
  ]

  it('maps the answer of a load file that lacks values', () => {
    const values = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, 1]))
    const all = missingValuesAnswer({}, [])?.payload.missing.map((m) => m.key) ?? []
    expect(all.length).toBeGreaterThan(2)
    for (const keys of [all, all.slice(1)]) {
      const message = missingValuesAnswer(values(all.filter((k) => !keys.includes(k))), [])?.payload.message
      expect(translateMessage(message ?? '', markerLingui), message).toBe('MAPPED')
      expect(translateMessage(message ?? '', englishLingui)).toBe(message)
    }
    const one = missingValuesAnswer(values(all.slice(1)), [])?.payload.message ?? ''
    expect(one).toMatch(/lacks 1 value:/)
    expect(translateMessage(one, markerLingui), one).toBe('MAPPED')
  })

  it('writes the load ratio warning with the words of the API', () => {
    // the warning of a load file run is built inside a function that needs a catalogue: its words are read from the source
    const source = readFileSync(new URL('../../../packages/use-cases/src/simulate.ts', import.meta.url), 'utf8')
    expect(source).toContain(`solid fill \${fill.toFixed(2)} is above \${solidFillLimit}`)
    expect(source).toContain(
      `load ratio \${ratio.toFixed(2)} is above \${fillLoadRatioLimit(density, bulkDensity).toFixed(2)}, solid fill \${solidFillLimit} for this powder`,
    )
    expect(source).toContain('; the model is outside the range it was built for.')
    expect(source).toContain('advisoryRule.loadRatioHigh')
  })

  it('maps every rule of the registry', () => {
    for (const { name } of Object.values(advisoryText)) {
      expect(translateMessage(name, markerLingui), name).toBe('MAPPED')
    }
  })

  it('keeps the refusal templates of use-cases/advisories in step with refusal-words.ts', () => {
    for (const [code, text] of Object.entries(refusalTemplates)) {
      expect(refusalWords[code]?.message, code).toBe(text)
    }
  })

  it('maps each message of the API and keeps English as it is', () => {
    for (const text of [...produced.map((w) => w.message), ...fromLoadFile]) {
      expect(translateMessage(text, markerLingui), text).toBe('MAPPED')
      expect(translateMessage(text, englishLingui), text).toBe(text)
    }
  })
})

describe('the request failures of the app', () => {
  const sentences = [
    'The model refused the load. The error panel gives the reason.',
    'A data file did not load or the computation failed. Check the connection and retry.',
    'The run passed the time limit.',
    'The lot rows did not answer in 20 s.',
    'The longer run did not answer in 20 s.',
    'Error 404.',
    'simulation, not load data',
    'request does not match the schema',
    'no compute worker could be started',
    'all compute workers are busy',
    'computation did not finish within 15000 ms',
    'internal server error',
  ]

  it('maps each sentence and keeps it in English', () => {
    for (const text of sentences) {
      expect(translateMessage(text, markerLingui), text).toBe('MAPPED')
      expect(translateMessage(text, englishLingui), text).toBe(text)
    }
  })
})

/** The workspaces whose messages can reach the app through the API, with the folder each lives in. */
const folders = {
  statistics: 'packages',
  ballistics: 'packages',
  'use-cases': 'packages',
  api: 'apps',
}

/** The URL of a source given from its workspace, `<workspace>/src/...`. */
const sourceUrl = (file: string) =>
  new URL(`../../../${folders[file.split('/')[0] as keyof typeof folders]}/${file}`, import.meta.url)

/** The package sources whose messages can reach the app through the API. */
const sources = [
  ...Object.keys(folders).flatMap((pkg) =>
    readdirSync(sourceUrl(`${pkg}/src`), {
      recursive: true,
      encoding: 'utf8',
    })
      .filter((f) => f.endsWith('.ts'))
      .map((f) => `${pkg}/src/${f}`),
  ),
]

/** Files whose messages are no fixed text, each with the reason. */
const dynamicFiles: Record<string, string> = {
  'statistics/src/errors.ts': 'the definition of `need` and `InputError`: the message is the argument',
  'use-cases/src/tasks.ts': 'passes the message of another error on',
}

/** Message expressions that are no fixed text, by file and expression, each with the reason. */
const dynamicArguments: { file: string; arg: string; reason: string }[] = [
  {
    file: 'ballistics/src/exterior/trajectory.ts',
    arg: 'name',
    reason: 'a coefficient named by the caller: its name is the text',
  },
  {
    file: 'ballistics/src/interior/load-file.ts',
    arg: 'needed',
    reason: 'a typed issue held in a const: `refusal-words.ts` words its code',
  },
  {
    file: 'use-cases/src/limits.ts',
    arg: 'exceededMessage(l, range)',
    reason: 'the exceeded-limit message: tested above',
  },
  {
    file: 'use-cases/src/load-file.ts',
    arg: 'problem',
    reason: 'the text comes from the schema package',
  },
  {
    file: 'use-cases/src/load-file.ts',
    arg: 'error.message',
    reason: 'the code of a `ValueError`: `refusal-words.ts` words it',
  },
]

/** Messages built from parts that a sample value cannot stand for: the tests of the warnings cover them. */
const compound: { file: string; text: string }[] = [
  { file: 'use-cases/src/limits.ts', text: 'the simulated peak mean pressure' },
  { file: 'use-cases/src/simulate.ts', text: 'the model is outside the range it was built for' },
  // no warning carries this rule text: simulate.ts words the solid fill warning with its values
  { file: 'use-cases/src/advisory-text.ts', text: 'The solid fill is above the limit of the model' },
  { file: 'use-cases/src/load-file.ts', text: 'The load file lacks' },
]

/** The end of the string or template literal that starts at `j`, `${}` parts skipped. */
function skipText(src: string, j: number): number {
  const quote = src[j]
  let k = j + 1
  if (quote !== '`') {
    while (src[k] !== quote) k += src[k] === '\\' ? 2 : 1
    return k + 1
  }
  while (src[k] !== '`') {
    if (src[k] === '\\') k += 2
    else if (src[k] === '$' && src[k + 1] === '{') k = skipBraces(src, k + 2)
    else k++
  }
  return k + 1
}

/** The index after the `}` that closes a `${` whose body starts at `k`. */
function skipBraces(src: string, from: number): number {
  let k = from
  let depth = 1
  while (depth > 0) {
    const c = src[k]
    if (c === '`' || c === "'" || c === '"') {
      k = skipText(src, k)
      continue
    }
    if (c === '{') depth++
    else if (c === '}') depth--
    k++
  }
  return k
}

/** The top level arguments of the call whose arguments start at `from`. */
function callArguments(src: string, from: number): string[] {
  const args: string[] = []
  let depth = 0
  let start = from
  let j = from
  for (; j < src.length; j++) {
    const c = src[j] ?? ''
    if (c === "'" || c === '"' || c === '`') j = skipText(src, j) - 1
    else if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) {
      if (depth === 0) break
      depth--
    } else if (c === ',' && depth === 0) {
      args.push(src.slice(start, j).trim())
      start = j + 1
    }
  }
  args.push(src.slice(start, j).trim())
  return args.filter(Boolean)
}

/** The text of a string or template literal with `sample` for each `${...}`; undefined for any other expression. */
function literalText(arg: string, sample: string): string | undefined {
  const quote = arg[0]
  if (!quote || !'\'"`'.includes(quote) || skipText(arg, 0) !== arg.length) return
  let out = ''
  for (let k = 1; k < arg.length - 1; k++) {
    if (arg[k] === '\\') out += arg[++k]
    else if (quote === '`' && arg[k] === '$' && arg[k + 1] === '{') {
      k = skipBraces(arg, k + 2) - 1
      out += sample
    } else out += arg[k]
  }
  return out
}

const calls =
  /\b(?:need|new InputError|new ValueError|new ComputeTimeout|new ComputeBusy|issue)\(|\bmessage: (?=['"`])/g

interface Found {
  where: string
  text: string
}

/** The message of the call that `match` found in `src`: the second argument of `need`, `ValueError` and `issue`, else the first. */
function messageOf(src: string, match: RegExpMatchArray): string | undefined {
  const args = callArguments(src, (match.index ?? 0) + match[0].length)
  return /^(?:need|new ValueError|issue)\(/.test(match[0]) ? args[1] : args[0]
}

/** The messages of every source, with `sample` for each value; a message that is no fixed text is marked. */
function scan(sample: string): Found[] {
  const found: Found[] = []
  for (const file of sources) {
    const src = readFileSync(sourceUrl(file), 'utf8')
    for (const match of src.matchAll(calls)) {
      const where = `${file}:${src.slice(0, match.index).split('\n').length}`
      const arg = messageOf(src, match)
      // a typed issue: `refusal-words.ts` words its code
      if (arg?.includes('code:')) continue
      const text = arg === undefined ? undefined : literalText(arg, sample)
      if (text !== undefined) found.push({ where, text })
      else if (!(file in dynamicFiles || dynamicArguments.some((d) => d.file === file && d.arg === arg)))
        found.push({ where, text: `<not a fixed text> ${arg ?? ''}` })
    }
  }
  return found.filter((f) => !compound.some((c) => f.where.startsWith(c.file) && f.text.includes(c.text)))
}

const unmapped = (sample: string) =>
  scan(sample)
    .filter((f) => translateMessage(f.text, markerLingui) !== 'MAPPED')
    .map((f) => `${f.where}: ${f.text}`)

describe('the messages of the packages', () => {
  it('reads the sources', () => {
    const texts = scan('7').map((f) => f.text)
    expect(texts.length).toBeGreaterThan(20)
    const files = scan('7').map((f) => f.where)
    expect(files.some((w) => w.startsWith('use-cases/src/'))).toBe(true)
    expect(files.some((w) => w.startsWith('api/src/'))).toBe(true)
    expect(texts).toContain('Unknown field')
  })

  it('maps every message of the packages and the API', () => {
    expect(unmapped('7')).toEqual([])
  })

  it('maps a message whatever its values are', () => {
    for (const sample of ['0.5', 'a-b', '1e-9', 'x (y)']) expect(unmapped(sample), sample).toEqual([])
  })

  it('keeps every message as it is in English', () => {
    for (const f of scan('0.5')) expect(translateMessage(f.text, englishLingui), f.where).toBe(f.text)
  })
})
