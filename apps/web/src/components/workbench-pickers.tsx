import { Button, Text } from '@mantine/core'
import { shotgunOnly } from '@rangefoundry/schema'
import { useEffect, useMemo, useState } from 'react'
import { basePath } from '@/platform/build-env.ts'
import dynamic from '@/platform/dynamic.tsx'
import Link from '@/platform/link.tsx'
import { useTranslation } from '../i18n/language.ts'
import type { Translator } from '../i18n/translate.ts'
import { apiFetch } from '../lib/api-fetch.ts'
import type { BulletSummary, CartridgeSummary, PowderSummary } from '../lib/api-types.ts'
import { fitOf, summaryFitSource } from '../lib/bullet-fit.ts'
import type { BulletRow } from '../lib/bullet-rows.ts'
import { findBullets } from '../lib/bullet-search.ts'
import type { CartridgeRow } from '../lib/cartridge-rows.ts'
import { bulletIncomplete, completeFirst, powderIncomplete } from '../lib/complete-records.ts'
import { sourceText, useDataSets } from '../lib/data-sets.ts'
import { type FirearmRow, gunPicker } from '../lib/firearm.ts'
import { productLabel } from '../lib/manufacturers.ts'
import { userBulletRows, userRecordId } from '../lib/sources.ts'
import { cartridgeOptionText } from '../lib/standards.ts'
import { controlSize } from '../lib/theme.ts'
import { RecordSearch, useChooser } from './record-search.tsx'
import { useCompleteOnly } from './use-complete-only.ts'
import type { useManufacturerNames } from './use-manufacturer-names.ts'
import { requiredModelKeys } from './workbench-card-fields.ts'
import { useLoad } from './workbench-context.ts'
import { notReached } from './workbench-outcome.ts'

/** The chosen cartridge's name as its pick and its card's head show it. */
function useCartridgeName() {
  const { cartridge, cartridgeDesign } = useLoad()
  const { t } = useTranslation()
  return cartridge?.name ?? (cartridgeDesign ? t('{name} (your design)', { name: cartridgeDesign.name }) : undefined)
}

/** The chosen bullet's name as its pick and its card's head show it. */
function useBulletName() {
  const { bulletLabel, bulletDesign, linkedBullet } = useLoad()
  const { t } = useTranslation()
  if (bulletLabel) return bulletLabel
  if (bulletDesign) return t('{name} (your design)', { name: bulletDesign.name })
  return linkedBullet?.name ? t('{name} (from the link)', { name: linkedBullet.name }) : undefined
}

/** The chosen powder's name, or what stands for it, as its pick and its card's head show it. */
function usePowderName() {
  const { fields, powderLabel, linkedPowder, powderDesign } = useLoad()
  const { t } = useTranslation()
  if (powderDesign) return t('{name} (your design)', { name: powderDesign.name })
  if (powderLabel) return powderLabel
  if (linkedPowder?.name) return t('{name} (from the link)', { name: linkedPowder.name })
  return requiredModelKeys.every((k) => fields[k]?.si !== undefined)
    ? t('Typed model parameters, no powder record')
    : undefined
}

// one module for every chooser, so their shared dialog is one chunk
const BulletSearchDialog = dynamic(() => import('./record-choosers.tsx').then((m) => m.BulletSearchDialog))

const PowderChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.PowderChooser))

const CartridgeChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.CartridgeChooser))

const FirearmChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.FirearmChooser))

