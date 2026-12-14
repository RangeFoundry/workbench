import type { I18n, MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { Button, Group, NativeSelect, Table } from '@mantine/core'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { fixedNumber, formatNumber, plainNumber } from '../i18n/number.ts'
import { type Interval, keyReadouts, statLines } from '../lib/group-readouts.ts'
import { clicksToAim, compassNames, offsetAngles, withGroup } from '../lib/target-editor.ts'
import { controlSize } from '../lib/theme.ts'
import { formatQuantity, unitsOf } from '../lib/units.ts'
import englishMessages from '../locales/en/components/target-editor-stats.json' with { type: 'json' }
import { LadderChrono } from './ladder-chrono.tsx'
import { LadderImpactNote } from './ladder-impact.tsx'
import { LazyLineChart } from './lazy-chart.tsx'
import { scoreLine } from './ring-scoring.tsx'
import type { Ed, System } from './target-editor-state.ts'

loadEnglish(englishMessages)

/** The compass words of an aim offset as shown in the offset row. */
const compassLabels: Record<keyof typeof compassNames, MessageDescriptor> = {
  N: /*i18n*/ { id: 'targetEditor.compassN', message: 'N' },
  NE: /*i18n*/ { id: 'targetEditor.compassNE', message: 'NE' },
  E: /*i18n*/ { id: 'targetEditor.compassE', message: 'E' },
  SE: /*i18n*/ { id: 'targetEditor.compassSE', message: 'SE' },
  S: /*i18n*/ { id: 'targetEditor.compassS', message: 'S' },
  SW: /*i18n*/ { id: 'targetEditor.compassSW', message: 'SW' },
  W: /*i18n*/ { id: 'targetEditor.compassW', message: 'W' },
  NW: /*i18n*/ { id: 'targetEditor.compassNW', message: 'NW' },
  centre: /*i18n*/ { id: 'targetEditor.compassCenter', message: 'center' },
}

/** The active group's score; without one, why and the target chip, which shows while the photo's chips do. */
function ScoreRow({ ed }: { ed: Ed }) {
  const { group, groupScore, score, detect } = ed
  const { i18n } = useLingui()
  if (!group?.face && !detect.openTarget) return null
  return (
    <Table.Tr>
      <Table.Th
        scope="row"
        title={`${i18n._({ id: 'targetEditor.sumRingValuesIncluded', message: 'Sum of the ring values of the included shots; decimal sum in brackets.' })}${groupScore?.usesOwnTenthRule ? ` ${score.ownRuleNote}` : ''}`}
      >
        {i18n._({ id: 'targetEditor.score', message: 'Score' })}
      </Table.Th>
      <Table.Td colSpan={3}>
        {groupScore ? (
          `${plainNumber(groupScore.score.total)}${groupScore.score.decimalTotal !== undefined ? ` (${fixedNumber(groupScore.score.decimalTotal, 1)})` : ''}`
        ) : (
          <Group gap="xs">
            {score.status}
            {detect.openTarget && (
              <Button size={controlSize.row.button} variant="default" onClick={detect.openTarget}>
                {i18n._({ id: 'holeDetection.target', message: 'Target' })}
              </Button>
            )}
          </Group>
        )}
      </Table.Td>
    </Table.Tr>
  )
}

/** The statistics of the active group: score, key values, offset and the clicks to the point of aim. */
export function StatsPanel({ ed, brief = ed.compact }: { ed: Ed; brief?: boolean }) {
  const { group, stats, system, groupScore, keyValues, optic, options, opticChoice, setOpticChoice, click } = ed
  const { t } = useTranslation()
  const { i18n } = useLingui()
  if (!group || !stats) return null
  const len = system.length
  const offset = stats.aimOffset
  const moa = unitsOf.correction.MOA
  const mrad = unitsOf.correction.mrad
  const angles = (a: number) => [formatNumber(moa.fromSi(a), moa.decimals), formatNumber(mrad.fromSi(a), mrad.decimals)]
  return (
    <div className="stats-panel">
      <Table className="readout-table" withRowBorders horizontalSpacing={4} verticalSpacing={0}>
        <caption className="visually-hidden">
          {i18n._({
            id: 'targetEditor.statistics',
            message: 'Statistics of {name}',
            values: { name: group.name },
          })}
        </caption>
        <Table.Thead>
          <Table.Tr>
            <Table.Th scope="col">
              <span className="visually-hidden">{i18n._({ id: 'targetEditor.value', message: 'Value' })}</span>
            </Table.Th>
            <Table.Th scope="col">{len.symbol}</Table.Th>
            <Table.Th scope="col">MOA</Table.Th>
            <Table.Th scope="col">mrad</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          <Table.Tr>
            <Table.Th
              scope="row"
              title={i18n._({
                id: 'targetEditor.shotsStatisticsExcludedShots',
                message: 'Shots in the statistics; excluded shots are shown and counted, not measured.',
              })}
            >
              {i18n._({ id: 'targetEditor.shots', message: 'Shots' })}
            </Table.Th>
            <Table.Td colSpan={3}>
              {stats.excludedCount
                ? i18n._({
                    id: 'targetEditor.excluded',
                    message: '{count} ({excluded} excluded)',
                    values: {
                      count: stats.shotCount,
                      excluded: stats.excludedCount,
                    },
                  })
                : plainNumber(stats.shotCount)}
            </Table.Td>
          </Table.Tr>
          <ScoreRow ed={ed} />
          {group.face && (
            <Table.Tr>
              <Table.Th
                scope="row"
                title={i18n._({
                  id: 'targetEditor.innerTensXAmong',
                  message: 'Inner tens (X) among the included shots.',
                })}
              >
                {i18n._({ id: 'targetEditor.innerTens', message: 'Inner tens' })}
              </Table.Th>
              <Table.Td colSpan={3}>
                {groupScore
                  ? plainNumber(groupScore.score.innerTenCount)
                  : i18n._({ id: 'targetEditor.notAvailable', message: 'n/a' })}
              </Table.Td>
            </Table.Tr>
          )}
          {keyValues
            .filter((r) => !brief || keyReadouts.includes(r.key))
            .map((r) => {
              const [a, b] = angles(r.angle)
              const range = (iv: Interval) =>
                i18n._({
                  id: 'targetEditor.intervalDegreesFreedom',
                  message: '{level, decimal} % interval {lower} to {upper} {unit} ({df, decimal} degrees of freedom)',
                  values: {
                    level: Math.round(iv.level * 100),
                    lower: formatQuantity('length', system, iv.lower),
                    upper: formatQuantity('length', system, iv.upper),
                    unit: len.symbol,
                    df: iv.degreesOfFreedom,
                  },
                })
              const c = r.circular
              const estimate = c && formatQuantity('length', system, c.value)
              const title = [
                t(r.help),
                r.interval &&
                  ` ${
                    r.interval.circular
                      ? i18n._({
                          id: 'targetEditor.assumesCircularSpread',
                          message: '{interval}; assumes circular spread.',
                          values: { interval: range(r.interval) },
                        })
                      : i18n._({
                          id: 'targetEditor.intervalOnly',
                          message: '{interval}.',
                          values: { interval: range(r.interval) },
                        })
                  }`,
                c &&
                  ` ${
                    c.interval
                      ? i18n._({
                          id: 'targetEditor.circularEstimateAssumesCircular',
                          message: 'Circular estimate {value} {unit}, {interval}; assumes circular spread.',
                          values: {
                            value: estimate ?? '',
                            unit: len.symbol,
                            interval: range(c.interval),
                          },
                        })
                      : i18n._({
                          id: 'targetEditor.circularEstimateNoInterval',
                          message: 'Circular estimate {value} {unit}; assumes circular spread.',
                          values: {
                            value: estimate ?? '',
                            unit: len.symbol,
                          },
                        })
                  }`,
              ].join('')
              return (
                <Table.Tr key={r.key}>
                  <Table.Th scope="row" title={title}>
                    {t(r.label)}
                  </Table.Th>
                  <Table.Td>{formatQuantity('length', system, r.value)}</Table.Td>
                  <Table.Td>{a}</Table.Td>
                  <Table.Td>{b}</Table.Td>
                </Table.Tr>
              )
            })}
          {offset && !ed.compact && (
            <>
              <Table.Tr>
                <Table.Th
                  scope="row"
                  title={i18n._({
                    id: 'targetEditor.groupCenterPointAim',
                    message: 'Group center from the point of aim.',
                  })}
                >
                  {i18n._({ id: 'targetEditor.offset', message: 'Offset' })}
                </Table.Th>
                <Table.Td>{formatQuantity('length', system, offset.distance)}</Table.Td>
                <Table.Td colSpan={2} title={i18n._(compassNames[offset.compass])}>
                  {i18n._(compassLabels[offset.compass])}
                </Table.Td>
              </Table.Tr>
              {(['x', 'y'] as const).map((axis) => {
                const d = axis === 'x' ? offset.dx : offset.dy
                const [a, b] = angles(offsetAngles(offset, group.distance)[axis])
                return (
                  <Table.Tr key={axis}>
                    <Table.Th
                      scope="row"
                      title={
                        axis === 'x'
                          ? i18n._({
                              id: 'targetEditor.rightPointAimPositive',
                              message: 'Right of the point of aim: positive.',
                            })
                          : i18n._({
                              id: 'targetEditor.abovePointAimPositive',
                              message: 'Above the point of aim: positive.',
                            })
                      }
                    >
                      {axis === 'x'
                        ? i18n._({ id: 'targetEditor.offsetHoriz', message: 'Offset horiz.' })
                        : i18n._({ id: 'targetEditor.offsetVert', message: 'Offset vert.' })}
                    </Table.Th>
                    <Table.Td>{formatQuantity('length', system, d)}</Table.Td>
                    <Table.Td>{a}</Table.Td>
                    <Table.Td>{b}</Table.Td>
                  </Table.Tr>
                )
              })}
              {click && (
                <Table.Tr>
                  <Table.Th
                    scope="row"
                    title={i18n._({
                      id: 'targetEditor.clicksMradMoaThat',
                      message:
                        'Clicks of {optic} ({mrad} mrad, {moa} MOA) that move the group center onto the point of aim.',
                      values: {
                        optic: click.label,
                        mrad: formatNumber(mrad.fromSi(click.click), 3),
                        moa: formatNumber(moa.fromSi(click.click), 3),
                      },
                    })}
                  >
                    {i18n._({ id: 'targetEditor.clicks', message: 'Clicks' })}
                  </Table.Th>
                  <Table.Td colSpan={3}>
                    {(() => {
                      const c = clicksToAim(offset, group.distance, click.click)
                      const direction = {
                        left: i18n._({ id: 'targetEditor.left', message: 'left' }),
                        right: i18n._({ id: 'targetEditor.right', message: 'right' }),
                        up: i18n._({ id: 'targetEditor.up', message: 'up' }),
                        down: i18n._({ id: 'targetEditor.down', message: 'down' }),
                      }
                      return i18n._({
                        id: 'targetEditor.clicksBoth',
                        message: '{horizontal, decimal} {horizontalDirection}, {vertical, decimal} {verticalDirection}',
                        values: {
                          horizontal: c.horizontal.clicks,
                          horizontalDirection: direction[c.horizontal.direction],
                          vertical: c.vertical.clicks,
                          verticalDirection: direction[c.vertical.direction],
                        },
                      })
                    })()}
                  </Table.Td>
                </Table.Tr>
              )}
            </>
          )}
        </Table.Tbody>
      </Table>
      {!optic && offset && !ed.compact && options.length > 0 && (
        <NativeSelect
          size={controlSize.row.input}
          label={i18n._({ id: 'targetEditor.opticClicks', message: 'Optic for clicks' })}
          data={[
            { value: '', label: i18n._({ id: 'targetEditor.none', message: 'None' }) },
            ...options.map((o) => ({ value: o.value, label: o.label })),
          ]}
          value={opticChoice}
          onChange={(e) => setOpticChoice(e.currentTarget.value)}
        />
      )}
    </div>
  )
}

/** A key value of the group as text with its unit; n/a without it. */
export function keyValueText(keyValues: Ed['keyValues'], system: System, key: string, i18n: I18n) {
  const r = keyValues.find((x) => x.key === key)
  return r
    ? `${formatQuantity('length', system, r.value)} ${system.length.symbol}`
    : i18n._({ id: 'targetEditor.notAvailable', message: 'n/a' })
}

/** The group's count and key values in one row. */
export function Headline({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { group, stats, keyValues, system } = ed
  if (!group || !stats) return null
  const keyValue = (key: string) => keyValueText(keyValues, system, key, i18n)
  return (
    <dl className="stat-head">
      <div>
        <dt>n</dt>
        <dd>{plainNumber(stats.shotCount)}</dd>
      </div>
      <div>
        <dt>{i18n._({ id: 'targetEditor.es', message: 'ES' })}</dt>
        <dd>{keyValue('extremeSpread')}</dd>
      </div>
      <div>
        <dt>{i18n._({ id: 'targetEditor.meanRadius', message: 'Mean radius' })}</dt>
        <dd>{keyValue('meanRadius')}</dd>
      </div>
      <div>
        <dt>{i18n._({ id: 'targetEditor.cep', message: 'CEP' })}</dt>
        <dd>{keyValue('cepElliptical')}</dd>
      </div>
    </dl>
  )
}

/** Groups per ladder step of the load: the extreme spread chart and its table. */
export function LadderPanel({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { charges, ladderRows, system, stepLabels, sheet, sessions, apply, impact } = ed
  if (!charges) return null
  const turn = system.correction
  const oneDistance = ladderRows.every((r) => r.length !== undefined)
  const len = system.length
  return (
    <div className="ladder-groups">
      {ladderRows.length >= 2 ? (
        <LazyLineChart
          x={ladderRows.map((r) => system.charge.fromSi(r.charge))}
          y={ladderRows.map((r) => turn.fromSi(r.angle))}
          xLabel={i18n._({
            id: 'targetEditor.chargeUnit',
            message: 'Charge ({unit})',
            values: { unit: system.charge.symbol },
          })}
          yLabel={i18n._({
            id: 'targetEditor.extremeSpreadUnit',
            message: 'Extreme spread ({unit})',
            values: { unit: turn.symbol },
          })}
          title={i18n._({
            id: 'targetEditor.groupExtremeSpreadAgainst',
            message: 'Group extreme spread against charge',
          })}
          description={i18n._({
            id: 'targetEditor.meanExtremeSpreadPer',
            message:
              'Mean extreme spread per ladder step as an angle, so groups at different distances compare, against charge; the table lists the values.',
          })}
          height={200}
        />
      ) : (
        <p className="note">
          {i18n._({
            id: 'targetEditor.groupsTwoMoreLadder',
            message: 'Groups at two or more ladder steps give a chart of size against charge.',
          })}
        </p>
      )}
      <Table className="readout-table" withRowBorders horizontalSpacing={4} verticalSpacing={0}>
        <caption className="visually-hidden">
          {i18n._({ id: 'targetEditor.groupsPerLadderStep', message: 'Groups per ladder step' })}
        </caption>
        <Table.Thead>
          <Table.Tr>
            <Table.Th scope="col">{i18n._({ id: 'targetEditor.step', message: 'Step' })}</Table.Th>
            <Table.Th scope="col">{system.charge.symbol}</Table.Th>
            <Table.Th scope="col">{i18n._({ id: 'targetEditor.groups', message: 'Groups' })}</Table.Th>
            <Table.Th scope="col">
              {i18n._({
                id: 'targetEditor.esUnit',
                message: 'ES ({unit})',
                values: { unit: turn.symbol },
              })}
            </Table.Th>
            {oneDistance && (
              <Table.Th scope="col">
                {i18n._({
                  id: 'targetEditor.esUnit',
                  message: 'ES ({unit})',
                  values: { unit: len.symbol },
                })}
              </Table.Th>
            )}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {ladderRows.map((r) => (
            <Table.Tr key={r.step}>
              <Table.Th scope="row">{stepLabels?.[r.step] ?? plainNumber(r.step + 1)}</Table.Th>
              <Table.Td>{formatQuantity('charge', system, r.charge)}</Table.Td>
              <Table.Td>{plainNumber(r.groups)}</Table.Td>
              <Table.Td>{formatQuantity('correction', system, r.angle)}</Table.Td>
              {r.length !== undefined && <Table.Td>{formatQuantity('length', system, r.length)}</Table.Td>}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <LadderChrono
        groups={sheet.groups}
        sessions={sessions}
        stepLabels={stepLabels}
        onLink={(id, shots) => apply((s) => withGroup(s, id, (g) => ({ ...g, shots })))}
      />
      <LadderImpactNote impact={impact} system={system} />
    </div>
  )
}

/** The statistics box of the canvas and the exports: the group's name, lines and score. */
export function StatsBoxContent({ ed }: { ed: Ed }) {
  const translator = useTranslation()
  const { i18n } = useLingui()
  const { group, stats, keyValues, system, groupScore } = ed
  if (!group || !stats) return null
  return (
    <>
      <strong>{group.name}</strong>
      {statLines(stats, keyValues, system, translator).map((line) => (
        <span key={line}>{line}</span>
      ))}
      {groupScore && (
        <span>
          {i18n._({
            id: 'targetEditor.scoreLine',
            message: 'Score {score}',
            values: { score: scoreLine(groupScore) ?? '' },
          })}
        </span>
      )}
    </>
  )
}
