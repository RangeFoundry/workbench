/** `PRERENDER=sample` (development and PR builds without record changes) prerenders only these cartridges, bullets and powders; unset prerenders all. */
export const sampleIds: Record<string, readonly string[]> = {
  // the records the e2e specs and the smoke set open, so their tests meet prerendered pages
  cartridge: [
    '308-win',
    '308-norma-mag',
    '6-5-grendel',
    '22-long-rifle',
    '220-swift',
    '300-weath-mag',
    '454-casull',
    '10-3-capra',
    '12-7-x-108',
    '243-win-super-short-mag',
    '8-x-51-r-lebel',
    // the rest of the default drawing baseline (`common` of drawing-baseline.spec.ts)
    '6-5-creedmoor',
    '284-win',
    '30-30-win',
    '300-win-mag',
    '9-mm-luger',
    '12',
    // the specs of the record page and its drawing text
    '6mm-me-flobert-court',
    '223-rem',
    // a cartridge no catalogue bullet fits (component-records.spec.ts)
    '4-bore-rifle',
  ],
  bullet: ['fixture-bullet-168', 'fixture-bullet-150'],
  powder: ['fixture-powder-fp40'],
  // a large precision face and a small one
  'target-face': ['issf-25m-precision-50m-pistol', 'bdmp-nr6'],
  // a pistol discipline on two faces and a long gun one
  discipline: ['dsb-25m-pistole-revolver', 'bds-2102'],
  federation: ['dsb'],
}

export function isSampling(env: Record<string, string | undefined> = process.env) {
  return env.PRERENDER === 'sample'
}

/** The first id when none of the sample exists, because Cache Components need one per route. */
export function pickIds(
  what: string,
  ids: string[],
  env: Record<string, string | undefined> = process.env,
) {
  if (!isSampling(env)) return ids
  const wanted = new Set(sampleIds[what] ?? [])
  const picked = ids.filter((id) => wanted.has(id))
  return picked.length > 0 ? picked : ids.slice(0, 1)
}

/** The kinds whose record pages make up most of the export; left-out pages answer 404. */
const cutKinds = new Set(['cartridge', 'bullet', 'powder'])

export function exportIds(
  what: string,
  ids: string[],
  env: Record<string, string | undefined> = process.env,
) {
  return cutKinds.has(what) ? pickIds(what, ids, env) : ids
}
