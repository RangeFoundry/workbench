import type { I18n } from '@lingui/core'
import { loadEnglish } from '../i18n/lingui.ts'
import type { ParsedNumber } from '../i18n/number.ts'
import englishMessages from '../locales/en/lib/ambiguous-number.json' with { type: 'json' }

loadEnglish(englishMessages)

/** The message for a {@link ParsedNumber} that is ambiguous, in the language of `i18n`. */
export const ambiguousMessage = (p: Extract<ParsedNumber, { kind: 'ambiguous' }>, i18n: I18n) =>
  i18n._(
    'ambiguousNumber.message',
    { decimal: p.decimal, grouped: p.grouped },
    {
      message:
        'Ambiguous: write {decimal, decimal} for a decimal or {grouped, decimal} for a whole number.',
    },
  )
