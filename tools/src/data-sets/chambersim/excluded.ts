import { z } from 'zod'
import { type KeyKind, keyText } from './convert.ts'
import { entryKey, keyKinds } from './ledger.ts'

const text = z.string().min(1)

/** `excluded.json` of a set: source keys removed on request, each with the reason and the request issue. */
export const exclusions = z.array(
  z.strictObject({
    kind: z.enum(keyKinds),
    maker: text,
    name: text,
    lot: text.optional(),
    reason: text,
    request: z.url({ protocol: /^https$/ }),
  }),
)

/** The key texts of `list` by kind. */
export function excludedKeys(list: z.infer<typeof exclusions>): Record<KeyKind, Set<string>> {
  const keys = (kind: KeyKind) =>
    new Set(list.filter((e) => e.kind === kind).map((e) => keyText(entryKey(e))))
  return { bullets: keys('bullets'), powders: keys('powders') }
}
