import { useLingui } from '@lingui/react'
import { Button, TextInput } from '@mantine/core'
import { Search } from 'lucide-react'
import { useRef, useState } from 'react'
import Link from '@/platform/link.tsx'
import { loadEnglish } from '../i18n/lingui.ts'
import { controlSize } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/bullet-cartridges.json' with { type: 'json' }
import { Panel } from './panel.tsx'
import { ScrollRegion } from './scroll-region.tsx'

loadEnglish(englishMessages)

/** The links shown before Show all, so a bullet that fits 80 cartridges does not fill the page. */
const firstShown = 10

/** The cartridges the bullet fits by their CIP values (`fitsOf` in `bullet-fit.ts`); nothing when none. */
export function BulletCartridges({ fits }: { fits: { id: string; name: string }[] }) {
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  const { i18n } = useLingui()
  if (fits.length === 0) return null
  const needle = q.trim().toLowerCase()
  const shown = needle ? fits.filter((c) => c.name.toLowerCase().includes(needle)) : fits
  const cut = !all && !needle && fits.length > firstShown
  return (
    <Panel
      id="record-cartridges"
      title={/*i18n*/ { id: 'bulletRecord.cartridges', message: 'Cartridges' }}
      translated
      className="bullet-cartridges"
    >
      <TextInput
        className="field-search"
        type="search"
        size={controlSize.row.input}
        aria-label={i18n._({ id: 'bulletRecord.filterLabel', message: 'Filter the cartridges' })}
        placeholder={i18n._({ id: 'bulletRecord.filter', message: 'Filter cartridges' })}
        leftSection={<Search aria-hidden="true" />}
        value={q}
        onChange={(e) => setQ(e.currentTarget.value)}
      />
      <ScrollRegion label={i18n._({ id: 'bulletRecord.cartridgeList', message: 'Cartridge list' })}>
        <ul ref={list} aria-labelledby="record-cartridges">
          {fits.map((c, i) => (
            // left out by the filter or Show all on screen, printed
            <li
              key={c.id}
              data-off={shown.includes(c) && !(cut && i >= firstShown) ? undefined : true}
            >
              <Link href={`/cartridges/${encodeURIComponent(c.id)}`}>{c.name}</Link>
            </li>
          ))}
        </ul>
      </ScrollRegion>
      {cut && (
        <Button
          variant="subtle"
          size={controlSize.row.button}
          className="screen-only"
          onClick={() => {
            setAll(true)
            // the button goes: focus moves to the first link it showed
            requestAnimationFrame(() => list.current?.querySelectorAll('a')[firstShown]?.focus())
          }}
        >
          {i18n._({
            id: 'bulletRecord.showAll',
            message: 'Show all {count}',
            values: { count: fits.length },
          })}
        </Button>
      )}
      {shown.length === 0 && (
        <p className="record-note">
          {i18n._({
            id: 'bulletRecord.noCartridge',
            message: 'No cartridge matches {query}.',
            values: { query: q.trim() },
          })}
        </p>
      )}
    </Panel>
  )
}
