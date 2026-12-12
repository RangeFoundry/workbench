import { apply3, applyMatrix, inv3, meanRadius } from '@rangefoundry/shot-groups'
import { describe, expect, it } from 'vitest'
import { findFace } from '../src/face-search.ts'
import {
  confidenceOf,
  type FaceFit,
  faceLabel,
  fitDiameter,
  fitPicked,
  matchFaces,
  onPhoto,
  type PrintedFace,
} from '../src/target-face.ts'
import { defined, missing } from './defined.ts'
import { photoScene } from './face-photos.ts'
import { faceById, faces, type Homography, invert, project, render, type Scene } from './face-render.ts'

// Face recognition on photos drawn from packages/catalog/records/target-faces: the face on a 1200 x 900 px photo, its rings 2.2 px wide, seen by a pinhole camera at three views, with noise; the truth is the camera's homography.
const W = 1200
const H = 900

const views = [
  { name: 'front', tilt: 0, yaw: 0, roll: 0, noise: 2 },
  { name: 'tilt 25 degrees, rolled 20', tilt: 25, yaw: 0, roll: 20, noise: 3 },
  { name: 'tilt 40, yaw 20, rolled -30', tilt: 40, yaw: 20, roll: -30, noise: 3 },
]

/** Faces the photo cannot tell apart: their rings are in the same ratios, only the size differs, so the editor asks which face (the event or the distance tells them apart); for every other face it applies the one fit without a question. */
const twinGroups = [
  ['issf-300m-rifle', 'bdmp-nr1-100m', 'bdmp-nr1-50m', 'bdmp-nr1-25m', 'oesb-100m'],
  ['bdmp-nr6', 'bdmp-nr7', 'bds-z18-pg'],
  ['bdmp-nr8', 'bds-z19-300m-pg'],
  ['bdmp-nr9', 'bdmp-nr10'],
  ['bds-z2-50m-zf', 'bds-z4-100m-zf'],
  ['vdrbw-bw-nr2', 'vdrbw-bw-nr2-klein'],
]
/** Relative to the black, Z21's rings (5, steps of 1/5 of the outer radius) are a subset of Nr. 5's (6, steps of 1/6), so a Z21 photo cannot exclude Nr. 5 while a Nr. 5 photo is sure; Nr. 8 and Z19 stand to the DSB Nr. 6 as Z21 to Nr. 5. */
const alsoOffered: Record<string, string[]> = {
  'bds-z21-25m-buechse': ['bdmp-nr5'],
  'bdmp-nr8': ['dsb-nr6-musket-50m'],
  'bds-z19-300m-pg': ['dsb-nr6-musket-50m'],
}
/** The ids the editor may offer for a face: its twins, and what `alsoOffered` adds. */
const offered = (id: string) => [...(twinGroups.find((g) => g.includes(id)) ?? [id]), ...(alsoOffered[id] ?? [])]

function scene(face: PrintedFace, v: (typeof views)[number], extra: Partial<Scene> = {}): Scene {
  const outer = defined(face.rings[0]).diameter.value / 2
  const pxPerMm = (0.42 * Math.min(W, H)) / outer
  return {
    face,
    camera: { width: W, height: H, pxPerMm, tilt: v.tilt, yaw: v.yaw, roll: v.roll, depth: 5 },
    line: 2.2 / pxPerMm,
    noise: v.noise,
    ...extra,
  }
}

/** Where a fit puts the truth: the center, and the distances of points about the center, in mm. */
function error(fit: FaceFit, h: Homography, outer: number) {
  const at = (p: { x: number; y: number }) => {
    const i = project(h, p)
    const q = apply3(fit.toFace, [i.x, i.y, 1])
    return { x: q[0] / q[2], y: q[1] / q[2] }
  }
  const centre = Math.hypot(at({ x: 0, y: 0 }).x, at({ x: 0, y: 0 }).y)
  let radial = 0
  for (const r of [0.3, 0.6, 0.9])
    for (const a of [0, 1.1, 2.3, 4]) {
      const p = { x: r * outer * Math.cos(a), y: r * outer * Math.sin(a) }
      radial = Math.max(radial, Math.abs(Math.hypot(at(p).x, at(p).y) - r * outer))
    }
  return { centre, radial }
}

