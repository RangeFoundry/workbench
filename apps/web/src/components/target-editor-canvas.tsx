import { useLingui } from '@lingui/react'
import type { CalibrationReference, TargetSheet } from '@rangefoundry/schema'
import type { CSSProperties } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import { frameOf, withGroup } from '../lib/target-editor.ts'
import { type Point, turnedBox } from '../lib/target-geometry.ts'
import { controlSize } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/target-editor-canvas.json' with { type: 'json' }
import { refPoints, type Selection, TargetCanvas } from './target-canvas.tsx'
import type { Ed } from './target-editor-state.ts'
import { StatsBoxContent } from './target-editor-stats.tsx'

loadEnglish(englishMessages)

/** The reference with its points replaced; none when the points are fewer than its kind needs. */
function withPoints(r: CalibrationReference, [p0, p1, p2, p3]: Point[]): CalibrationReference | undefined {
  if (r.kind === 'line') return p0 && p1 && { ...r, a: p0, b: p1 }
  if (r.kind === 'ringCentre') return p0 && p1 && { ...r, centre: p0, edge: p1 }
  if (r.kind === 'ringEdge') return p0 && p1 && p2 && { ...r, points: [p0, p1, p2] }
  return p0 && p1 && p2 && p3 && { ...r, corners: [p0, p1, p2, p3] }
}

/** The reference point `pi` of reference `ri` moved to `p`; the sheet as it was when that gives no scale. */
function movedReference(s: TargetSheet, ri: number, pi: number, p: Point): TargetSheet {
  const r = s.references[ri]
  if (!r) return s
  const pts = refPoints(r)
  pts[pi] = p
  const moved = withPoints(r, pts)
  if (!moved) return s
  const next = { ...s, references: s.references.map((x, j) => (j === ri ? moved : x)) }
  return frameOf(next) ? next : s
}

/** The selection after a click on `sel`: with Shift it joins the selected shots of its group or leaves them, else it is selected alone. */
function pickShot(list: Selection[], sel: Selection | undefined, add?: boolean): Selection[] {
  if (!sel) return []
  if (!add) return [sel]
  const mine = list.filter((x) => x.group === sel.group)
  const rest = mine.filter((x) => x.index !== sel.index)
  return rest.length < mine.length ? rest : [...mine, sel]
}

/** The canvas stage: the target with its hint, notes and start actions; a photo can be dropped on it. */
export function Canvas({ ed }: { ed: Ed }) {
  const {
    sheet,
    frame,
    group,
    selected,
    tool,
    pending,
    overlays,
    filter,
    photo,
    describe,
    stats,
    setSelected,
    setActive,
    addShot,
    dragKey,
    shotAt,
    apply,
    applyCal,
    toggle,
    remove,
    onPoint,
    view,
    layer,
    score,
    detect,
    hint,
    help,
    blankSheet,
    startActions,
    takePhoto,
    unscaled,
    coarse,
  } = ed
  const { i18n } = useLingui()
  const statsBox = group && stats && <StatsBoxContent ed={ed} />
  const photoBox =
    photo && photo !== 'missing' ? turnedBox(photo.width, photo.height, sheet.photoRotation ?? 0) : undefined
  return (
    <div
      className="target-stage"
      // a phone with its panels open gives the stage the photo's shape
      style={photoBox && ({ '--photo-ratio': `${photoBox.w} / ${photoBox.h}` } as CSSProperties)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void takePhoto([...e.dataTransfer.files].find((f) => f.type.startsWith('image/')))
      }}
    >
      <TargetCanvas
        sheet={sheet}
        frame={frame}
        photo={photo === 'missing' ? undefined : photo}
        face={score.outline}
        active={group?.id}
        selected={selected}
        tool={tool}
        pending={pending}
        overlays={overlays}
        filter={filter}
        marker={sheet.markerDiameter}
        describe={describe}
        statsBox={statsBox}
        onSelect={(sel, add) => {
          setSelected(pickShot(selected, sel, add))
          if (sel) setActive(sel.group)
        }}
        onAdd={addShot}
        onMove={(sel, q, first) => {
          if (first) dragKey.current++
          shotAt(sel, (s) => ({ ...s, x: q.x, y: q.y }), `drag${dragKey.current}`)
        }}
        onAimMove={(gid, q, first) => {
          if (first) dragKey.current++
          apply((s) => withGroup(s, gid, (g) => ({ ...g, aim: q })), `drag${dragKey.current}`)
        }}
        onRefMove={(ri, pi, p, first) => {
          if (first) dragKey.current++
          applyCal((s) => movedReference(s, ri, pi, p), `drag${dragKey.current}`)
        }}
        onToggle={toggle}
        onDelete={remove}
        onNudge={(sel, dx, dy) =>
          shotAt(sel, (s) => ({ ...s, x: s.x + dx, y: s.y + dy }), `nudge:${sel.group}:${sel.index}`)
        }
        onPoint={onPoint}
        view={view}
        layer={layer}
      />
      {detect.progressBar}
      {detect.chips}
      {/* the tool hint and the last message, on the canvas: nothing moves when it changes */}
      <p className="target-status" role="status" title={hint}>
        {hint}
      </p>
      {!hint && help && (
        <p className="target-help" aria-hidden="true">
          {help}
        </p>
      )}
      {blankSheet && (
        <div className="canvas-start">
          <p>
            {coarse
              ? i18n._({
                  id: 'targetEditor.drawnTargetTapShots',
                  message:
                    'A drawn target. Place shots, then tap where each shot hit. Or add a photo of the target: take or choose one.',
                })
              : i18n._({
                  id: 'targetEditor.drawnTargetPlaceShots',
                  message:
                    'A drawn target. Place shots, then click where each shot hit. Or add a photo of the target: choose, drop or paste one.',
                })}
          </p>
          {startActions(controlSize.bar.button)}
        </div>
      )}
      {photo === 'missing' && (
        <p className="canvas-note">
          {i18n._({
            id: 'targetEditor.photoSheetBrowserShots',
            message: 'The photo of this sheet is not in this browser; its shots are kept.',
          })}
        </p>
      )}
      {unscaled && (
        <p className="canvas-note">
          {i18n._({
            id: 'targetEditor.markReferenceKnownSize',
            message: 'Mark a reference of known size (Calibrate) to place shots.',
          })}
        </p>
      )}
    </div>
  )
}
