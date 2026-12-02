/** What a failed write to the browser store says, per kind of failure (`storageFailure`). */
import { type StorageFailure, storageFailure } from '@/platform/user-store.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { errorText } from './error-text.ts'

const messages: Record<StorageFailure, Message> = {
  quota: msg(
    'The browser storage for this page is full, so this was not saved. Export all keeps a copy in a file; then delete records or photos you no longer need.',
  ),
  refused: msg(
    'The browser store holds data of another version of this app, so this was not saved. Reload the page.',
  ),
  unavailable: msg(
    'This browser keeps no data for this page (a private window or blocked site data), so this was not saved. Open the page in a normal window with site data allowed.',
  ),
}

// Export all writes only stored records, so an open edit the store refused is kept with Save as
const editMessages: Record<StorageFailure, Message> = {
  quota: msg(
    'The browser storage for this page is full, so this edit was not saved. Save as… writes it to a file; then delete records or photos you no longer need, and the next edit is saved here again.',
  ),
  refused: msg(
    'The browser store holds data of another version of this app, so this edit was not saved. Save as… writes it to a file; then reload the page.',
  ),
  unavailable: msg(
    'This browser keeps no data for this page (a private window or blocked site data), so this edit was not saved. Save as… writes it to a file; to keep records here, open the page in a normal window with site data allowed.',
  ),
}

/** The message of `kind`. */
export const storageFailureMessage = (kind: StorageFailure) => messages[kind]

/** The message of `kind` for an open record's edit, which only its editor holds. */
export const editFailureMessage = (kind: StorageFailure) => editMessages[kind]

/** The message of a store failure, also when `e` carries it as its English text (a worker's answer); undefined for any other error. */
export function storageMessageOf(e: unknown): Message | undefined {
  const kind = storageFailure(e)
  if (kind) return messages[kind]
  const text = typeof e === 'string' ? e : errorText(e)
  return Object.values(messages).find((m) => m === text)
}

/** The text of a failed store write: its kind's message in the language of `t`, else the error's own message. */
export function storeErrorText(e: unknown, t: Translator['t']) {
  const m = storageMessageOf(e)
  return m ? t(m) : errorText(e)
}