/** The photo of record face `id` at `views[v]`, drawn once per file. */
const drawn = memo((id: string, v: number) => render(scene(faceById(id), defined(views[v]))))
/** The search of that photo over all faces, run once per file. */
const searched = memo((id: string, v: number) => ({
  ...drawn(id, v),
  found: findFace(drawn(id, v).image, faces),
}))

/** A length 1.6 % larger. */
const scale = (v: { value: number }) => ({ ...v, value: v.value * 1.016 })
/** A length `k` times as large. */
const times = (v: { value: number }, k: number) => ({ ...v, value: v.value * k })
/** The ids of the fits, sorted. */
const ids = (f: ReturnType<typeof findFace>) => f.fits.map((x) => x.face.id).toSorted()

function memo<T>(make: (id: string, v: number) => T) {
  const cache = new Map<string, T>()
  return (id: string, v: number): T => {
    const key = `${id} ${v}`
    if (!cache.has(key)) cache.set(key, make(id, v))
    return cache.get(key) as T
  }
}

/** The fit of `face` on the photo of homography `h`: its center, radii and scale close to the camera's. */
function expectFitClose(face: PrintedFace, fit: FaceFit, h: Homography): void {
  const outer = defined(face.rings[0]).diameter.value / 2
  const e = error(fit, h, outer)
  // within 0.5 % of the outer radius: a few tenths of a pixel on these photos
  expect(e.centre).toBeLessThan(0.005 * outer)
  expect(e.radial).toBeLessThan(0.007 * outer)
  expect(fit.approximate).toBe(false)
  expect(fit.rms).toBeLessThan(0.01 * (face.blackDiameter.value / 2))
  // the scale at the center: the camera's px per mm there
  const i0 = project(h, { x: 0, y: 0 })
  const ex = project(h, { x: 1, y: 0 })
  const ey = project(h, { x: 0, y: 1 })
  const local = Math.sqrt(Math.abs((ex.x - i0.x) * (ey.y - i0.y) - (ex.y - i0.y) * (ey.x - i0.x)))
  expect(Math.abs(fit.pxPerMm / local - 1)).toBeLessThan(0.01)
}

describe('findFace on drawn faces', () => {
  for (const face of faces.filter((f) => f.photoSearch !== false))
    for (const [i, v] of views.entries())
      it(`${face.id}, ${v.name}: the face, its center and its scale`, () => {
        const { h, found } = searched(face.id, i)
        const fit = found.fits.find((f) => f.face.id === face.id)
        expect(fit).toBeDefined()
        if (!fit) return
        // only the listed twins may be offered with the face, and then the editor asks
        expect(found.fits.every((f) => offered(face.id).includes(f.face.id))).toBe(true)
        expect(found.sure).toBe(found.fits.length === 1)
        expectFitClose(face, fit, h)
        // any other face is the first fit, alone and sure
        if (offered(face.id).length !== 1) return
        expect(defined(found.fits[0]).face.id).toBe(face.id)
        expect(found.fits).toHaveLength(1)
        expect(found.sure).toBe(true)
      })
})

describe('findFace on drawn faces: a skipped copy, the center under tilt, a close photo', () => {
  it('never offers a skipped copy of a face the search finds, which finds the record itself', () => {
    const face = faceById('issf-25m-rapid-fire-pistol')
    const copy = { ...face, id: 'skipped-copy', photoSearch: false }
    // the copy draws as the record does
    const found = findFace(drawn(face.id, 0).image, [...faces, copy])
    const shown = [...found.fits.map((x) => x.face.id), ...found.ranked.map((x) => x.id)]
    expect(shown).not.toContain(copy.id)
    expect(found.fits[0]?.face.id).toBe(face.id)
  })

  it('rectifies: under tilt the black ellipse center is off by millimeters, the fit center is not', () => {
    const { h, found } = searched('issf-25m-rapid-fire-pistol', 2)
    const fit = found.fits[0]
    expect(fit && found.black).toBeTruthy()
    if (!(fit && found.black)) return
    const truth = project(h, { x: 0, y: 0 })
    const px = fit.pxPerMm
    const naive = Math.hypot(found.black.centreX - truth.x, found.black.centreY - truth.y) / px
    const fitted = Math.hypot(fit.centre.x - truth.x, fit.centre.y - truth.y) / px
    expect(naive).toBeGreaterThan(5)
    expect(fitted).toBeLessThan(1)
  })

  it('keeps the outer rings apart on a close photo tilted 50 degrees', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const s = photoScene(face, 'whole', 9)
    s.camera = { ...s.camera, tilt: 50, yaw: 25, depth: 1.2 }
    const found = findFace(render(s).image, faces)
    expect(found.sure).toBe(true)
    expect(found.fits[0]?.face.id).toBe(face.id)
  })
})

