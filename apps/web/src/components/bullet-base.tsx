import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { baseTypes } from '@rangefoundry/schema'
import { RotateCcw } from 'lucide-react'
import { useTranslation } from '../i18n/language.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { type BaseType, baseDimensionKeys, baseTypeKey, boatTailed, hollowBased } from '../lib/bullet.ts'
import { rawWording } from '../lib/record-values.ts'
import { sayLingui } from '../lib/wording.ts'
import { useLoad } from './workbench-context.ts'

/** The hollow bases get shorter names: the select is too narrow for the full type name. */
const shortLabels: Record<string, Message> = {
  'conical-hollow-base': msg('hollow cone'),
  'rounded-hollow-base': msg('hollow round'),
}

/** A form's name: the German word, in English the type with spaces. */
function label(type: string, t: Translator['t'], i18n: I18n) {
  const short = shortLabels[type]
  if (short) return t(short)
  const word = sayLingui(i18n, rawWording(type))
  return word === type ? type.replaceAll('-', ' ') : word
}

/** The typed base dimensions a base form cannot have. */
function foreignKeys(type: BaseType | undefined) {
  return baseDimensionKeys.filter((key) =>
    key === 'bulletCavityDiameter' || key === 'bulletCavityDepth' ? !hollowBased(type) : !boatTailed(type),
  )
}

/** A new form drops the typed dimensions it cannot have; the record's own form drops the typed form. */
export function BaseFormField() {
  const { bulletRecord, bulletBaseType, baseChanged, setTypedBullet, markChanged, resetKeys } = useLoad()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  if (!bulletRecord) return null
  const recorded = bulletRecord.base?.type
  const restore = t('Reset {label} to the record value {value}', {
    label: t('Base type'),
    value: recorded ? label(recorded, t, i18n) : t('Not given'),
  })
  const options = [
    ...(recorded ? [] : [{ value: '', label: t('Not given') }]),
    ...baseTypes.options.map((o) => ({ value: o, label: label(o, t, i18n) })),
  ]
  const desc =
    bulletRecord.nameOnly === true && !recorded && !bulletBaseType
      ? t('Not in this record, which only names the bullet: choose the base type.')
      : undefined
  return (
    <div className="astryx-field-row">
      <Selector
        size="sm"
        label={t('Base type')}
        {...(desc !== undefined && { description: desc })}
        value={bulletBaseType ?? recorded ?? ''}
        options={options}
        {...(baseChanged && {
          startIcon: (
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              label={restore}
              tooltip={restore}
              icon={<RotateCcw size={14} aria-hidden="true" />}
              onClick={() => resetKeys([baseTypeKey])}
            />
          ),
        })}
        onChange={(next) => {
          const type = baseTypes.safeParse(next ?? '').data
          const foreign = foreignKeys(type)
          markChanged()
          setTypedBullet((f) => {
            const kept = Object.fromEntries(
              Object.entries(f).filter(([k]) => k !== baseTypeKey && !foreign.includes(k)),
            )
            return type && type !== recorded ? { ...kept, [baseTypeKey]: { text: type, si: undefined } } : kept
          })
        }}
      />
    </div>
  )
}
