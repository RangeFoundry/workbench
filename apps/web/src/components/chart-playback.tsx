import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { HStack } from '@astryxdesign/core/HStack'
import { useReducedMotion } from '@mantine/hooks'
import { type CSSProperties, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { msText, percentText, shownLength, type UnitSystem, withUnit } from '../lib/units.ts'
import { AppModal } from './app-modal.tsx'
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

/** Outside React, so a frame writes the page without a render. */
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
  return flightTime(strip, muzzle, strip.view[0] + ((box.right + 1 - a.left) * strip.view[2]) / a.width)
}

const curveW = 600
const curveH = 96
const curvePad = 6

/** Modal barrel animation built on Astryx Dialog, Button, DropdownMenu, Card and tokens. */
export function ChartPlayback({
  opened,
  onClose,
  r,
  strip,
  system,
  byTravel,
  x,
  y,
}: {
  opened: boolean
  onClose: () => void
  r: PlaybackResult
  strip?: StripModel | undefined
  system: UnitSystem
  byTravel: boolean
  x: (s: PlaybackSample) => number
  y: (s: PlaybackSample) => number
}) {
  const { t } = useTranslation()
  return (
    <AppModal
      opened={opened}
      onClose={onClose}
      title={t('Animate shot')}
      size="64rem"
      className="animate-modal"
      centered
    >
      {opened && <PlaybackBody r={r} strip={strip} system={system} byTravel={byTravel} x={x} y={y} />}
    </AppModal>
  )
}

/** Portal-free playback stage mounted while the Animate shot dialog is open. */
function PlaybackBody({
  r,
  strip,
  system,
  byTravel,
  x,
  y,
}: {
  r: PlaybackResult
  strip?: StripModel | undefined
  system: UnitSystem
  byTravel: boolean
  x: (s: PlaybackSample) => number
  y: (s: PlaybackSample) => number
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
  const curve = useMemo(() => {
    const xs = r.points.map(x)
    const ys = r.points.map(y)
    const minX = Math.min(...xs)
    const spanX = Math.max(Math.max(...xs) - minX, 1e-9)
    const maxY = Math.max(...ys, 1e-9)
    const toSvgX = (vx: number) => curvePad + ((vx - minX) / spanX) * (curveW - 2 * curvePad)
    const toSvgY = (vy: number) => curveH - curvePad - (vy / maxY) * (curveH - 2 * curvePad)
    const path = r.points
      .map((_pt, i) => `${i === 0 ? 'M' : 'L'}${toSvgX(xs[i] ?? 0).toFixed(1)} ${toSvgY(ys[i] ?? 0).toFixed(1)}`)
      .join(' ')
    return { path, toSvgX, toSvgY }
  }, [r.points, x, y])

  const text = (s: PlaybackSample): Texts => ({
    time: msText(s.time),
    travel: shownLength('travel', system, s.travel),
    velocity: withUnit('velocity', system, s.velocity),
    pressure: withUnit('pressure', system, s.breechPressure),
    burnt: percentText(s.burntFraction),
  })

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
    const [cx, cy] = curvePoint(segment, Math.min(time, end), x, y)
    const sx = curve.toSvgX(cx).toFixed(1)
    const sy = curve.toSvgY(cy).toFixed(1)
    nodes.current.get('curve-line')?.setAttribute('x1', sx)
    nodes.current.get('curve-line')?.setAttribute('x2', sx)
    nodes.current.get('curve-dot')?.setAttribute('cx', sx)
    nodes.current.get('curve-dot')?.setAttribute('cy', sy)
  }

  const flight = () => flightOut(nodes.current.get('strip'), r.points, strip)
  const drawRef = useRef(draw)
  const flightRef = useRef(flight)
  const control = useRef<ReturnType<typeof controller>>(null)
  control.current ??= controller(
    end,
    events.map((e) => e.time),
    reduce,
    (tVal) => drawRef.current(tVal),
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
      <div className="playback-toolbar">
        <HStack gap={2} wrap="wrap" align="center" justify="between">
          <HStack gap={2} wrap="wrap" align="center">
            <span className="play-button">
              <Button
                variant="primary"
                size="sm"
                isIconOnly
                label={playing ? t('Pause') : t('Play')}
                tooltip={playing ? t('Pause') : t('Play the shot')}
                icon={
                  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                    <path d={playing ? 'M3 2h4v12H3zM9 2h4v12H9z' : 'M4 2l10 6-10 6z'} />
                  </svg>
                }
                onClick={() => {
                  if (!c) return
                  if (c.playing) c.pause()
                  else c.play()
                }}
              />
            </span>
            <DropdownMenu
              placement="below"
              alignment="start"
              button={{
                variant: 'secondary',
                size: 'sm',
                label: t('Playback speed: {factor}× slower', { factor }),
                children: t('{factor}× slower', { factor }),
              }}
            >
              {slowFactors.map((f) => (
                <DropdownMenuItem
                  key={f}
                  label={t('{factor}× slower', { factor: f })}
                  onClick={() => {
                    setFactor(f)
                    if (c) c.factor = f
                  }}
                />
              ))}
            </DropdownMenu>
            <div className="playback-events">
              <HStack gap={1} wrap="wrap">
                {events.map((e) => (
                  <Button key={e.key} variant="ghost" size="sm" label={e.label} onClick={() => goTo(e)} />
                ))}
              </HStack>
            </div>
          </HStack>
          <SimulationNotice screenOnly />
        </HStack>
      </div>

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

      <svg className="playback-curve" viewBox={`0 0 ${curveW} ${curveH}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="playback-curve-path" d={curve.path} />
        <line ref={put('curve-line')} className="playback-curve-line" x1={curvePad} y1={0} x2={curvePad} y2={curveH} />
        <circle ref={put('curve-dot')} className="playback-curve-dot" cx={curvePad} cy={curveH - curvePad} r={4} />
      </svg>

      <dl className="playback-metrics playback-metrics-grid">
        {readouts.map(([key, label]) => (
          <Card key={key} padding={2} variant="muted">
            <div className="playback-metric-card">
              <dt className="playback-metric-label">{t(label)}</dt>
              <dd ref={put(key)} className="playback-metric-value" />
            </div>
          </Card>
        ))}
      </dl>
      <p role="status" className="visually-hidden" ref={put('status')} />
    </fieldset>
  )
}
