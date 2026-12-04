import { expect, it } from 'vitest'
import { installNoticeDue } from '../src/lib/install-notice.ts'

const stored = (entries: Record<string, string>) => ({
  getItem: (key: string) => entries[key] ?? null,
})

it('is due in Safari in a tab, where navigator.standalone is false', () => {
  expect(installNoticeDue({ standalone: false }, stored({}))).toBe(true)
})

it('is not due in a Home Screen or Dock app, nor in a browser without navigator.standalone', () => {
  expect(installNoticeDue({ standalone: true }, stored({}))).toBe(false)
  expect(installNoticeDue({}, stored({}))).toBe(false)
})

it('is not due once dismissed', () => {
  expect(installNoticeDue({ standalone: false }, stored({ installNotice: 'dismissed' }))).toBe(
    false,
  )
})
