import { createHash } from 'node:crypto'

/** The three held-out groups of cartridges. */
export const splits = ['test', 'validation', 'training'] as const

/** One of {@link splits}. */
export type Split = (typeof splits)[number]

/** Hashed before the cartridge id, so that it names the rule a result was split by; the test split of the rule without a salt was read for several model versions (`apps/docs/docs/research/validation-split-salt.md`). */
export const splitSalt = '2026-11-12'

/** The first byte of the SHA-256 of `salt`, a colon and the lower-case `id` (UTF-8). */
const firstByte = (salt: string, id: string) =>
  createHash('sha256').update(`${salt}:${id.toLowerCase()}`, 'utf8').digest()[0] ?? 0

/** By the first byte of the SHA-256 of {@link splitSalt}, a colon and its lower-case id (UTF-8): 0 to 50 test, 51 to 101 validation, 102 to 255 training (about 20 %, 20 % and 60 %); a row has the split of its cartridge, so no cartridge is in two splits. */
export function splitOf(cartridgeId: string): Split {
  const first = firstByte(splitSalt, cartridgeId)
  if (first <= 50) return 'test'
  return first <= 101 ? 'validation' : 'training'
}

/** Hashed before the powder id, so that it names the rule a powder split was made by. */
export const powderSplitSalt = '2026-12-10'

/** The two halves of the powders: `fit` fits a term shared by the powders of a cartridge, `held` scores it. */
export type PowderHalf = 'fit' | 'held'

/** By the first byte of the SHA-256 of {@link powderSplitSalt}, a colon and its lower-case id (UTF-8): 0 to 127 `fit`, 128 to 255 `held`; a row has the half of its powder. */
export const powderHalfOf = (powderId: string): PowderHalf =>
  firstByte(powderSplitSalt, powderId) <= 127 ? 'fit' : 'held'
