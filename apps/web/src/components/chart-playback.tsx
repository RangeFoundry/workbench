import { ActionIcon, Button, Menu } from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import { toSi } from '@rangefoundry/schema'
import type { ECharts } from 'echarts/core'
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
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
  t(
    '{time}: travel {travel}, velocity {velocity}, breech pressure {pressure}, powder burnt {burnt}',
    x,
  )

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
  const set = (key: string, name: string, value: string) =>
    nodes.get(key)?.setAttribute(name, value)
  const z = baseAt(strip, s.travel)
  // past the muzzle time only the bullet moves on; the values stay at the muzzle
  const flown = t > end ? flightAt(strip, s, t - end) : z
  set('bullet', 'transform', `translate(${flown.toFixed(3)} 0)`)
  set('gas', 'width', Math.max(z, 0).toFixed(3))
  set('gas', 'fill-opacity', (0.15 + (0.75 * s.meanPressure) / maxMean).toFixed(3))
  set('powder', 'width', ((1 - s.burntFraction) * strip.base).toFixed(3))
}

/** Puts the marker on the curve at time `t`; nothing while the chart is gone. */
function placeMarker(
  chart: ECharts | null,
  m: HTMLElement | null,
  segment: ReturnType<typeof segmentAt>,
  t: number,
  x: (s: PlaybackSample) => number,
  y: (s: PlaybackSample) => number,
) {
  // the chart is disposed when its page is hidden, before the new one draws
  const c = chart?.isDisposed() ? null : chart
  if (!c || !m) return
  const [cx, cy] = curvePoint(segment, t, x, y)
  const px = c.convertToPixel({ xAxisIndex: 0 }, cx)
  const py = c.convertToPixel({ yAxisIndex: 0 }, cy)
  m.style.transform = `translateX(${Number.isFinite(px) ? px.toFixed(2) : -10}px)`
  // the values beside the line, on its left past the middle of the chart
  m.toggleAttribute('data-flip', px > c.getWidth() / 2)
  m.style.setProperty('--dot', `${Number.isFinite(py) ? py.toFixed(2) : -10}px`)
}

/** Sets the track's and the strip's place in the row from the chart's x scale. */
function placeTrack(
  chart: ECharts | null,
  el: HTMLElement | null,
  points: PlaybackResult['points'],
  x: (s: PlaybackSample) => number,
  strip: StripModel | undefined,
  travelX: ((travel: number) => number) | undefined,
) {
  const c = chart?.isDisposed() ? null : chart
  const first = points[0]
  const last = points[points.length - 1]
  if (!c || !el || !first || !last) return
  const px = (v: number) => c.convertToPixel({ xAxisIndex: 0 }, v)
  const [t0, t1] = [px(x(first)), px(x(last))]
  const set = (name: string, v: number) =>
    Number.isFinite(v) && el.style.setProperty(name, `${v.toFixed(2)}px`)
  set('--track-x', t0)
  set('--track-w', t1 - t0)
  if (strip && travelX) {
    // the strip's drawing runs from 1 mm behind the head to 1 mm past the muzzle
    const at = (z: number) => px(travelX(toSi('length', z - strip.base)))
    const [a, b] = [at(-1), at(strip.muzzle + 1)]
    set('--strip-x', a)
    set('--strip-w', b - a)
  } else {
    el.style.removeProperty('--strip-x')
    el.style.removeProperty('--strip-w')
  }
}

/** Seconds after muzzle exit until the bullet base is past the right edge of the chart box. */
function flightOut(
  svg: Element | undefined,
  points: PlaybackResult['points'],
  strip: StripModel | undefined,
) {
  const box = svg?.closest('.rail-strip')?.getBoundingClientRect()
  const a = svg?.getBoundingClientRect()
  const muzzle = points[points.length - 1]
  if (!strip || !box || !a || !muzzle || a.width <= 0) return 0
  // 1 px past the edge: the outline's stroke reaches behind the base
  return flightTime(
    strip,
    muzzle,
    strip.view[0] + ((box.right + 1 - a.left) * strip.view[2]) / a.width,
  )
}

