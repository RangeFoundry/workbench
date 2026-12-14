import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import {
  ActionIcon,
  Button,
  Checkbox,
  ColorSwatch,
  Flex,
  NativeSelect,
  Radio,
  Slider,
  Table,
  TextInput,
} from '@mantine/core'
import type { ShotGroup, TargetSheet } from '@rangefoundry/schema'
import { Check, Plus, RotateCcw, Trash } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import { decimalMark, fixedNumber, formatNumber, plainNumber } from '../i18n/number.ts'
import { withoutBulls } from '../lib/face-sheet.ts'
import { typedFieldValue } from '../lib/field-spec.ts'
import { freeId } from '../lib/firearm.ts'
import { nth } from '../lib/nth.ts'
import { groupColour, groupColours, newGroup } from '../lib/target-editor.ts'
import type { Point } from '../lib/target-geometry.ts'
import { controlSize } from '../lib/theme.ts'
import { withUnit } from '../lib/units.ts'
import englishMessages from '../locales/en/components/target-editor-panels.json' with { type: 'json' }
import { shotText } from './ring-scoring.tsx'
import { SiField } from './si-field.tsx'
import { toolPoints } from './target-canvas.tsx'
import { type Ed, noReference, type RefKind, refHints, refNames } from './target-editor-state.ts'
import { useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

/** Names of the group colors (`groupColours`), for the swatches' accessible names. */
const colourNames = [
  /*i18n*/ { id: 'targetEditor.blue', message: 'Blue' },
  /*i18n*/ { id: 'targetEditor.orange', message: 'Orange' },
  /*i18n*/ { id: 'targetEditor.green', message: 'Green' },
  /*i18n*/ { id: 'targetEditor.ocher', message: 'Ocher' },
  /*i18n*/ { id: 'targetEditor.pink', message: 'Pink' },
  /*i18n*/ { id: 'targetEditor.purple', message: 'Purple' },
]

/** A coordinate cell of the shot table: the typed text while focused, the value's text otherwise. */
function CoordInput({
  label,
  si,
  onCommit,
  disabled,
}: {
  label: string
  si: number | undefined
  onCommit: (si: number) => void
  disabled?: boolean
}) {
  const { system } = useUnits()
  const [draft, setDraft] = useState<string>()
  const len = system.length
  return (
    <input
      // a native number input reads and writes the point only
      {...(decimalMark() === '.' ? { type: 'number', step: 'any' } : { type: 'text' })}
      aria-label={label}
      disabled={disabled}
      value={draft ?? (si === undefined ? '' : formatNumber(len.fromSi(si), len.decimals))}
      onChange={(e) => {
        const text = e.currentTarget.value
        setDraft(text)
        const v = typedFieldValue('length', system, text).si
        if (v !== undefined) onCommit(v)
      }}
      onBlur={() => setDraft(undefined)}
    />
  )
}

/** A labeled row of the property grid that is not a field. */
function Row({
  label,
  help,
  className,
  children,
}: {
  label: string
  help?: string | undefined
  /** More classes of the row, and of its value as `<class>-value`. */
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ? `prop-row ${className}` : 'prop-row'}>
      <span className="prop-label" title={help}>
        {label}
      </span>
      <span className={className ? `prop-value ${className}-value` : 'prop-value'}>{children}</span>
    </div>
  )
}

