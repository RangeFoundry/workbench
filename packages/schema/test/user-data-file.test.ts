import { describe, expect, it } from 'vitest'
import {
  type EmbeddedFile,
  exportAllFileText,
  maxUserDataBytes,
  photoFitsFile,
  photosForExport,
  type UserRecord,
} from '../src/index.ts'

const saved = '2026-10-13T10:00:00.000Z'
const sheet = (id: string, photo: string): UserRecord => ({
  kind: 'targetSheet',
  id,
  name: id,
  saved,
  data: { photo, references: [], targetRotation: 0, groups: [] },
})
const records = [
  sheet('00000000-0000-4000-8000-000000007331', 'p1'),
  sheet('00000000-0000-4000-8000-000000007332', 'p2'),
  sheet('00000000-0000-4000-8000-000000007333', 'p3'),
]
const photo = (id: string, chars: number): EmbeddedFile => ({ id, type: 'image/jpeg', data: 'A'.repeat(chars) })

describe('photos in a user data file', () => {
  it('fits a photo of 29.5 MB beside a small sheet, and refuses 30 MB or a large sheet, as base64 in a 40 MB file', () => {
    expect(photoFitsFile(29_500_000, 2_000)).toBe(true)
    expect(photoFitsFile(29_500_000, 1_000_000)).toBe(false)
    expect(photoFitsFile(30_000_000, 2_000)).toBe(false)
  })

  it('keeps every photo of an export that fits as sized, so the written file decides', () => {
    const sized = (id: string) => ({ id, size: 14_000_000 })
    expect(photosForExport(records, [sized('p1'), sized('p2')])).toEqual({ kept: ['p1', 'p2'], left: [] })
    expect(photosForExport(records, [sized('p1'), sized('p2'), sized('p3')])).toEqual({
      kept: ['p1', 'p2'],
      left: ['p3'],
    })
  })

  it('keeps the photos of an export in order by byte size while they fit', () => {
    expect(
      photosForExport(records, [
        { id: 'p1', size: 20_000_000 },
        { id: 'p2', size: 20_000_000 },
        { id: 'p3', size: 10 },
      ]),
    ).toEqual({
      kept: ['p1', 'p3'],
      left: ['p2'],
    })
  })

  it('writes every photo that fits and lists the ones that do not', () => {
    const small = exportAllFileText(records, [photo('p1', 4), photo('p2', 8)])
    expect(small).toMatchObject({ ok: true, left: [] })
    const big = maxUserDataBytes * 0.6
    const out = exportAllFileText(records, [photo('p1', big), photo('p2', big), photo('p3', 4)])
    if (!out.ok) throw new Error('refused')
    expect(out.left).toEqual(['p2'])
    expect(out.text.length).toBeLessThanOrEqual(maxUserDataBytes)
  })
})
