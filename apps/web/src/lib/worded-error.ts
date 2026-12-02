import { linguiOf } from '../i18n/lingui.ts'
import { english, type LinguiSay } from '../i18n/translate.ts'
import { errorText } from './error-text.ts'

/** An error worded where it shows, so a stored one follows a language switch; its message is the English, worded when read, so throwing loads no catalog. */
export class WordedError extends Error {
  constructor(readonly say: LinguiSay) {
    super()
    Object.defineProperty(this, 'message', { get: () => say(english.t, linguiOf('en')) })
  }
}

/** How to word a thrown value where it shows: a `WordedError`'s own wording, else its message as it is. */
export const sayError = (e: unknown): LinguiSay =>
  e instanceof WordedError ? e.say : () => errorText(e)
