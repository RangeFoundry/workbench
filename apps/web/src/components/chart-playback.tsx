import { ActionIcon, Button, Group, Menu } from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import type { ECharts } from 'echarts/core'
import {
  type ComponentProps,
  type CSSProperties,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from '../i18n/language.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import { baseAt, flightAt, flightTime, type StripModel } from '../lib/barrel-strip.ts'
import {
  advance,
  curvePoint,
  defaultFactor,
  eventStep,
  type PlaybackEvent,
  type PlaybackResult,
  type PlaybackSample,
  playbackEvents,
  sampler,
  scrubSteps,
  segmentAt,
  slowFactors,
  timeScrub,
  travelScrub,
} from '../lib/playback.ts'
import { controlSize } from '../lib/theme.ts'
import { msText, percentText, shownLength, type UnitSystem, withUnit } from '../lib/units.ts'
import { AppModal } from './app-modal.tsx'
import { EChart } from './echart.tsx'
import { SimulationNotice } from './simulation-notice.tsx'

const readouts = [
  ['time', msg('Time')],
  ['travel', msg('Travel')],
  ['velocity', msg('Velocity')],
  ['pressure', msg('Breech pressure')],
  ['burnt', msg('Burnt')],
] as const
type Texts = Record<(typeof readouts)[number][0], string>
/** The readouts as one sentence, for the slider value text and the event status. */
const sentence = (x: Texts, t: Translator['t']) =>
  t('{time}: travel {travel}, velocity {velocity}, breech pressure {pressure}, powder burnt {burnt}', x)

/** Outside React, so a frame writes the page without a render; a frame lands on each of `stops`, `reduce` shows the muzzle at once, Play runs `flight()` s past the muzzle time `end`. */
function controller(
  end: number,
  stops: readonly number[],
  reduce: boolean,
  draw: (t: number) => void,
  onPlaying: (playing: boolean) => void,
  flight: () => number,
) {
  let frame = 0
  let last = 0
  let until = end
  const c = {
    t: 0,
    factor: defaultFactor(end),
    playing: false,
    play() {
      if (c.playing) return
      if (reduce) return c.seek(end)
      if (c.t >= end) c.t = 0
      until = end + flight()
      last = performance.now()
      frame = requestAnimationFrame(step)
      c.playing = true
      onPlaying(true)
    },
    pause() {
      cancelAnimationFrame(frame)
      if (!c.playing) return
      c.playing = false
      onPlaying(false)
    },
    seek(t: number) {
      c.pause()
      c.t = t
      draw(t)
    },
  }
  const step = (now: number) => {
    // a background tab gets no frames; at most 100 ms count per frame, so playback resumes there
    c.t = advance(c.t, Math.min(Math.max(now - last, 0), 100) / 1000 / c.factor, until, stops)
    last = now
    draw(c.t)
    if (c.t < until) frame = requestAnimationFrame(step)
    else c.pause()
  }
  return c
}

type Nodes = Map<string, Element>

/** Writes the strip's bullet, gas and powder for the sample `s` at time `t`; none without a strip. */
function drawStrip(
  nodes: Nodes,
  strip: StripModel | undefined,
  s: PlaybackSample,
  t: number,
  end: number,
  maxMean: number,
) {
  if (!strip) return
  const set = (key: string, name: string, value: string) => nodes.get(key)?.setAttribute(name, value)
  const z = baseAt(strip, s.travel)
  // past the muzzle time only the bullet moves on; the values stay at the muzzle
  const flown = t > end ? flightAt(strip, s, t - end) : z
  set('bullet', 'transform', `translate(${flown.toFixed(3)} 0)`)
  set('gas', 'width', Math.max(z, 0).toFixed(3))
  set('gas', 'fill-opacity', (0.15 + (0.75 * s.meanPressure) / maxMean).toFixed(3))
  set('powder', 'width', ((1 - s.burntFraction) * strip.base).toFixed(3))
}

/** Seconds after muzzle exit until the bullet base is past the right edge of the animation stage. */
function flightOut(svg: Element | undefined, points: PlaybackResult['points'], strip: StripModel | undefined) {
  const box = svg?.closest('.rail-strip')?.getBoundingClientRect()
  const a = svg?.getBoundingClientRect()
  const muzzle = points[points.length - 1]
  if (!strip || !box || !a || !muzzle || a.width <= 0) return 0
  // 1 px past the edge: the outline's stroke reaches behind the base
  return flightTime(strip, muzzle, strip.view[0] + ((box.right + 1 - a.left) * strip.view[2]) / a.width)
}

/** The workbench's interior chart as drawn there; its first y axis is the pressure axis. */
type PlaybackChart = Omit<ComponentProps<typeof EChart>, 'onRender' | 'height'> & {
  option: { yAxis: readonly { max: number }[] }
}

/** Modal barrel animation over the workbench's own pressure chart, telemetry readouts, speed control and event jumps. */
export function ChartPlayback({
  opened,
  onClose,
  r,
  strip,
  system,
  byTravel,
  x,
  y,
  chart,
}: {
  opened: boolean
  onClose: () => void
  r: PlaybackResult
  strip?: StripModel | undefined
  system: UnitSystem
  byTravel: boolean
  x: (s: PlaybackSample) => number
  y: (s: PlaybackSample) => number
  /** The interior chart's props, so the modal draws the same chart. */
  chart: PlaybackChart
}) {
  const { t } = useTranslation()
  return (
    <AppModal
      opened={opened}
      onClose={onClose}
      title={t('Animate shot')}
      size="72rem"
      className="animate-modal"
      centered
    >
      {opened && <PlaybackBody r={r} strip={strip} system={system} byTravel={byTravel} x={x} y={y} chart={chart} />}
    </AppModal>
  )
}

/** Portal-free playback stage mounted while the Animate shot modal is open. */
function PlaybackBody({
  r,
  strip,
  system,
  byTravel,
  x,
  y,
  chart,
}: {
  r: PlaybackResult
  strip?: StripModel | undefined
  system: UnitSystem
  byTravel: boolean
  x: (s: PlaybackSample) => number
  y: (s: PlaybackSample) => number
  chart: PlaybackChart
}) {
  const { t } = useTranslation()
  const id = useId().replace(/:/g, '')
  const end = r.muzzleTime
  const [playing, setPlaying] = useState(false)
  const reduce = useReducedMotion(false, { getInitialValueInEffect: false })
  const nodes = useRef(new Map<string, Element>())
  const put = (key: string) => (e: Element | null) => {
    if (e) nodes.current.set(key, e)
    else nodes.current.delete(key)
  }
  const scrub = useRef<HTMLInputElement>(null)
  const pointer = useRef(false)
  const at = useMemo(() => sampler(r.points), [r])
  const segment = useMemo(() => segmentAt(r.points), [r])
  const scale = useMemo(() => (byTravel ? travelScrub(r.points) : timeScrub(end)), [r, byTravel, end])
  const events = useMemo(() => playbackEvents(r, t), [r, t])
  const maxMean = useMemo(() => Math.max(...r.points.map((p) => p.meanPressure)), [r])
  const drawn = useRef<ECharts | null>(null)

  const text = (s: PlaybackSample): Texts => ({
    time: msText(s.time),
    travel: shownLength('travel', system, s.travel),
    velocity: withUnit('velocity', system, s.velocity),
    pressure: withUnit('pressure', system, s.breechPressure),
    burnt: percentText(s.burntFraction),
  })

  /** Writes the state at time t into the modal refs with no React re-render. */
  const draw = (time: number) => {
    const s = at(time)
    drawStrip(nodes.current, strip, s, time, end, maxMean)
    const shown = text(s)
    for (const [key] of readouts) {
      const node = nodes.current.get(key)
      if (node) node.textContent = shown[key]
    }
    if (scrub.current) {
      const played = scale.pos(Math.min(time, end))
      scrub.current.value = String(Math.round(played * scrubSteps))
      scrub.current.parentElement?.style.setProperty('--played', String(played))
      scrub.current.setAttribute('aria-valuetext', sentence(shown, t))
    }
    for (const e of events) nodes.current.get(`event-${e.key}`)?.toggleAttribute('data-passed', e.time <= time)
    const ec = drawn.current
    if (!ec) return
    const [cx, cy] = curvePoint(segment, Math.min(time, end), x, y)
    const on = { xAxisIndex: 0, yAxisIndex: 0 }
    const [sx = 0, sy = 0] = ec.convertToPixel(on, [cx, cy])
    const [, top = 0] = ec.convertToPixel(on, [cx, chart.option.yAxis[0]?.max ?? 0])
    const [, bottom = 0] = ec.convertToPixel(on, [cx, 0])
    const set = (key: string, name: string, value: number) =>
      nodes.current.get(key)?.setAttribute(name, value.toFixed(1))
    set('curve-line', 'x1', sx)
    set('curve-line', 'x2', sx)
    set('curve-line', 'y1', top)
    set('curve-line', 'y2', bottom)
    set('curve-dot', 'cx', sx)
    set('curve-dot', 'cy', sy)
    nodes.current.get('cursor')?.removeAttribute('visibility')
  }

  const flight = () => flightOut(nodes.current.get('strip'), r.points, strip)
  const drawRef = useRef(draw)
  const flightRef = useRef(flight)
  const control = useRef<ReturnType<typeof controller>>(null)
  control.current ??= controller(
    end,
    events.map((e) => e.time),
    reduce,
    (t) => drawRef.current(t),
    setPlaying,
    () => flightRef.current(),
  )

  const said = (e: PlaybackEvent) => t('{event} at {values}', { event: e.label, values: sentence(text(at(e.time)), t) })
  const announced = useRef<{ key: PlaybackEvent['key']; said: string }>(undefined)
  const announce = (e: PlaybackEvent) => {
    announced.current = { key: e.key, said: said(e) }
    const status = nodes.current.get('status')
    if (status) status.textContent = announced.current.said
  }

  useLayoutEffect(() => {
    drawRef.current = draw
    flightRef.current = flight
    if (control.current) draw(control.current.t)
    const shown = announced.current
    const e = shown && events.find((ev) => ev.key === shown.key)
    if (e && said(e) !== shown.said) announce(e)
  })

  useEffect(() => {
    const c = control.current
    return () => c?.pause()
  }, [])

  const c = control.current
  const goTo = (e: PlaybackEvent) => {
    c?.seek(e.time)
    announce(e)
  }
  const [factor, setFactor] = useState(() => defaultFactor(end))

  return (
    <fieldset
      className="playback playback-modal screen-only"
      aria-label={t('Playback')}
      data-playing={playing || undefined}
    >
      <Group justify="space-between" align="center" wrap="wrap" gap="xs" className="playback-toolbar">
        <Group gap="xs" wrap="wrap">
          <ActionIcon
            variant="filled"
            size={controlSize.row.icon}
            className="play-button"
            aria-label={playing ? t('Pause') : t('Play')}
            title={playing ? t('Pause') : t('Play the shot')}
            onClick={() => {
              if (!c) return
              if (c.playing) c.pause()
              else c.play()
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d={playing ? 'M3 2h4v12H3zM9 2h4v12H9z' : 'M4 2l10 6-10 6z'} />
            </svg>
          </ActionIcon>
          <Menu position="bottom-start" withinPortal shadow="sm">
            <Menu.Target>
              <Button
                variant="default"
                size={controlSize.row.button}
                aria-label={t('Playback speed: {factor}× slower', { factor })}
              >
                {t('{factor}× slower', { factor })}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {slowFactors.map((f) => (
                <Menu.Item
                  key={f}
                  aria-current={f === factor || undefined}
                  onClick={() => {
                    setFactor(f)
                    if (c) c.factor = f
                  }}
                >
                  {t('{factor}× slower', { factor: f })}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
          <Group gap="xs" wrap="wrap" className="playback-events">
            {events.map((e) => (
              <Button key={e.key} variant="subtle" size={controlSize.row.button} onClick={() => goTo(e)}>
                {e.label}
              </Button>
            ))}
          </Group>
        </Group>
        <SimulationNotice screenOnly />
      </Group>

      <div className="rail-strip">
        <div className="strip-room">
          {strip && (
            <svg
              ref={put('strip')}
              className="barrel-strip"
              viewBox={strip.view.join(' ')}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <clipPath id={`${id}-bore`}>
                  <path d={strip.cavity} />
                </clipPath>
              </defs>
              <path className="strip-steel" d={strip.steel} />
              <path className="strip-line" d={strip.outline} />
              <g clipPath={`url(#${id}-bore)`}>
                <rect ref={put('gas')} className="strip-gas" x={0} y={-50} height={100} width={0} />
                <rect ref={put('powder')} className="strip-powder" x={0} y={-50} height={100} width={strip.base} />
              </g>
              <path className="strip-case" d={strip.cartridge} />
              <g ref={put('bullet')} transform={`translate(${strip.base} 0)`}>
                <path className="strip-bullet" d={strip.bullet} />
              </g>
            </svg>
          )}
        </div>
        <div className="play-time">
          <input
            ref={scrub}
            type="range"
            aria-label={byTravel ? t('Bullet position') : t('Time from ignition')}
            aria-keyshortcuts="PageUp PageDown"
            title={t('Page Up and Page Down go to the events')}
            min={0}
            max={scrubSteps}
            step={1}
            defaultValue={0}
            // a focused slider whose value changes every frame would be announced every frame
            onFocus={() => c?.pause()}
            onPointerDown={() => {
              pointer.current = true
            }}
            onPointerUp={() => {
              pointer.current = false
            }}
            onPointerCancel={() => {
              pointer.current = false
            }}
            onLostPointerCapture={() => {
              pointer.current = false
            }}
            onKeyDown={(e) => {
              pointer.current = false
              if (!c || (e.key !== 'PageUp' && e.key !== 'PageDown')) return
              e.preventDefault()
              const next = eventStep(events, c.t, e.key === 'PageDown' ? 1 : -1)
              if (next) goTo(next)
            }}
            onChange={(e) => {
              const v = Number(e.target.value) / scrubSteps
              const tVal = scale.time(v)
              // within 1 % of the track of an event mark takes the event's time; position 0 is ignition
              const near = pointer.current && v > 0 && events.find((ev) => Math.abs(scale.pos(ev.time) - v) < 0.01)
              if (near) goTo(near)
              else c?.seek(tVal)
            }}
          />
          <ul className="play-marks" aria-hidden="true">
            {events.map((e) => (
              <li key={e.key} ref={put(`event-${e.key}`)} style={{ '--at': scale.pos(e.time) } as CSSProperties} />
            ))}
          </ul>
        </div>
      </div>

      <div className="chart-stage playback-chart">
        <EChart
          {...chart}
          onRender={(ec) => {
            drawn.current = ec
            if (control.current) drawRef.current(control.current.t)
          }}
        />
        <svg className="playback-cursor" aria-hidden="true">
          <g ref={put('cursor')} visibility="hidden">
            <line ref={put('curve-line')} className="playback-curve-line" />
            <circle ref={put('curve-dot')} className="playback-curve-dot" r={5} />
          </g>
        </svg>
      </div>

      <dl className="playback-metrics">
        {readouts.map(([key, label]) => (
          <div key={key}>
            <dt>{t(label)}</dt>
            <dd ref={put(key)} />
          </div>
        ))}
      </dl>
      <p role="status" className="visually-hidden" ref={put('status')} />
    </fieldset>
  )
}
