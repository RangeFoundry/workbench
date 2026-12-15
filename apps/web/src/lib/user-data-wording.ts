/** The texts of the file flows about a user data file: why it was not read, and the references it holds that the browser lacks. */

import type { I18n } from '@lingui/core'
import { checkUserRefs, type UserRecord } from '@rangefoundry/schema'
import { loadEnglish, ungrouped } from '../i18n/lingui.ts'
import type { Translator } from '../i18n/translate.ts'
import englishMessages from '../locales/en/lib/user-data-wording.json' with { type: 'json' }
import { translateMessage } from './core-messages.ts'
import {
  maxFileBytes,
  notDataFileMessage,
  notJsonMessage,
  sqliteNotLoadedMessage,
  tooLargeMessage,
} from './user-data.ts'

loadEnglish(englishMessages)

/** A file's text in the language shown, with the Lingui messages that word a message of the packages. */
export type Wording = Pick<Translator, 't' | 'tn'> & { i18n: I18n }

/** A `reason` of a file that was not read, in the language of `i18n`: the app's own four, else a message of the packages. */
export function reasonText(reason: string, { i18n }: Wording) {
  if (reason === tooLargeMessage)
    return i18n._({
      id: 'userData.tooLarge',
      message: 'The file is larger than {size} MB.',
      values: { size: maxFileBytes / 1e6 },
    })
  if (reason === notJsonMessage) return i18n._({ id: 'userData.notJson', message: 'The file is not JSON.' })
  if (reason === notDataFileMessage)
    return i18n._({
      id: 'userData.notDataFile',
      message: 'The file is not a RangeFoundry data file.',
    })
  if (reason === sqliteNotLoadedMessage)
    return i18n._({
      id: 'userData.sqliteNotLoaded',
      message: 'The SQLite reader did not load. Check the connection and read the file again.',
    })
  // zod's `✖` and `→ at` lines, then the problem count on the last line only: no `m` flag, since a key in the file may carry a line of its own into a message.
  if (!/^(?:\w+: )?✖ /.test(reason)) return translateMessage(reason, i18n)
  // a converted load file puts the record kind before the first line
  return reason
    .replace(
      /^(\w+: )?✖ (.+)$/gm,
      (_, kind: string | undefined, message: string) => `${kind ?? ''}✖ ${translateMessage(message, i18n)}`,
    )
    .replace(
      /^ {2}→ at (.+)$/gm,
      (_, path: string) => `  ${i18n._({ id: 'userData.at', message: '→ at {path}', values: { path } })}`,
    )
    .replace(
      /\nand (\d+) more problems?$/,
      (_, n: string) =>
        `\n${i18n._(
          'userData.moreProblems',
          { count: Number(n) },
          {
            message: '{count, plural, one {and # more problem} other {and # more problems}}',
            formats: ungrouped,
          },
        )}`,
    )
}

/** Empty when all resolve. */
export function refNote(opened: UserRecord[], stored: UserRecord[], i18n: I18n): string {
  const ids = new Set(opened.map((r) => r.id))
  const name = new Map(opened.map((r) => [r.id, r.name]))
  const all = [...opened, ...stored.filter((r) => !ids.has(r.id))]
  const lines = checkUserRefs(all)
    .filter((d) => ids.has(d.record))
    .map((d) =>
      i18n._({
        id: 'userData.notInBrowser',
        message: '{name}: the {field} {target} is not in this browser',
        values: { name: name.get(d.record) ?? '', field: d.field, target: d.target },
      }),
    )
  return lines.length
    ? i18n._({
        id: 'userData.notFound',
        message: 'Not found: {list}.',
        values: { list: lines.join('; ') },
      })
    : ''
}