/** Playback writes the page through refs, not React state; the strip is to scale along the axis and stretched across to the row, the marker shown once played or scrubbed. */
export function ChartPlayback({
  r,
  strip,
  system,
  x,
  y,
  chart,
  stage,
  rail,
  plot,
  travelX,
  redraw,
}: {
  r: PlaybackResult
  strip?: StripModel | undefined
  system: UnitSystem
  /** The chart's x and first y value of a point: the dot is mixed from them, on the drawn curve. */
  x: (s: PlaybackSample) => number
  y: (s: PlaybackSample) => number
  chart: RefObject<ECharts | null>
  /** The box over the chart that holds the marker with the live values. */
  stage: HTMLElement | null
  /** The slot of the strip and the time slider: before the chart in the box, so its place never depends on mount order. */
  rail: HTMLElement | null
  /** The plot's left and right edges in the chart box, px: the strip spans the plot. */
  plot: readonly [number, number]
  /** Display x of a bullet travel (m), on the travel axis only, where the strip lies on the chart's x scale; on the time axis it spans the plot. */
  travelX?: ((travel: number) => number) | undefined
  /** Set here: draws the current time again, after the chart drew. */
  redraw: { current?: (() => void) | undefined }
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
  const marker = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLFieldSetElement>(null)
  const scrub = useRef<HTMLInputElement>(null)
  const pointer = useRef(false)
  const at = useMemo(() => sampler(r.points), [r])
  const segment = useMemo(() => segmentAt(r.points), [r])
  // the slider follows the chart's x axis (travel or time), so its thumb stays under the marker
  const byTravel = travelX !== undefined
  const scale = useMemo(
    () => (byTravel ? travelScrub(r.points) : timeScrub(end)),
    [r, byTravel, end],
  )
  const events = useMemo(() => playbackEvents(r, t), [r, t])
  const maxMean = useMemo(() => Math.max(...r.points.map((p) => p.meanPressure)), [r])
  const text = (s: PlaybackSample): Texts => ({
    time: msText(s.time),
    travel: shownLength('travel', system, s.travel),
    velocity: withUnit('velocity', system, s.velocity),
    pressure: withUnit('pressure', system, s.breechPressure),
    burnt: percentText(s.burntFraction),
  })

  /** Writes the state at time t into the page; no React update. */
  const draw = (time: number, active = true) => {
    const s = at(time)
    marker.current?.toggleAttribute('data-active', active)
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
    for (const e of events)
      nodes.current.get(`event-${e.key}`)?.toggleAttribute('data-passed', e.time <= time)
    placeMarker(chart.current, marker.current, segment, time, x, y)
  }
  /** After each chart draw, from its own scales: on the travel axis the chamber lies behind travel 0, left of the plot, and the bullet under the marker. */
  const layout = () => placeTrack(chart.current, room.current, r.points, x, strip, travelX)
  /** Seconds after muzzle exit until the bullet base is past the right edge of the chart box. */
  const flight = () => flightOut(nodes.current.get('strip'), r.points, strip)
  const drawRef = useRef(draw)
  const flightRef = useRef(flight)
  const control = useRef<ReturnType<typeof controller>>(null)
  const started = useRef(false)
  control.current ??= controller(
    end,
    events.map((e) => e.time),
    reduce,
    (t) => {
      started.current = true
      drawRef.current(t)
    },
    setPlaying,
    () => flightRef.current(),
  )

  /** The status of event `e` in the language and units shown. */
  const said = (e: PlaybackEvent) =>
    t('{event} at {values}', { event: e.label, values: sentence(text(at(e.time)), t) })
  /** The event the status announces and its text as written. */
  const announced = useRef<{ key: PlaybackEvent['key']; said: string }>(undefined)
  /** Writes the status of event `e`; aria-live reads it once. */
  const announce = (e: PlaybackEvent) => {
    announced.current = { key: e.key, said: said(e) }
    const status = nodes.current.get('status')
    if (status) status.textContent = announced.current.said
  }

  // after every commit (mount, play, pause, unit switch, axis switch): the latest draw, at the current time
  useLayoutEffect(() => {
    drawRef.current = draw
    flightRef.current = flight
    redraw.current = () => {
      layout()
      if (control.current) draw(control.current.t, started.current)
    }
    redraw.current()
    const shown = announced.current
    const e = shown && events.find((x) => x.key === shown.key)
    // a language or unit switch words the same event again
    if (e && said(e) !== shown.said) announce(e)
  })

  // no autoplay: paused at ignition; unmounting stops a playback
  useEffect(() => {
    const c = control.current
    return () => c?.pause()
  }, [])

  const c = control.current
  /** Shows an event's time and announces it with the values once. */
  const goTo = (e: PlaybackEvent) => {
    c?.seek(e.time)
    announce(e)
  }
  const [factor, setFactor] = useState(() => defaultFactor(end))
  const playButton = (
    <ActionIcon
      variant="default"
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
  )
  return (
    <>
      {rail &&
        createPortal(
          <fieldset
            ref={room}
            className="playback screen-only"
            aria-label={t('Playback')}
            data-playing={playing || undefined}
            style={
              { '--plot-left': `${plot[0]}px`, '--plot-right': `${plot[1]}px` } as CSSProperties
            }
          >
            {/* the strip and the slider on the chart's x scale: the thumb is under the marker */}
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
                      <rect
                        ref={put('gas')}
                        className="strip-gas"
                        x={0}
                        y={-50}
                        height={100}
                        width={0}
                      />
                      <rect
                        ref={put('powder')}
                        className="strip-powder"
                        x={0}
                        y={-50}
                        height={100}
                        width={strip.base}
                      />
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
                    const t = scale.time(v)
                    // within 1 % of the track of an event mark takes the event's time; position 0 is ignition, not the shot start at the same position
                    const near =
                      pointer.current &&
                      v > 0 &&
                      events.find((ev) => Math.abs(scale.pos(ev.time) - v) < 0.01)
                    if (near) goTo(near)
                    else c?.seek(t)
                  }}
                />
                {/* the events as marks on the track; Page Up and Page Down or a pointer near one go there */}
                <ul className="play-marks" aria-hidden="true">
                  {events.map((e) => (
                    <li
                      key={e.key}
                      ref={put(`event-${e.key}`)}
                      style={{ '--at': scale.pos(e.time) } as CSSProperties}
                    />
                  ))}
                </ul>
              </div>
            </div>
            {/* right of the strip, in the gutter the plot's right edge leaves (plotEdges) */}
            <div className="play-controls">
              {playButton}
              <Menu position="top-start" withinPortal shadow="sm">
                <Menu.Target>
                  {/* thousands as k, so the widest factor fits the gutter */}
                  <Button
                    variant="default"
                    size={controlSize.row.button}
                    px={0}
                    className="play-speed"
                    aria-label={t('Slow-down factor: {factor}k×', { factor: factor / 1000 })}
                    title={t('Slowed down {factor} times', { factor })}
                  >
                    {factor / 1000}k×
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
            </div>
            <p role="status" className="visually-hidden" ref={put('status')} />
          </fieldset>,
          rail,
        )}
      {stage &&
        createPortal(
          <div ref={marker} className="chart-marker screen-only">
            <dl className="play-readouts">
              {readouts.map(([key, label]) => (
                <div key={key}>
                  <dt>{t(label)}</dt>
                  <dd ref={put(key)} />
                </div>
              ))}
            </dl>
          </div>,
          stage,
        )}
    </>
  )
}
