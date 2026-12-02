import type { LinguiSay } from '../i18n/translate.ts'
import { refusalText, translateMessage } from './core-messages.ts'
import { WordedError } from './worded-error.ts'

/** How to word a thrown value where it shows: a `WordedError`'s own wording, else its refusal or message through the message table. */
export const thrownSay = (e: unknown): LinguiSay =>
  e instanceof WordedError ? e.say : (_, i18n) => translateMessage(refusalText(e), i18n)