describe('findFace on drawn faces with holes, a dark patch or a twin', () => {
  it('keeps the face when holes pierce it and a dark patch hides part of it', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const s = scene(face, defined(views[1]), {
      holes: [
        { x: 12, y: -6, diameter: 9 },
        { x: -40, y: 30, diameter: 9 },
        { x: 70, y: 85, diameter: 9 },
      ],
      holeGrey: 150,
      // a pistol-sized dark patch over the edge of the face
      patches: [{ box: [800, 560, 1000, 700], grey: 25 }],
    })
    const { image, h } = render(s)
    const fit = findFace(image, faces).fits[0]
    expect(fit?.face.id).toBe(face.id)
    if (!fit) return
    expect(error(fit, h, 250).centre).toBeLessThan(2)
  })

  it('proposes two faces whose rings the photo cannot tell apart', () => {
    const base = faceById('issf-25m-precision-50m-pistol')
    // a neighbor whose rings and black area are 1.6 % larger
    const twin: PrintedFace = {
      ...base,
      id: 'twin',
      name: 'Twin',
      blackDiameter: scale(base.blackDiameter),
      rings: base.rings.map((r) => ({ ...r, diameter: scale(r.diameter) })),
      ...(base.innerTen && {
        innerTen: { ...base.innerTen, diameter: scale(base.innerTen.diameter) },
      }),
    }
    const found = findFace(drawn(base.id, 0).image, [base, twin])
    // twins are a question for the user
    expect(found.sure).toBe(false)
    expect(found.fits.map((f) => f.face.id).toSorted()).toEqual(['issf-25m-precision-50m-pistol', 'twin'])
    // the rings cannot tell them apart; each fit has its own scale, 1.6 % apart
    const [x = missing(), y = missing()] = found.fits.map((f) => f.pxPerMm)
    expect(Math.max(x, y) / Math.min(x, y)).toBeCloseTo(1.016, 3)
  })
})

describe('the confidence of a ranked face', () => {
  it('is the share of right first choices with as many rings matched', () => {
    const counts = { 4: { right: 9, wrong: 1 }, 5: { right: 0, wrong: 0 } }
    expect(confidenceOf(4, counts)).toBe(0.9)
    expect(confidenceOf(5, counts)).toBeUndefined()
    expect(confidenceOf(3, counts)).toBeUndefined()
  })

  it('is undefined on every ranked face while no counts exist', () => {
    const { found } = searched('issf-10m-air-rifle', 0)
    expect(found.ranked.length).toBeGreaterThan(0)
    for (const r of found.ranked) expect(r.confidence).toBeUndefined()
  })
})

/** The 25 m pistol face, a face of the same ring ratios at three times its size, and the front view of the first. */
function scaleScenes() {
  const base = faceById('issf-25m-precision-50m-pistol')
  // the same ring ratios at three times the size
  const large: PrintedFace = {
    ...base,
    id: 'large',
    name: 'Large',
    blackDiameter: times(base.blackDiameter, 3),
    rings: base.rings.map((r) => ({ ...r, diameter: times(r.diameter, 3) })),
    ...(base.innerTen && {
      innerTen: { ...base.innerTen, diameter: times(base.innerTen.diameter, 3) },
    }),
  }
  const sc = scene(base, defined(views[0]))
  const { image } = drawn(base.id, 0)
  return { base, large, sc, image }
}

