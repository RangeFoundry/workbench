import type { I18n, MessageDescriptor } from '@lingui/core'
import type { PowderConfidence, PowderFitLabel, PressureModelError } from '@rangefoundry/ballistics'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { formatNumber } from '../i18n/number.ts'
import englishMessages from '../locales/en/lib/powder-confidence-text.json' with { type: 'json' }

loadEnglish(englishMessages)

const labels: Record<PowderFitLabel, MessageDescriptor> = {
  tight: /*i18n*/ { id: 'powderConfidence.tight', message: 'tight' },
  moderate: /*i18n*/ { id: 'powderConfidence.moderate', message: 'moderate' },
  loose: /*i18n*/ { id: 'powderConfidence.loose', message: 'loose' },
}

/** The pressure confidence label of a saved or active powder fit, as displayed to a handloader. */
export interface StoredPowderConfidence {
  label: PowderFitLabel
  modelError?: PressureModelError | undefined
}

/** One-word pressure label (`tight`, `moderate`, `loose`) in the locale of `i18n`. */
const pressureLabelWord = (label: PowderFitLabel, i18n: I18n = linguiOf('en')) =>
  i18n._(labels[label])

/** The tuning screen line naming the pressure label, the fixed-input spread and the model error it includes. */
export function tunePressureLine(confidence: PowderConfidence, i18n: I18n = linguiOf('en')) {
  const label = pressureLabelWord(confidence.label, i18n)
  const input = formatNumber(confidence.inputRelativeHalfWidth * 100, 1, i18n.locale)
  const bound = formatNumber(confidence.modelError.bound * 100, 1, i18n.locale)
  if (confidence.modelError.basis === 'conformal')
    return i18n._({
      id: 'powderConfidence.tuneConformal',
      message:
        'Pressure label: {label} (plus and minus {input} % from inputs; includes +{bound} % conformal pressure upper bound)',
      values: { label, input, bound },
    })
  return i18n._({
    id: 'powderConfidence.tuneHeldOutP90',
    message:
      'Pressure label: {label} (plus and minus {input} % from inputs; includes {bound} % held-out pressure P90 model error)',
    values: { label, input, bound },
  })
}

/** Compact label and model error for table cells such as print rows. */
export function workbenchPressureValue(fit: StoredPowderConfidence, i18n: I18n = linguiOf('en')) {
  const label = pressureLabelWord(fit.label, i18n)
  if (!fit.modelError)
    return i18n._({
      id: 'powderConfidence.valueNoModelError',
      message: '{label} (input spread only, no model error)',
      values: { label },
    })
  const bound = formatNumber(fit.modelError.bound * 100, 1, i18n.locale)
  if (fit.modelError.basis === 'conformal')
    return i18n._({
      id: 'powderConfidence.valueConformal',
      message: '{label} (includes +{bound} % conformal pressure upper bound)',
      values: { label, bound },
    })
  return i18n._({
    id: 'powderConfidence.valueHeldOutP90',
    message: '{label} (includes {bound} % held-out pressure P90 model error)',
    values: { label, bound },
  })
}

/** Full workbench line naming the fitted powder's pressure label and the model error it includes, or stating that none is included. */
export function workbenchPressureNote(fit: StoredPowderConfidence, i18n: I18n = linguiOf('en')) {
  const label = pressureLabelWord(fit.label, i18n)
  if (!fit.modelError)
    return i18n._({
      id: 'powderConfidence.workbenchNoModelError',
      message: 'Fitted powder pressure label: {label} (input spread only, no model error)',
      values: { label },
    })
  const bound = formatNumber(fit.modelError.bound * 100, 1, i18n.locale)
  if (fit.modelError.basis === 'conformal')
    return i18n._({
      id: 'powderConfidence.workbenchConformal',
      message:
        'Fitted powder pressure label: {label} (includes +{bound} % conformal pressure upper bound)',
      values: { label, bound },
    })
  return i18n._({
    id: 'powderConfidence.workbenchHeldOutP90',
    message:
      'Fitted powder pressure label: {label} (includes {bound} % held-out pressure P90 model error)',
    values: { label, bound },
  })
}