/** The Bullet card's picker: the inline quick search, and a button that opens the search dialog. */
export function BulletPicker({ names }: { names: ReturnType<typeof useManufacturerNames> }) {
  const { designs, bulletParams, bulletSize, pickBullet, pickDesign, readDesigns, cartridge, system } = useLoad()
  const { t } = useTranslation()
  const name = useBulletName()
  const dialog = useChooser()
  const [completeOnly] = useCompleteOnly()
  const { listed } = useDataSets()
  const designRows = useMemo(() => userBulletRows(designs), [designs])
  const fit = useMemo(() => (bulletParams ? fitOf(cartridge) : undefined), [bulletParams, cartridge])
  // the card's field and the dialog rank the same way; the list lasts while its inputs do
  const find = useMemo(
    () => (text: string, limit: number) => findBullets(designRows, text, limit, fit),
    [designRows, fit],
  )
  return (
    <>
      <RecordSearch<BulletRow>
        size={controlSize.row.input}
        chevron
        kind="bullets"
        label={t('Search bullets by manufacturer and name')}
        chosen={name ?? t('Search bullets')}
        describe={(b) =>
          b.origin === 'user'
            ? t('{name} (your design)', { name: b.name })
            : missingMark(productLabel(b as BulletSummary, names), bulletIncomplete(b), t)
        }
        detail={(b) => (b.origin === 'user' ? undefined : sourceText(bulletSize(b as BulletSummary), b, listed))}
        arrange={(items) => completeFirst(items, bulletIncomplete, completeOnly)}
        onSelect={(b) => {
          const design = userRecordId(b.id)
          if (design) pickDesign(design)
          else pickBullet(b.id)
        }}
        noneText={t('No bullet found')}
        unreachableText={t(notReached)}
        find={find}
        browse={{
          label: t('Browse bullets'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
      />
      <BulletSearchDialog
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        designs={designRows}
        fit={fit}
        fitName={cartridge?.name}
        system={system}
        onChoose={(row) => {
          const design = userRecordId(row.id)
          if (design) pickDesign(design)
          else pickBullet(row.id)
          dialog.close()
        }}
      />
    </>
  )
}

/** The cartridge search: the browser's cartridge designs in the same list, first. */
export function CartridgePicker() {
  const {
    cartridge,
    cartridgeDesign,
    cartridgeDesigns,
    pickCartridgeDesign,
    searchKey,
    pickCartridge,
    readDesigns,
    system,
  } = useLoad()
  const { t } = useTranslation()
  const name = useCartridgeName()
  const dialog = useChooser()
  const choose = (c: CartridgeRow) => {
    const design = userRecordId(c.id)
    if (design) pickCartridgeDesign(design)
    else pickCartridge({ id: c.id, name: c.name, ...summaryFitSource(c) })
  }
  return (
    <>
      <RecordSearch<CartridgeSummary>
        size={controlSize.row.input}
        chevron
        key={searchKey}
        kind="cartridges"
        name="cartridge-search"
        label={t('Search cartridges by name')}
        picked={!!(cartridge || cartridgeDesign)}
        chosen={name ?? t('Search cartridges')}
        describe={cartridgeOptionText}
        onSelect={choose}
        extra={cartridgeDesigns.map((d) => ({
          id: d.id,
          label: t('{name} (your design)', { name: d.name }),
        }))}
        onExtra={pickCartridgeDesign}
        noneText={t('No cartridge found')}
        none={
          <div className="search-next">
            <Button
              variant="subtle"
              size={controlSize.row.button}
              onClick={(e) => {
                readDesigns()
                // the button goes with the query the dialog clears: focus returns to the field
                dialog.open('', e.currentTarget.closest('.search')?.querySelector('input') ?? undefined)
              }}
            >
              {t('Browse all cartridges')}
            </Button>
            <Button component={Link} href="/cartridges/designer" variant="subtle" size={controlSize.row.button}>
              {t('Design a cartridge')}
            </Button>
          </div>
        }
        unreachableText={t(notReached)}
        browse={{
          label: t('Browse cartridges'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
      />
      <CartridgeChooser
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        designs={cartridgeDesigns}
        system={system}
        onChoose={(c) => {
          choose(c)
          dialog.close()
        }}
      />
    </>
  )
}

/** A chooser entry's name with the mark of a record that misses values. */
const missingMark = (name: string, incomplete: boolean, t: Translator['t']) =>
  incomplete ? t('{name} (values missing)', { name }) : name

/** A powder entry's name with the mark of a powder without a burn model. */
const noBurnMark = (name: string, incomplete: boolean, t: Translator['t']) =>
  incomplete ? t('{name} (no burn model)', { name }) : name

/** True once the API answers that the catalogue holds no powder; false while it asks or cannot tell. */
export function useNoCataloguePowders(): boolean {
  const [none, setNone] = useState(false)
  useEffect(() => {
    const ask = new AbortController()
    // no `q`: both APIs refuse an empty one
    apiFetch('powders?limit=1', { signal: ask.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ total: number }>) : undefined))
      .then((list) => setNone(list?.total === 0))
      .catch(() => setNone(false))
    return () => ask.abort()
  }, [])
  return none
}

/** What the powder field says when the catalogue has no powder: where a powder comes from instead. */
function NoCataloguePowders() {
  const { t } = useTranslation()
  return (
    <Text size="xs" c="dimmed">
      {t(
        'The catalogue has no powders. Choose one of your powder designs, make one in the powder designer, import a table of your powders with Import, or type the model values of your powder.',
      )}
    </Text>
  )
}

/** The powder search, with the chosen powder, the link's name or the typed parameters as its text. */
export function PowderPicker({ names }: { names: ReturnType<typeof useManufacturerNames> }) {
  const { pickPowder, powderDesigns, pickPowderDesign, readDesigns, system } = useLoad()
  const { t } = useTranslation()
  const name = usePowderName()
  const dialog = useChooser()
  const noCatalogue = useNoCataloguePowders()
  const [completeOnly] = useCompleteOnly()
  const { listed } = useDataSets()
  return (
    <>
      <RecordSearch<PowderSummary>
        size={controlSize.row.input}
        chevron
        kind="powders"
        label={t('Search powders by manufacturer and name')}
        chosen={name ?? t('Search powders')}
        describe={(p) =>
          shotgunOnly(p)
            ? t('{name} (not a metallic-cartridge powder)', { name: productLabel(p, names) })
            : noBurnMark(sourceText(productLabel(p, names), p, listed), powderIncomplete(p), t)
        }
        arrange={(items) => completeFirst(items, powderIncomplete, completeOnly)}
        unavailable={shotgunOnly}
        onSelect={(p) => pickPowder(p.id)}
        // the browser's powder designs in the same list, first
        extra={powderDesigns.map((d) => ({
          id: d.id,
          label: t('{name} (your design)', { name: d.name }),
        }))}
        onExtra={pickPowderDesign}
        noneText={t('No powder found')}
        unreachableText={t(notReached)}
        browse={{
          label: t('Browse powders'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
      />
      {noCatalogue && <NoCataloguePowders />}
      <PowderChooser
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        designs={powderDesigns}
        system={system}
        onChoose={(p) => {
          if (p.origin === 'user') pickPowderDesign(p.id)
          else pickPowder(p.id)
          dialog.close()
        }}
      />
    </>
  )
}

/** The Gun card's picker: the library's firearms, in the field and the dialog. */
export function GunPicker() {
  const { pickFirearm, firearm, firearms, readDesigns, system } = useLoad()
  const { t } = useTranslation()
  const dialog = useChooser()
  const { rows, placeholder } = useMemo(() => gunPicker(firearms, t), [firearms, t])
  const find = useMemo(
    () => async (text: string, limit: number) => {
      const { firearmKeys, listMatches } = await import('../lib/record-choosers.ts')
      return listMatches(rows, text, limit, firearmKeys)
    },
    [rows],
  )
  const chosen = rows.find((r) => r.id === firearm)
  return (
    <>
      <RecordSearch<FirearmRow>
        size={controlSize.row.input}
        chevron
        label={t('Firearm from your library')}
        picked={!!chosen}
        chosen={chosen?.name ?? placeholder}
        describe={(f) => f.name}
        onSelect={(f) => pickFirearm(f.id)}
        noneText={t('No firearm found')}
        unreachableText={t(notReached)}
        find={find}
        browse={{
          label: t('Browse firearms'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
        clear={{ label: t('Clear the firearm'), onClear: () => pickFirearm(null) }}
        // an empty library: the list offers the way to fill it, in a new tab beside the load
        {...(firearms.length === 0 && {
          extra: [{ id: 'add', label: t('Add a firearm (opens a new tab)') }],
          onExtra: () => {
            window.open(`${basePath}/firearms/`, '_blank', 'noopener')
            // back in this tab, the library holds the firearm added there
            window.addEventListener('focus', () => void readDesigns(), { once: true })
          },
        })}
      />
      <FirearmChooser
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        catalogue={rows}
        add={firearms.length === 0}
        system={system}
        onChoose={(f) => {
          pickFirearm(f.id)
          dialog.close()
        }}
      />
    </>
  )
}