describe('findFace with a known scale', () => {
  const { base, large, sc, image } = scaleScenes()

  it('offers faces of equal ring ratios and different size as a tie without a scale', () => {
    const found = findFace(image, [base, large])
    expect(ids(found)).toEqual(['issf-25m-precision-50m-pistol', 'large'])
    expect(found.sure).toBe(false)
  })

  it('takes the face of the scale of the photo', () => {
    const found = findFace(image, [base, large], sc.camera.pxPerMm)
    expect(ids(found)).toEqual(['issf-25m-precision-50m-pistol'])
    expect(ids(findFace(image, [base, large], sc.camera.pxPerMm / 3))).toEqual(['large'])
  })

  it('takes the face of the size of the holes on its black area: the hole diameter is the scale', () => {
    const holes = [
      { x: 12, y: -6, diameter: 9 },
      { x: -40, y: 30, diameter: 9 },
      { x: 35, y: 50, diameter: 9 },
    ]
    const { image: shot } = render({ ...sc, holes, holeGrey: 150 })
    expect(ids(findFace(shot, [base, large]))).toEqual(['issf-25m-precision-50m-pistol', 'large'])
    expect(ids(findFace(shot, [base, large], undefined, 9))).toEqual(['issf-25m-precision-50m-pistol'])
    // the same holes from a bullet three times as wide: the face three times as large
    expect(ids(findFace(shot, [base, large], undefined, 27))).toEqual(['large'])
  })
})

describe('findFace with a known scale on a tilted photo and beside a face with more rings', () => {
  const { base, large, sc, image } = scaleScenes()

  it('measures the holes on the scale of the black area on a tilted photo', () => {
    const holes = [
      { x: 12, y: -6, diameter: 9 },
      { x: -40, y: 30, diameter: 9 },
      { x: 35, y: 50, diameter: 9 },
    ]
    const tilted = { ...sc.camera, tilt: 50, yaw: 0, roll: 20 }
    const { image: shot } = render({ ...sc, camera: tilted, holes, holeGrey: 150 })
    expect(ids(findFace(shot, [base, large], undefined, 9))).toEqual(['issf-25m-precision-50m-pistol'])
    expect(ids(findFace(shot, [base, large], undefined, 27))).toEqual(['large'])
  })

  it('offers a face that matches the same rings as an equal choice, though its further rings cut its score', () => {
    // the large face has two rings more, which the photo does not show
    const extra = [475, 425].map((d) => ({
      ...defined(base.rings[0]),
      diameter: times({ ...defined(base.rings[0]).diameter, value: d }, 3),
    }))
    const wider: PrintedFace = {
      ...large,
      rings: [...large.rings, ...extra].toSorted((a, b) => b.diameter.value - a.diameter.value),
    }
    const found = findFace(image, [base, wider])
    expect(ids(found)).toEqual(['issf-25m-precision-50m-pistol'])
    // smallest first, not by score
    expect(found.alike.map((f) => f.face.id)).toEqual(['issf-25m-precision-50m-pistol', 'large'])
    // a known scale has dropped the other size: no choice
    expect(findFace(image, [base, wider], sc.camera.pxPerMm).alike).toEqual([])
  })
})

describe('findFace without a face', () => {
  it('finds nothing on blank paper with noise and a gradient', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const { image } = render({
      ...scene(face, defined(views[0]), { noise: 4, gradient: 0.3 }),
      rings: false,
      black: 226,
    })
    const found = findFace(image, faces)
    expect(found.black).toBeUndefined()
    expect(found.fits).toEqual([])
  })

  it('shows the ellipses and the ranking when a black area has no rings: the black diameter fits it', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const { image, h } = render({ ...scene(face, defined(views[0])), rings: false })
    const found = findFace(image, faces)
    expect(found.fits).toEqual([])
    expect(found.black).toBeDefined()
    expect(found.ellipses).toHaveLength(1)
    expect(found.ranked.length).toBe(faces.filter((f) => f.photoSearch !== false).length)
    // the user types the black diameter: 200 mm
    const plane = fitDiameter(found, 200)
    expect(plane?.approximate).toBe(true)
    if (!plane) return
    const truth = project(h, { x: 0, y: 0 })
    expect(Math.hypot(plane.centre.x - truth.x, plane.centre.y - truth.y)).toBeLessThan(1.5)
    expect(plane.outer).toBe(100)
    const pxPerMm = (0.42 * Math.min(W, H)) / 250
    expect(Math.abs(plane.pxPerMm / pxPerMm - 1)).toBeLessThan(0.01)
    expect(fitDiameter(found, 0)).toBeUndefined()
    expect(
      fitDiameter({ ellipses: [], rings: [], blacks: [], ranked: [], fits: [], alike: [], sure: false }, 200),
    ).toBeUndefined()
  })
})

