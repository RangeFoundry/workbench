import { Table, TableBody, TableHeader, TableHeaderCell, TableRow } from '@astryxdesign/core/Table'
import type { ReactNode } from 'react'
import { ScrollRegion } from './scroll-region.tsx'

/** Astryx Table wrapper for workbench ladder, limits, and chart data tables with tabular styling and CSV discovery. */
export function WorkbenchTable({
  label,
  className,
  caption,
  columns,
  numeric = false,
  children,
}: {
  label: string
  className?: string
  caption: ReactNode
  columns: readonly (string | { label: string; num: true })[]
  numeric?: boolean
  children: ReactNode
}) {
  return (
    <ScrollRegion label={label}>
      <div className={className ? `astryx-workbench-table ${className}` : 'astryx-workbench-table'}>
        <Table density="compact" dividers="rows" hasHover>
          <caption className="visually-hidden">{caption}</caption>
          <TableHeader>
            <TableRow isHeaderRow>
              {columns.map((c) => {
                const text = typeof c === 'string' ? c : c.label
                const num = numeric || typeof c !== 'string'
                return (
                  <TableHeaderCell key={text} scope="col" role="columnheader" className={num ? 'num' : undefined}>
                    {text}
                  </TableHeaderCell>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>{children}</TableBody>
        </Table>
      </div>
    </ScrollRegion>
  )
}
