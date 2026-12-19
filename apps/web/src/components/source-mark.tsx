import { Badge } from '@astryxdesign/core/Badge'
import { Link as AstryxLink } from '@astryxdesign/core/Link'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { useLingui } from '@lingui/react'
import { Database, Library, User } from 'lucide-react'
import { loadEnglish } from '../i18n/lingui.ts'
import { type ListedSet, setOfRecord, useDataSets } from '../lib/data-sets.ts'
import { type Origin, originName } from '../lib/sources.ts'
import englishMessages from '../locales/en/components/source-mark.json' with { type: 'json' }

loadEnglish(englishMessages)

export const licenseUrl = (license: string) => `https://spdx.org/licenses/${license}.html`

/** The full name of a data set as the mark speaks it: its title and license. */
function setName(i18n: ReturnType<typeof useLingui>['i18n'], set: ListedSet) {
  return set.license
    ? i18n._({
        id: 'sourceMark.setName',
        message: '{title}, license {license}',
        values: { title: set.title, license: set.license },
      })
    : set.title
}

/** A record's source as one Astryx badge: icon and short name, full name for screen readers and on hover. */
export function SourceMark({
  origin,
  sets,
  ml,
  checked = false,
}: {
  origin: Origin
  sets: readonly ListedSet[]
  ml?: string | number | undefined
  /** A set's bullet checked against a real bullet (`checkedBullet`). */
  checked?: boolean | undefined
}) {
  const { i18n } = useLingui()
  const set = sets.find((s) => s.id === origin)
  const own = origin === 'rangefoundry' || origin === 'user'
  // a set this build does not list (yet) is named by its id
  const short = set?.label ?? (origin === 'rangefoundry' ? 'RF' : own ? originName(i18n, origin) : origin)
  const name = set ? setName(i18n, set) : originName(i18n, origin, sets)
  const full = checked
    ? i18n._({
        id: 'sourceMark.checkedName',
        message: '{name}; checked against a real bullet by a user of the source',
        values: { name },
      })
    : name
  const Icon = origin === 'rangefoundry' ? Library : origin === 'user' ? User : Database
  const variant = origin === 'rangefoundry' ? 'neutral' : origin === 'user' ? 'blue' : 'info'
  const marginInlineStart = typeof ml === 'number' ? `${ml}px` : ml === 'xs' ? 'var(--space-xs)' : ml
  return (
    <Tooltip content={full}>
      <span
        className="source-badge"
        data-origin={own ? origin : 'set'}
        style={marginInlineStart !== undefined ? { marginInlineStart } : undefined}
      >
        <Badge
          variant={variant}
          icon={<Icon size={12} aria-hidden="true" />}
          label={
            <>
              <span aria-hidden="true">
                {checked
                  ? i18n._({
                      id: 'sourceMark.checked',
                      message: '{label}, checked',
                      values: { label: short },
                    })
                  : short}
              </span>
              <span className="visually-hidden">{full}</span>
            </>
          }
        />
      </span>
    </Tooltip>
  )
}

/** The source of the catalogue record `<list>/<id>`: the data set its id prefix names among the listed ones, else RangeFoundry. */
export function useRecordSource(list: string, id: string) {
  const { listed } = useDataSets()
  const set = setOfRecord(listed, list, id)
  return { origin: set?.id ?? 'rangefoundry', set, listed }
}

/** The mark of the catalogue record `<list>/<id>`, as `useRecordSource` finds its source. */
export function RecordSourceMark({ list, id, checked }: { list: string; id: string; checked?: boolean | undefined }) {
  const { origin, listed } = useRecordSource(list, id)
  return <SourceMark origin={origin} sets={listed} checked={checked} />
}

/** The credit a data set's records carry where they are shown: whose records, the license with its link, and that they were converted. */
export function SetCredit({ set }: { set: ListedSet }) {
  const { i18n } = useLingui()
  return (
    <p className="set-credit">
      {i18n._({
        id: 'sourceMark.credit',
        message: "From {title}, converted to this app's record format.",
        values: { title: set.title },
      })}{' '}
      {set.license && (
        <AstryxLink href={licenseUrl(set.license)} target="_blank" rel="noreferrer" hasUnderline>
          {i18n._({
            id: 'sourceMark.license',
            message: 'License {license}',
            values: { license: set.license },
          })}
        </AstryxLink>
      )}
    </p>
  )
}