describe('findFace on rings of no record, a dark bar and a colored band', () => {
  it('proposes no face for rings that are no face of the records', () => {
    // a black area with rings at 0.31, 0.58 and 0.83 of its radius, and 1.37, 1.9: no record
    const base = faceById('issf-25m-precision-50m-pistol')
    const odd: PrintedFace = {
      ...base,
      id: 'odd',
      blackDiameter: { value: 200 },
      rings: [1.9, 1.37, 0.83, 0.58, 0.31].map((r, i) => ({
        value: i + 1,
        diameter: { value: 200 * r },
      })),
      innerTen: undefined,
    }
    const { image } = render(scene(odd, defined(views[0])))
    const found = findFace(image, faces)
    expect(found.black).toBeDefined()
    expect(found.fits).toEqual([])
  })

  it('does not take a dark bar for the black area', () => {
    const data = new Uint8ClampedArray(W * H * 4).fill(232)
    // a 600 x 10 px bar: an ellipse in the fit, a face in no photo
    for (let y = 440; y < 450; y++) for (let x = 300; x < 900; x++) data.fill(34, (y * W + x) * 4, (y * W + x) * 4 + 3)
    const found = findFace({ width: W, height: H, data }, faces)
    expect(found.black).toBeUndefined()
    expect(found.fits).toEqual([])
  })

  it('does not take a colored band for the black area', () => {
    const photo = drawn('issf-25m-precision-50m-pistol', 0).image
    const image = { ...photo, data: photo.data.slice() }
    // the black area becomes red
    for (let i = 0; i < image.data.length; i += 4)
      if (defined(image.data[i]) < 80) [image.data[i], image.data[i + 1], image.data[i + 2]] = [200, 20, 40]
    const found = findFace(image, faces)
    expect(found.fits).toEqual([])
  })
})

describe('DSU Sporthandbuch 2018, oval-ring faces b2 to b5 Präzision', () => {
  it('are skipped by the photo face search', () => {
    const dsu = ['dsu-b2', 'dsu-b3', 'dsu-b4', 'dsu-b5', 'dsu-b5-precision'].map(faceById)
    const black = { centreX: 0, centreY: 0, semiMajor: 100, semiMinor: 60, angle: 0 }
    expect(matchFaces(black, [], dsu)).toEqual([])
  })
})

describe('a face the user picks', () => {
  it('fits a face of the ranking from the rings found, and the black edge alone when they do not match', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const { h, found } = searched(face.id, 1)
    const own = fitPicked(found, face)
    expect(own?.approximate).toBe(false)
    expect(own?.ellipses).toBeGreaterThan(3)
    const other = fitPicked(found, faceById('issf-10m-air-pistol'))
    // the air pistol face does not match these rings: its black radius (29.75 mm) is the scale
    expect(other?.approximate).toBe(true)
    expect(
      fitPicked({ ellipses: [], rings: [], blacks: [], ranked: [], fits: [], alike: [], sure: false }, face),
    ).toBeUndefined()
    if (!own) return
    expect(error(own, h, 250).centre).toBeLessThan(2)
  })

  it('drops a ring that matches a face ring by its radius and does not rectify to a circle', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const { h, found } = searched(face.id, 1)
    const fit = found.fits[0]
    expect(fit).toBeDefined()
    if (!fit) return
    // a ring of the right size whose center is off by a tenth of its radius, with the most points
    const ring = defined(found.rings[3])
    const r = meanRadius(ring.ellipse)
    const bogus = {
      ...ring,
      points: 1e6,
      ellipse: {
        ...ring.ellipse,
        centreX: ring.ellipse.centreX + 0.1 * r,
        centreY: ring.ellipse.centreY,
      },
    }
    const rings = [...found.rings.filter((x) => x !== ring), bogus]
    const picked = fitPicked({ ...found, rings }, face)
    expect(picked?.approximate).toBe(false)
    // the ring it replaced and the bogus one are both gone
    expect(picked?.ellipses).toBe(fit.ellipses - 1)
    if (!picked) return
    expect(error(picked, h, 250).centre).toBeLessThan(2)
  })
})