/** The photo's display filters: contrast and darken. */
export function FilterPanel({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { sheet, filter, setFilter } = ed
  /** A filter's row: the slider, its value beside it and a reset to `none`, the photo as it is. */
  const row = (
    key: 'contrast' | 'darken',
    label: string,
    range: { min: number; max: number; step: number; none: number },
    text: (v: number) => string,
  ) => (
    <Row
      key={key}
      label={label}
      help={i18n._({
        id: 'targetEditor.displayOnlyFileUnchanged',
        message: 'Display only; the file is unchanged.',
      })}
      className="filter-row"
    >
      <Slider
        size="sm"
        min={range.min}
        max={range.max}
        step={range.step}
        disabled={!sheet.photo}
        value={filter[key]}
        onChange={(v) => setFilter({ ...filter, [key]: v })}
        thumbLabel={label}
        label={null}
      />
      <output className="filter-readout">{text(filter[key])}</output>
      <ActionIcon
        variant="subtle"
        size={controlSize.row.icon}
        aria-label={i18n._({
          id: 'targetEditor.resetLabel',
          message: 'Reset {label}',
          values: { label },
        })}
        title={i18n._({
          id: 'targetEditor.resetLabel',
          message: 'Reset {label}',
          values: { label },
        })}
        disabled={filter[key] === range.none}
        onClick={() => setFilter({ ...filter, [key]: range.none })}
      >
        <RotateCcw size={12} aria-hidden="true" />
      </ActionIcon>
    </Row>
  )
  return (
    <div className="prop-grid">
      {row(
        'contrast',
        i18n._({ id: 'targetEditor.contrast', message: 'Contrast' }),
        { min: 0.5, max: 3, step: 0.1, none: 1 },
        (v) => fixedNumber(v, 1),
      )}
      {row(
        'darken',
        i18n._({ id: 'targetEditor.darken', message: 'Darken' }),
        { min: 0, max: 0.8, step: 0.05, none: 0 },
        (v) => `${plainNumber(Math.round(v * 100))} %`,
      )}
    </div>
  )
}

/** The shot marker's diameter. */
export function MarkerField({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { sheet, apply } = ed
  return (
    <div className="prop-grid">
      <SiField
        spec={{
          key: 'markerDiameter',
          label: /*i18n*/ { id: 'targetEditor.marker', message: 'Marker' },
          help: /*i18n*/ {
            id: 'targetEditor.markerHelp',
            message:
              'Shot mark diameter; the bullet diameter centers a mark on a torn hole. Empty: fixed size on screen.',
          },
          quantity: 'length',
          min: 0,
          positive: true,
        }}
        si={sheet.markerDiameter}
        onCommit={(si) =>
          apply(
            ({ markerDiameter: _, ...s }) => (si === undefined ? s : { ...s, markerDiameter: si }),
            'markerDiameter',
          )
        }
        placeholder={i18n._({ id: 'targetEditor.screenSize', message: 'screen size' })}
      />
    </div>
  )
}

/** One scale reference of a photo: its known size and Remove. */
function ReferenceRow({ ed, r, i }: { ed: Ed; r: TargetSheet['references'][number]; i: number }) {
  const { i18n } = useLingui()
  const { sheet, frame, applyCal } = ed
  const cal = frame?.calibration
  const factor = cal?.factors[i]
  const dev = cal && factor !== undefined ? factor / cal.scale - 1 : undefined
  const label = /*i18n*/ {
    id: 'targetEditor.referenceLabel',
    message: '{kind} {n, decimal}',
    values: { kind: i18n._(refNames[r.kind]).split(',')[0] ?? '', n: i + 1 },
  }
  const help =
    dev === undefined || sheet.references.length < 2
      ? refNames[r.kind]
      : /*i18n*/ {
          id: 'targetEditor.scaleMean',
          message: '{kind}; scale {deviation} % from the mean',
          values: {
            kind: i18n._(refNames[r.kind]),
            deviation: `${dev >= 0 ? '+' : ''}${fixedNumber(dev * 100, 2)}`,
          },
        }
  const key = r.kind === 'line' ? 'length' : r.kind === 'rectangle' ? 'width' : 'diameter'
  const value = (r as Record<string, unknown>)[key] as number
  return (
    <div className="ref-row">
      <SiField
        spec={{
          key: `ref${i}`,
          label,
          help,
          quantity: 'length',
          min: 0,
          positive: true,
          required: true,
        }}
        si={value}
        onCommit={(si) =>
          si &&
          applyCal(
            (s) => ({
              ...s,
              references: s.references.map((x, j) => (j === i ? { ...x, [key]: si } : x)),
            }),
            `ref${i}`,
          )
        }
      />
      <ActionIcon
        variant="subtle"
        size={controlSize.row.icon}
        aria-label={i18n._({
          id: 'targetEditor.removeLabel',
          message: 'Remove {label}',
          values: { label: i18n._(label) },
        })}
        disabled={sheet.references.length === 1 && sheet.groups.some((g) => g.shots.length)}
        title={
          sheet.references.length === 1 && sheet.groups.some((g) => g.shots.length)
            ? i18n._({
                id: 'targetEditor.lastReferenceStaysWhile',
                message: 'The last reference stays while there are shots.',
              })
            : undefined
        }
        onClick={() => applyCal((s) => ({ ...s, references: s.references.filter((_, j) => j !== i) }))}
      >
        <Trash size={14} aria-hidden="true" />
      </ActionIcon>
    </div>
  )
}

/** The Calibrate panel: scale references, rotation and origin; none on a drawn target. */
export function ScalePanel({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { sheet, refKind, setRefKind, known, setKnown, tool, calTool, applyCal, frame } = ed
  const cal = frame?.calibration
  if (!sheet.photo)
    return (
      <p className="note">
        {i18n._({
          id: 'targetEditor.drawnTargetShotsTarget',
          message: 'A drawn target: shots in target coordinates, no scale needed.',
        })}
      </p>
    )
  return (
    <div className="prop-grid">
      <NativeSelect
        label={i18n._({ id: 'targetEditor.reference', message: 'Reference' })}
        size={controlSize.row.input}
        data={Object.entries(refNames).map(([value, label]) => ({ value, label: i18n._(label) }))}
        value={refKind}
        onChange={(e) => setRefKind(e.currentTarget.value as RefKind)}
        title={i18n._(refHints[refKind])}
      />
      {refKind === 'rectangle' ? (
        <>
          <SiField
            spec={{
              key: 'w',
              label: /*i18n*/ { id: 'targetEditor.width', message: 'Width' },
              quantity: 'length',
              min: 0,
              positive: true,
            }}
            si={known.width}
            onCommit={(si) => setKnown({ ...known, width: si })}
          />
          <SiField
            spec={{
              key: 'h',
              label: /*i18n*/ { id: 'targetEditor.height', message: 'Height' },
              quantity: 'length',
              min: 0,
              positive: true,
            }}
            si={known.height}
            onCommit={(si) => setKnown({ ...known, height: si })}
          />
        </>
      ) : (
        <SiField
          spec={{
            key: 'len',
            label:
              refKind === 'line'
                ? /*i18n*/ { id: 'targetEditor.knownLength', message: 'Known length' }
                : /*i18n*/ { id: 'targetEditor.ringDiameter', message: 'Ring diameter' },
            quantity: 'length',
            min: 0,
            positive: true,
          }}
          si={known.length}
          onCommit={(si) => setKnown({ ...known, length: si })}
        />
      )}
      <Button
        size={controlSize.row.button}
        variant={toolPoints[tool] ? 'filled' : 'default'}
        className="wide"
        data-cal="mark"
        disabled={refKind === 'rectangle' ? !(known.width && known.height) : !known.length}
        onClick={() => calTool('mark', refKind)}
        title={i18n._(refHints[refKind])}
      >
        {i18n._({ id: 'targetEditor.markPhoto', message: 'Mark on photo' })}
      </Button>
      {sheet.references.map((r, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- references keep their order
        <ReferenceRow key={i} ed={ed} r={r} i={i} />
      ))}
      {sheet.references.length > 1 && cal && (
        <Row
          label={i18n._({ id: 'targetEditor.spread', message: 'Spread' })}
          help={i18n._({
            id: 'targetEditor.largestMinusSmallestReference',
            message:
              'Largest minus smallest reference scale over their mean. An angled photo shows here; a rectangle corrects it.',
          })}
        >
          {fixedNumber(cal.spread * 100, 2)} %
        </Row>
      )}
      <SiField
        spec={{
          key: 'targetRotation',
          label: /*i18n*/ { id: 'targetEditor.targetAxisAngle', message: 'Target axis angle' },
          help: /*i18n*/ {
            id: 'targetEditor.targetAxisAngleHelp',
            message: "Angle of the target's x axis on the photo, counter-clockwise. Shots stay on their holes.",
          },
          quantity: 'angle',
        }}
        si={sheet.targetRotation}
        onCommit={(si) => applyCal((s) => ({ ...withoutBulls(s), targetRotation: si ?? 0 }), 'targetRotation')}
      />
      <Row
        label={i18n._({ id: 'targetEditor.originPoint', message: 'Origin point' })}
        help={i18n._({
          id: 'targetEditor.photoPointTarget0',
          message: 'The photo point of target (0, 0). Shots stay on their holes.',
        })}
      >
        <Button
          size={controlSize.row.button}
          variant={tool === 'origin' ? 'filled' : 'default'}
          data-cal="origin"
          onClick={() => calTool('origin', 'origin')}
        >
          {i18n._({ id: 'targetEditor.setPhoto', message: 'Set on photo' })}
        </Button>
      </Row>
    </div>
  )
}

/** The colors offered: the series colors and a stored color that is not one of them. */
function coloursOf(group: ShotGroup | undefined, i18n: I18n) {
  if (!group) return []
  const colour = groupColour(group.colour)
  return [
    ...groupColours.map((c, i) => {
      const name = colourNames[i]
      return { value: c, label: name ? i18n._(name) : c }
    }),
    ...(groupColours.includes(colour)
      ? []
      : [
          {
            value: colour,
            label: i18n._({
              id: 'targetEditor.colorName',
              message: 'Color {color}',
              values: { color: colour },
            }),
          },
        ]),
  ]
}

/** The active group's settings: name, color, distance, ladder step, point of aim and score. */
export function GroupPanel({ ed }: { ed: Ed }) {
  const {
    sheet,
    group,
    system,
    frame,
    tool,
    startTool,
    apply,
    onGroup,
    score,
    charges,
    stepLabels,
    step,
    uid,
    newDistance,
    setActive,
    setSelected,
    deleteGroup,
  } = ed
  const { i18n } = useLingui()
  const len = system.length
  const colours = coloursOf(group, i18n)
  return (
    <div className="prop-grid">
      {/* above the list: a delete that shortens the list moves neither button (a double click deletes two groups) */}
      <span className="row-buttons wide group-actions">
        <Button
          size={controlSize.row.button}
          variant="default"
          leftSection={<Plus size={12} aria-hidden="true" />}
          disabled={sheet.groups.length >= 50}
          onClick={() => {
            const g = newGroup(
              sheet,
              freeId(
                'g',
                sheet.groups.map((x) => x.id),
              ),
              group?.distance ?? newDistance.current,
              i18n,
            )
            const linked = charges && step !== undefined ? { ...g, ladderStep: step } : g
            apply((s) => ({ ...s, groups: [...s.groups, linked] }))
            setActive(g.id)
          }}
        >
          {i18n._({ id: 'targetEditor.addGroup', message: 'Add group' })}
        </Button>
        <Button
          size={controlSize.row.button}
          variant="default"
          color="red"
          title={i18n._({
            id: 'targetEditor.deleteActiveGroupUndo',
            message: 'Delete the active group; Undo brings it back',
          })}
          disabled={!group || sheet.groups.length < 2}
          onClick={deleteGroup}
        >
          {i18n._({ id: 'targetEditor.delete', message: 'Delete' })}
        </Button>
      </span>
      <div className="wide">
        <Radio.Group
          label={i18n._({ id: 'targetEditor.groups', message: 'Groups' })}
          labelProps={{ className: 'visually-hidden' }}
          name={`${uid}-group`}
          value={group?.id ?? ''}
          onChange={(id) => {
            setActive(id)
            setSelected([])
          }}
        >
          <div className="group-list">
            {sheet.groups.map((g) => (
              <Radio.Card key={g.id} value={g.id} className="group-item" withBorder={false}>
                <span className="swatch" style={{ background: groupColour(g.colour) }} aria-hidden="true" />
                <span className="group-name">{g.name}</span>
                <span className="group-count">
                  {plainNumber(g.shots.filter((s) => !s.excluded).length)}
                  {g.shots.some((s) => s.excluded) ? `+${plainNumber(g.shots.filter((s) => s.excluded).length)}` : ''}
                </span>
              </Radio.Card>
            ))}
          </div>
        </Radio.Group>
      </div>
      {group && (
        <>
          <TextInput
            label={i18n._({ id: 'targetEditor.groupName', message: 'Group name' })}
            classNames={{ input: 'group-name-input' }}
            size={controlSize.row.input}
            value={group.name}
            maxLength={200}
            error={group.name ? undefined : i18n._({ id: 'targetEditor.enterName', message: 'Enter a name.' })}
            onChange={(e) => {
              const name = e.currentTarget.value
              onGroup((g) => ({ ...g, name }), `name ${group.id}`)
            }}
          />
          <Radio.Group
            label={i18n._({ id: 'targetEditor.colorLabel', message: 'Color' })}
            className="colour-row"
            size={controlSize.row.input}
            name={`${uid}-colour`}
            value={groupColour(group.colour)}
            onChange={(colour) => onGroup((g) => ({ ...g, colour }), `color ${group.id}`)}
          >
            <Flex wrap="wrap" justify="flex-end">
              {colours.map((c) => (
                <Radio.Card
                  key={c.value}
                  value={c.value}
                  aria-label={c.label}
                  title={c.label}
                  className="swatch-card"
                  withBorder={false}
                >
                  <ColorSwatch component="span" color={c.value} size={16}>
                    {c.value === groupColour(group.colour) && <Check size={10} color="#fff" aria-hidden="true" />}
                  </ColorSwatch>
                </Radio.Card>
              ))}
            </Flex>
          </Radio.Group>
          <SiField
            spec={{
              key: 'distance',
              label: /*i18n*/ { id: 'targetEditor.distance', message: 'Distance' },
              help: /*i18n*/ {
                id: 'targetEditor.distanceHelp',
                message: 'Muzzle to target; the angles use it.',
              },
              quantity: 'range',
              min: 0,
              positive: true,
              required: true,
            }}
            si={group.distance}
            onCommit={(si) => si && onGroup((g) => ({ ...g, distance: si }), `distance ${group.id}`)}
          />
          {charges && (
            <NativeSelect
              label={i18n._({ id: 'targetEditor.ladderStep', message: 'Ladder step' })}
              size={controlSize.row.input}
              data={[
                { value: '', label: i18n._({ id: 'targetEditor.none', message: 'None' }) },
                ...charges.map((c, i) => ({
                  value: String(i),
                  label: i18n._({
                    id: 'targetEditor.stepCharge',
                    message: '{step}: {charge}',
                    values: {
                      step: stepLabels?.[i] ?? String(i + 1),
                      charge: withUnit('charge', system, c),
                    },
                  }),
                })),
              ]}
              value={group.ladderStep === undefined ? '' : String(group.ladderStep)}
              onChange={(e) => {
                const v = e.currentTarget.value
                onGroup(({ ladderStep: _, ...g }) => (v === '' ? g : { ...g, ladderStep: Number(v) }))
              }}
            />
          )}
          <div className="prop-row aim-row">
            <span
              className="prop-label"
              title={i18n._({
                id: 'targetEditor.eachGroupSPoint',
                message:
                  "Each group's point of aim: Set, then click it on the target, or type x and y in target coordinates; drag it in Move mode.",
              })}
            >
              {i18n._({
                id: 'targetEditor.aimUnit',
                message: 'Aim ({unit})',
                values: { unit: len.symbol },
              })}
            </span>
            <span className="prop-value aim-fields">
              {(['x', 'y'] as const).map((axis) => (
                <span key={axis} className="aim-axis">
                  <span aria-hidden="true">{axis}</span>
                  <CoordInput
                    label={i18n._({
                      id: 'targetEditor.pointOfAimAxis',
                      message: 'Point of aim {axis}',
                      values: { axis },
                    })}
                    si={group.aim?.[axis]}
                    disabled={!frame}
                    onCommit={(v) =>
                      onGroup((g) => ({ ...g, aim: { x: 0, y: 0, ...g.aim, [axis]: v } }), `aim ${group.id}:${axis}`)
                    }
                  />
                </span>
              ))}
            </span>
          </div>
          <span className="row-buttons wide">
            <Button
              size={controlSize.row.button}
              variant={tool === 'aim' ? 'filled' : 'default'}
              disabled={!frame}
              title={
                frame
                  ? i18n._({
                      id: 'targetEditor.clickPointAimTarget',
                      message: 'Click the point of aim on the target',
                    })
                  : i18n._(noReference)
              }
              onClick={() => startTool('aim')}
            >
              {i18n._({ id: 'targetEditor.set', message: 'Set' })}
            </Button>
            <Button
              size={controlSize.row.button}
              variant="default"
              disabled={!group.aim}
              onClick={() => onGroup(({ aim: _, ...g }) => g)}
            >
              {i18n._({ id: 'targetEditor.clear', message: 'Clear' })}
            </Button>
          </span>
          {score.panel}
        </>
      )}
    </div>
  )
}

/** The add shot button of the shots panel's head. */
export function AddShotButton({ ed, addShot }: { ed: Ed; addShot: (q: Point) => void }) {
  const { i18n } = useLingui()
  const { group, frame, root } = ed
  if (!group) return null
  return (
    <Button
      size={controlSize.row.button}
      variant="default"
      leftSection={<Plus size={12} aria-hidden="true" />}
      disabled={!frame || group.shots.length >= 1000}
      onClick={() => {
        addShot(group.aim ?? { x: 0, y: 0 })
        // the new shot takes the focus, so Alt and the arrow keys move it at once
        const at = `${group.id} ${group.shots.length}`
        requestAnimationFrame(() => root.current?.querySelector<SVGElement>(`[data-shot="${CSS.escape(at)}"]`)?.focus())
      }}
      title={
        frame
          ? i18n._({
              id: 'targetEditor.shotPointAimOrigin',
              message: 'A shot at the point of aim (or the origin); move it with Alt and the arrow keys or the fields.',
            })
          : i18n._(noReference)
      }
    >
      {i18n._({ id: 'targetEditor.addShot', message: 'Add shot' })}
    </Button>
  )
}

/** The shot table of the active group; a long group renders the rows in view only. */
export function ShotsPanel({ ed }: { ed: Ed }) {
  const {
    group,
    system,
    groupScore,
    score,
    scrollFocus,
    shotWindow,
    setShotScroll,
    selected,
    setSelected,
    shotAt,
    toggle,
    remove,
    clearShots,
  } = ed
  const { i18n } = useLingui()
  if (!group) return null
  const len = system.length
  const { windowed, firstRow, lastRow, rowHeight, shotCount } = shotWindow
  return (
    <div className="shots-panel">
      {group.shots.length > 0 && (
        <div className="row-buttons">
          <Button
            size={controlSize.row.button}
            variant="default"
            leftSection={<Trash size={12} aria-hidden="true" />}
            onClick={() => void clearShots()}
          >
            {i18n._({ id: 'targetEditor.clearAll', message: 'Clear all' })}
          </Button>
        </div>
      )}
      <div
        className="scroll shots-scroll"
        {...scrollFocus}
        onScroll={(e) =>
          windowed && setShotScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })
        }
      >
        {/* the rows out of view of a long group are room only */}
        <div
          style={
            windowed
              ? {
                  paddingTop: firstRow * rowHeight,
                  paddingBottom: (shotCount - lastRow) * rowHeight,
                }
              : undefined
          }
        >
          <Table className="shot-table" withRowBorders horizontalSpacing={4} verticalSpacing={0} stickyHeader>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">#</Table.Th>
                <Table.Th scope="col">x ({len.symbol})</Table.Th>
                <Table.Th scope="col">y ({len.symbol})</Table.Th>
                {group.face && (
                  <Table.Th
                    scope="col"
                    title={`${i18n._({ id: 'targetEditor.ringValueTenthsWhere', message: 'Ring value, with tenths where the target has them; X: inner ten. Excluded shots show their value and do not count in the total.' })}${groupScore?.usesOwnTenthRule ? ` ${score.ownRuleNote}` : ''}`}
                  >
                    {i18n._({ id: 'targetEditor.score', message: 'Score' })}
                  </Table.Th>
                )}
                <Table.Th
                  scope="col"
                  title={i18n._({
                    id: 'targetEditor.excludedLeftOutStatistics',
                    message: 'Excluded: left out of the statistics, still shown and counted',
                  })}
                >
                  {i18n._({ id: 'targetEditor.excl', message: 'Excl.' })}
                </Table.Th>
                <Table.Th scope="col">
                  <span className="visually-hidden">{i18n._({ id: 'targetEditor.delete', message: 'Delete' })}</span>
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {group.shots.slice(firstRow, lastRow).map((s, j) => {
                const i = firstRow + j
                const sel = { group: group.id, index: i }
                const coord = (axis: 'x' | 'y') => (
                  <CoordInput
                    label={i18n._({
                      id: 'targetEditor.shotAxis',
                      message: 'Shot {n} {axis}',
                      values: { n: i + 1, axis },
                    })}
                    si={s[axis]}
                    onCommit={(v) => shotAt(sel, (x) => ({ ...x, [axis]: v }), `${group.id}:${axis}:${i}`)}
                  />
                )
                return (
                  <Table.Tr
                    key={i}
                    data-selected={selected.some((x) => x.group === group.id && x.index === i) || undefined}
                    // a row's fields and buttons take the keyboard; a click or a field's focus selects its shot
                    onClick={() => setSelected([sel])}
                    onFocus={() => setSelected([sel])}
                  >
                    <Table.Th scope="row">{plainNumber(i + 1)}</Table.Th>
                    <Table.Td>{coord('x')}</Table.Td>
                    <Table.Td>{coord('y')}</Table.Td>
                    {group.face && <Table.Td>{groupScore ? shotText(nth(groupScore.score.shots, i)) : '…'}</Table.Td>}
                    <Table.Td>
                      <Checkbox
                        size="xs"
                        aria-label={i18n._({
                          id: 'targetEditor.excludeShot',
                          message: 'Exclude shot {n}',
                          values: { n: i + 1 },
                        })}
                        checked={!!s.excluded}
                        onChange={() => toggle(sel)}
                      />
                    </Table.Td>
                    <Table.Td>
                      <ActionIcon
                        variant="subtle"
                        size={controlSize.row.icon}
                        aria-label={i18n._({
                          id: 'targetEditor.deleteShot',
                          message: 'Delete shot {n}',
                          values: { n: i + 1 },
                        })}
                        onClick={(e) => {
                          // the row's click would select the shot that is gone
                          e.stopPropagation()
                          remove([sel])
                        }}
                      >
                        <Trash size={14} aria-hidden="true" />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
        </div>
      </div>
    </div>
  )
}
