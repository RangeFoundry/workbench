import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ValueConfidence } from '../lib/confidence.ts'
import { presetUnits } from '../lib/units.ts'
import { ConfidenceMark } from './confidence-mark.tsx'
// oxlint-disable-next-line import/no-cycle -- field-table imports Sized back; moving one of them breaks the cycle
import { Noted } from './field-table.tsx'

/** The two unit systems a value can show: a tolerance slot, a fact and a matrix cell fit the longer text, so a unit change moves nothing. */
export const slotUnits = [presetUnits('metric-grams'), presetUnits('us')]

/** The metric and US forms as hidden pseudo-element text (`data-a`, `data-b`: no height, not in the document text), so the preset applying after mounting, or a switch, moves nothing. */
export function Sized({ now, also }: { now: ReactNode; also: string[] }) {
  return (
    <span className="sized" data-a={also[0]} data-b={also[1]}>
      <span>{now}</span>
    </span>
  )
}

/** A symbol or label with its notes on hover, focus and touch; plain without notes. */
export function Label({ text, notes }: { text: string; notes: string[] }) {
  return notes.length > 0 ? <Noted value={text} notes={notes} inline /> : text
}

/** One fact: a label (its meaning on hover where known) with its unit, over its value. */
export function Fact({
  label,
  notes = [],
  lead,
  unit,
  confidence,
  children,
}: {
  label: string
  notes?: string[]
  /** The most important value of its card, set larger. */
  lead?: boolean
  /** The unit after the label, as a table head has it (and printed after the value). */
  unit?: { now: string; also: string[] } | undefined
  /** Derived confidence class of the displayed fact. */
  confidence?: ValueConfidence | undefined
  children: ReactNode
}) {
  return (
    <div className={lead ? 'fact fact-lead' : 'fact'}>
      <dt>
        <Label text={label} notes={notes} />
        {unit && unit.now + unit.also.join('') !== '' && (
          <>
            {' '}
            <span className="fact-unit">
              <Sized now={unit.now} also={unit.also} />
            </span>
          </>
        )}
      </dt>
      <dd data-unit={unit?.now || undefined}>
        <span className="fact-value">{children}</span>
        {confidence && (
          <>
            {' '}
            <ConfidenceMark info={confidence} compact />
          </>
        )}
      </dd>
    </div>
  )
}

/** A card of facts with a leading icon. */
export function FactCard({ icon: Glyph, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="fact-card">
      <Glyph aria-hidden="true" className="fact-icon" />
      <dl className="fact-list">{children}</dl>
    </div>
  )
}

/** The fact cards under a record's page bar, then `children` (the record's controls). */
export function FactCards({ children }: { children: ReactNode }) {
  return <div className="fact-cards">{children}</div>
}