describe('the ranking of a face and its ratio twins', () => {
  // a face without ratio twins ranks first alone
  it.each(['issf-50m-rifle', 'issf-300m-rifle'])('ranks %s and its ratio twins first, all others well below', (id) => {
    const face = faceById(id)
    const group = twinGroups.find((g) => g.includes(id)) ?? [id]
    const { found } = searched(id, 0)
    expect(
      found.ranked
        .slice(0, group.length)
        .map((r) => r.id)
        .toSorted(),
    ).toEqual(group.toSorted())
    expect(defined(found.ranked[0]).score).toBeGreaterThan(defined(found.ranked[group.length]).score + 1)
    const own = found.ranked.find((r) => r.id === id)
    if (!found.black) return
    expect(defined(matchFaces(found.black, found.rings, [face])[0]).matched.length).toBe(own?.matched)
  })

  it('lists as twins only faces whose ring ratios agree', () => {
    for (const group of twinGroups) {
      const ratios = group.map((id) => {
        const rings = faceById(id).rings
        return rings.map((r) => r.diameter.value / defined(rings[0]).diameter.value)
      })
      for (const r of ratios) {
        expect(r).toHaveLength(defined(ratios[0]).length)
        r.forEach((x, i) => {
          expect(x).toBeCloseTo(defined(defined(ratios[0])[i]), 2)
        })
      }
    }
  })
})

describe('on the photo and as a label', () => {
  it('maps a search from a resized crop back to the photo', () => {
    const { found } = searched('issf-25m-rapid-fire-pistol', 1)
    const fit = found.fits[0]
    expect(fit && found.black).toBeTruthy()
    if (!(fit && found.black)) return
    // the crop is the photo from (100, 50) at half size
    const photo = onPhoto(found, 0.5, 100, 50)
    const p = defined(photo.fits[0])
    expect(p.centre.x).toBeCloseTo(fit.centre.x * 2 + 100, 6)
    expect(p.centre.y).toBeCloseTo(fit.centre.y * 2 + 50, 6)
    expect(p.pxPerMm).toBeCloseTo(fit.pxPerMm * 2, 6)
    // a photo point and its crop point give the same face point
    const crop = { x: 300, y: 260 }
    const a = apply3(fit.toFace, [crop.x, crop.y, 1])
    const b = apply3(p.toFace, [crop.x * 2 + 100, crop.y * 2 + 50, 1])
    expect(b[0] / b[2]).toBeCloseTo(a[0] / a[2], 6)
    expect(b[1] / b[2]).toBeCloseTo(a[1] / a[2], 6)
    expect(photo.black && meanRadius(photo.black)).toBeCloseTo(meanRadius(found.black) * 2, 6)
    expect(
      onPhoto({ ellipses: [], rings: [], blacks: [], ranked: [], fits: [], alike: [], sure: false }, 1, 0, 0).black,
    ).toBeUndefined()
  })

  it('labels the black area and outlines the face grown by half a hole', () => {
    const { h, found } = searched('issf-25m-precision-50m-pistol', 1)
    const fit = found.fits[0]
    expect(fit).toBeDefined()
    if (!fit) return
    const label = faceLabel({ toFace: fit.toFace, outer: fit.outer, black: 100 }, 6)
    const at = (x: number, y: number) => project(h, { x, y })
    expect(label.black(at(0, 0))).toBe(true)
    expect(label.black(at(95, 0))).toBe(true)
    expect(label.black(at(105, 0))).toBe(false)
    expect(label.black(at(0, -180))).toBe(false)
    // every outline point is 253 mm from the center
    for (const p of label.outline) {
      const q = apply3(fit.toFace, [p.x, p.y, 1])
      expect(Math.hypot(q[0] / q[2], q[1] / q[2])).toBeCloseTo(253, 3)
    }
    // the matrix is invertible by the camera's own: the outline lies where the face is
    const inv = invert(h)
    const c = apply3(inv, [defined(label.outline[0]).x, defined(label.outline[0]).y, 1])
    expect(Math.hypot(c[0] / c[2], c[1] / c[2])).toBeGreaterThan(245)
  })
})

describe('the ring numerals of a face label', () => {
  it('marks where the ring numerals stand: on an axis, between two ring lines, inside the outer ring', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const radii = face.rings.map((r) => r.diameter.value / 2)
    const { numeral } = faceLabel({ toFace: [1, 0, 0, 0, 1, 0, 0, 0, 1], outer: 250, black: 100, rings: radii }, 6)
    expect(numeral).toBeDefined()
    if (!numeral) return
    const at = (x: number, y: number) => numeral({ x, y })
    // between the rings of 75 and 100 mm, on the horizontal axis and the vertical one
    expect(at(87.5, 0)).toBe(true)
    expect(at(-87.5, 3)).toBe(true)
    expect(at(0, -87.5)).toBe(true)
    // on the ring line, off the axes, inside the smallest ring, outside the outer ring
    expect(at(100, 0)).toBe(false)
    expect(at(87.5, 20)).toBe(false)
    expect(at(60, 60)).toBe(false)
    expect(at(10, 0)).toBe(false)
    expect(at(260, 0)).toBe(false)
    // without the rings there is no zone
    expect(faceLabel({ toFace: [1, 0, 0, 0, 1, 0, 0, 0, 1], outer: 250, black: 100 }, 6).numeral).toBeUndefined()
  })
})

