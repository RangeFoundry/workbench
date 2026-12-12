import type { ShotGroup } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { maxReportChars } from '../src/lib/report-issue.ts'
import type { Frame } from '../src/lib/target-editor.ts'
import { buildTrainingPayload, trainingContextText, trainingIssueUrl } from '../src/lib/training-submission.ts'

const frame: Frame = {
  toTarget: [0.0005, 0, -0.25, 0, -0.0005, 0.2, 0, 0, 1],
  toImage: [2000, 0, 500, 0, -2000, 400, 0, 0, 1],
}

const group: ShotGroup = {
  id: 'g1',
  name: 'Group 1',
  colour: '#000000',
  distance: 100,
  detection: { expectedHoleDiameter: 0.00782 },
  face: { id: 'issf-25m-precision-50m-pistol' },
  shots: [
    { x: 0, y: 0, placement: 'placed' },
    { x: 0.01, y: -0.005, placement: 'detected', holeDiameter: 0.0075 },
  ],
}

describe('training submission payload and URL', () => {
  it('converts corrected shots and model proposals into pixel coordinates with metadata', () => {
    const payload = buildTrainingPayload({
      appVersion: '0.2.0',
      photo: { width: 1000, height: 800 },
      frame,
      group,
      proposals: [{ x: 501.24, y: 399.81, diameter: 15.6, confidence: 0.8734, clusterId: 1, clusterSize: 1 }],
      targetName: 'ISSF 25m Precision',
    })
    expect(payload.version).toBe(1)
    expect(payload.appVersion).toBe('0.2.0')
    expect(payload.image).toEqual({ width: 1000, height: 800 })
    expect(payload.caliberMm).toBe(7.82)
    expect(payload.target).toBe('ISSF 25m Precision')
    expect(payload.distanceM).toBe(100)
    expect(payload.shots).toHaveLength(2)
    expect(payload.shots[0]).toMatchObject({ x_px: 500, y_px: 400, placement: 'placed' })
    expect(payload.proposals).toEqual([{ x_px: 501.2, y_px: 399.8, diameter_px: 15.6, confidence: 0.873 }])
  })

  it('maps rotated view coordinates back to unrotated photo pixels', () => {
    const payload = buildTrainingPayload({
      appVersion: '0.2.0',
      photo: { width: 1000, height: 800 },
      frame,
      group,
      proposals: [],
      turn: Math.PI / 2,
    })
    // shot 1 is at image center (500, 400) -> stays (500, 400)
    expect(payload.shots[0]).toMatchObject({ x_px: 500, y_px: 400 })
    // shot 2 is at (520, 410) in turned view (+20, +10 from center); in y-down screen coords, -pi/2 maps it to (490, 420)
    expect(payload.shots[1]).toMatchObject({ x_px: 490, y_px: 420 })
  })

  it('builds a prefilled GitHub issue URL within maxReportChars and omits JSON instead of truncating shots', () => {
    const payload = buildTrainingPayload({
      appVersion: '0.2.0',
      photo: { width: 1000, height: 800 },
      frame,
      group,
      proposals: [],
    })
    const { url, shotsInUrl } = trainingIssueUrl('https://github.com/RangeFoundry/workbench/', payload)
    expect(shotsInUrl).toBe(true)
    expect(url.length).toBeLessThanOrEqual(maxReportChars)
    const parsed = new URL(url)
    expect(parsed.pathname).toBe('/RangeFoundry/workbench/issues/new')
    expect(parsed.searchParams.get('template')).toBe('training-photo.yml')
    expect(parsed.searchParams.get('labels')).toBe('training photo')
    expect(parsed.searchParams.get('context')).toBe(trainingContextText(payload))
    expect(JSON.parse(parsed.searchParams.get('shots') ?? '{}')).toEqual(payload)

    // a huge shot list exceeds maxReportChars -> omits shots instead of truncating ground truth
    const huge = {
      ...payload,
      shots: Array.from({ length: 200 }, (_, i) => ({ x_px: 100 + i, y_px: 200 + i, placement: 'placed' })),
    }
    const large = trainingIssueUrl('https://github.com/RangeFoundry/workbench/', huge)
    expect(large.shotsInUrl).toBe(false)
    expect(large.url.length).toBeLessThanOrEqual(maxReportChars)
    expect(new URL(large.url).searchParams.get('shots')).toBeNull()
  })
})