describe('the quarter marks of a face label', () => {
  it('marks where the quarter marks of the black area stand: on an axis, near its edge', () => {
    const face = faceById('issf-25m-precision-50m-pistol')
    const radii = face.rings.map((r) => r.diameter.value / 2)
    const { quarter } = faceLabel({ toFace: [1, 0, 0, 0, 1, 0, 0, 0, 1], outer: 250, black: 100, rings: radii }, 6)
    expect(quarter).toBeDefined()
    if (!quarter) return
    const at = (x: number, y: number, roll?: number) => quarter({ x, y }, roll)
    expect(at(96, 0)).toBe(true)
    expect(at(0, -104)).toBe(true)
    expect(at(-98, 2)).toBe(true)
    // off the axes, away from the edge, past the reach
    expect(at(-98, 4)).toBe(false)
    expect(at(70, 70)).toBe(false)
    expect(at(60, 0)).toBe(false)
    expect(at(0, 110)).toBe(false)
    // the axes turned by 30 degrees
    const turn = Math.PI / 6
    expect(at(96 * Math.cos(turn), -96 * Math.sin(turn), -turn)).toBe(true)
    expect(at(96, 0, turn)).toBe(false)
    // a face without ring radii still has them, and the polar position the turn is taken from
    const bare = faceLabel({ toFace: [1, 0, 0, 0, 1, 0, 0, 0, 1], outer: 250, black: 100 }, 6)
    expect(bare.quarter?.({ x: 96, y: 0 })).toBe(true)
    expect(bare.polar?.({ x: 0, y: 5 })).toEqual({ radius: 5, angle: Math.PI / 2 })
  })
})

describe('findFace on a photo of a whole sheet of faces', () => {
  const z19 = faceById('bds-z19-300m-pg')
  // a synthetic sheet of three faces, no two the same distance apart and none at the sheet center
  const row: PrintedFace = {
    ...z19,
    id: 'three-faces',
    bulls: [
      { x: { value: -220 }, y: { value: 60 } },
      { x: { value: 0 }, y: { value: -60 } },
      { x: { value: 240 }, y: { value: 90 } },
    ],
  }
  const sheets = [...views.map((v) => ({ face: z19, v })), ...views.map((v) => ({ face: row, v }))]

  for (const { face, v } of sheets)
    it(`${face.id}, ${v.name}: the bull of the face found, and the plane turned to the sheet`, () => {
      const pxPerMm = 1.5
      const { image, h } = render({
        face,
        bulls: true,
        camera: { width: W, height: H, pxPerMm, tilt: v.tilt, yaw: v.yaw, roll: v.roll, depth: 5 },
        line: 2.2 / pxPerMm,
        noise: v.noise,
        // the sheet on a dark table
        sheet: { box: [-330, -280, 340, 280], background: 60 },
      })
      const fit = defined(findFace(image, [face]).fits[0])
      const found = defined(face.bulls?.[defined(fit.bull)])
      const toImage = defined(inv3(fit.toFace))
      // every face where the fit puts it and where the camera does, within 1.5 mm
      for (const b of face.bulls ?? []) {
        const at = applyMatrix(toImage, { x: b.x.value - found.x.value, y: b.y.value - found.y.value })
        const truth = project(h, { x: b.x.value, y: b.y.value })
        expect(Math.hypot(at.x - truth.x, at.y - truth.y)).toBeLessThan(1.5 * pxPerMm)
      }
    })

  it('leaves the bull unknown on a sheet turned a quarter, whose faces nearly repeat', () => {
    const pxPerMm = 1.5
    const camera = { width: W, height: H, pxPerMm, roll: 90, depth: 5 }
    const { image } = render({ face: z19, bulls: true, camera, line: 2.2 / pxPerMm, noise: 2 })
    const fit = defined(findFace(image, [z19]).fits[0])
    expect(fit.bull).toBeUndefined()
  })
})
