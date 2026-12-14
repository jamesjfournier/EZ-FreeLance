import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { roundDisplayed } from '../calc'
import { priceSnapshot } from '../estimate'
import { formatHours, formatMoney, formatPlainNumber } from '../format'
import {
  assignTimeblocks,
  fitSlot,
  formatScheduleDate,
  parseIsoDate,
  placeBlock,
  resolveWorkSchedule,
  sliceOnDate,
  splitQuarterHours,
  toIsoDate,
  workdayEndMinutes,
  type ScheduledBlock,
  type WorkSchedule,
} from '../schedule'
import { useStore } from '../store'
import type { LineItem, Project, WorkStatus } from '../types'

const STATUSES: { id: WorkStatus; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'Doing' },
  { id: 'done', label: 'Done' },
]

const PHASE_COLORS = ['#2f6fed', '#7c5cdb', '#2f9e6b', '#e09a3e', '#c4786a']
const GRID_START = 7 * 60
const HOUR_PX = 52

export function ProjectBoard({ project }: { project: Project }) {
  const { snap, actions } = useStore()
  const [day, setDay] = useState(() => project.startDate || toIsoDate(new Date()))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; startMinutes: number } | null>(null)
  if (!snap) return null

  const phases = snap.phases
    .filter((phase) => phase.projectId === project.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const priced = priceSnapshot(project, phases, snap.settings)
  const steps = phases.flatMap((phase, index) => {
    const phaseLines = snap.lineItems
      .filter((line) => line.phaseId === phase.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    const phaseHours = priced.ok ? (priced.phases[index]?.hours ?? 0) : phase.estimatedHours
    const color = PHASE_COLORS[index % PHASE_COLORS.length]
    if (phaseLines.length === 0) {
      return [
        {
          id: `phase-${phase.id}`,
          title: phase.name,
          phaseName: phase.name,
          hours: phaseHours,
          color,
          line: null as LineItem | null,
        },
      ]
    }
    const shares = splitQuarterHours(phaseHours, phaseLines.length)
    return phaseLines.map((line, lineIndex) => ({
      id: line.id,
      title: line.description.trim() || 'Untitled task',
      phaseName: phase.name,
      hours: shares[lineIndex] ?? 0,
      color,
      line,
    }))
  })
  const contingencyHours = priced.ok ? priced.contingencyHours : 0
  const schedule = resolveWorkSchedule({
    hoursPerDay: snap.settings.workdayHours,
    workdays: snap.settings.workdays,
  })
  const gridEnd = Math.max(18 * 60, workdayEndMinutes(schedule.hoursPerDay) + 60)
  const stepById = new Map(steps.map((step) => [step.id, step]))
  const blocks = (
    assignTimeblocks(
      project.startDate,
      [
        ...steps.map((step) => ({ id: step.id, hours: step.hours })),
        ...(contingencyHours > 0 ? [{ id: 'contingency', hours: contingencyHours }] : []),
      ],
      schedule,
    ) ?? []
  ).map((block) => {
    const step = stepById.get(block.id)
    if (!step?.line?.slotDate || step.line.slotMinutes == null) return block
    return placeBlock(block.id, block.hours, step.line.slotDate, step.line.slotMinutes, schedule) ?? block
  })
  const events = blocks.flatMap((block) => {
    const slice = sliceOnDate(block, day, schedule)
    if (!slice) return []
    if (block.id === 'contingency') {
      return [
        {
          id: block.id,
          title: 'Contingency buffer',
          phaseName: 'Held time',
          color: '#8a847c',
          hours: block.hours,
          line: null as LineItem | null,
          block,
          slice,
        },
      ]
    }
    const step = stepById.get(block.id)
    if (!step) return []
    return [{ ...step, block, slice }]
  })
  const selected = selectedId ? (events.find((event) => event.id === selectedId) ?? null) : (events[0] ?? null)
  const quotedHours = priced.ok ? priced.billedHours : 0
  const quote = priced.ok ? priced.quote : 0
  const projectLines = snap.lineItems.filter((line) => phases.some((phase) => phase.id === line.phaseId))
  const loggedHours = projectLines.reduce((sum, line) => sum + (line.loggedHours ?? 0), 0)
  const anyLogged = projectLines.some((line) => line.loggedHours != null)
  const loggedValue = loggedHours * snap.settings.hourlyRate
  const money = (amount: number) => formatMoney(roundDisplayed(amount), snap.settings.currency)
  const viewed = parseIsoDate(day)
  const dayOff = viewed ? !schedule.workdays.includes(viewed.getDay()) : false
  const phaseKey = phases.map((phase, index) => ({
    name: phase.name,
    color: PHASE_COLORS[index % PHASE_COLORS.length],
  }))

  return (
    <section className="cal">
      {!project.startDate && <p className="hint">Set a start date in Quote view to place the tasks on the calendar.</p>}
      <div className="cal-layout">
        <div className="cal-day">
          <header className="cal-day-head">
            <h2>{dayHeading(day)}</h2>
            <p>{weekdayName(day)}</p>
          </header>
          <div className="cal-scroll">
            <div className="cal-grid" style={{ height: ((gridEnd - GRID_START) / 60) * HOUR_PX }}>
              {hourMarks(gridEnd).map((minutes) => (
                <div key={minutes} className="cal-hour" style={{ top: ((minutes - GRID_START) / 60) * HOUR_PX }}>
                  <span>{clockLabel(minutes, false)}</span>
                </div>
              ))}
              <NowLine day={day} gridEnd={gridEnd} />
              <div className="cal-events">
                {events.map((event) => {
                  const slice =
                    drag?.id === event.id ? previewSlice(event.hours, drag.startMinutes, schedule) : event.slice
                  const top = ((slice.startMinutes - GRID_START) / 60) * HOUR_PX
                  const height = Math.max(28, ((slice.endMinutes - slice.startMinutes) / 60) * HOUR_PX - 2)
                  const active = selected?.id === event.id
                  const dragging = drag?.id === event.id
                  return (
                    <button
                      key={event.id}
                      type="button"
                      className={`cal-event${event.line ? '' : ' fixed'}${active || dragging ? ' selected' : ''}${dragging ? ' dragging' : ''}`}
                      style={{ top, height, background: event.color }}
                      onClick={() => setSelectedId(event.id)}
                      onPointerDown={(pointer) => {
                        if (!event.line || pointer.button !== 0 || !(event.hours > 0)) return
                        beginSlotDrag(pointer, {
                          id: event.id,
                          hours: event.hours,
                          startMinutes: slice.startMinutes,
                          day,
                          schedule,
                          onPreview: setDrag,
                          onCommit: (slotDate, slotMinutes) => {
                            actions.updateLineItem(event.line!.id, { slotDate, slotMinutes })
                            setSelectedId(event.id)
                            setDay(slotDate)
                          },
                        })
                      }}
                    >
                      <strong>{event.title}</strong>
                      <em>{event.phaseName}</em>
                      <span>
                        {clockLabel(slice.startMinutes, true)} – {clockLabel(slice.endMinutes, true)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
            {events.length === 0 && (
              <p className="cal-empty">{dayOff ? 'Day off.' : 'Nothing scheduled this day.'}</p>
            )}
          </div>
        </div>
        <aside className="cal-side">
          <div className="cal-nav">
            <button type="button" aria-label="Previous day" onClick={() => setDay(shiftDay(day, -1))}>
              ‹
            </button>
            <button type="button" onClick={() => setDay(toIsoDate(new Date()))}>
              Today
            </button>
            <button type="button" aria-label="Next day" onClick={() => setDay(shiftDay(day, 1))}>
              ›
            </button>
          </div>
          <PhaseKey phases={phaseKey} contingency={contingencyHours > 0} />
          <EventInspector
            event={selected}
            onStatus={(workStatus) => selected?.line && actions.updateLineItem(selected.line.id, { workStatus })}
            onNote={(workNote) => selected?.line && actions.updateLineItem(selected.line.id, { workNote })}
            onLogged={(loggedHours) => selected?.line && actions.updateLineItem(selected.line.id, { loggedHours })}
          />
        </aside>
      </div>
      <BillingCheck
        quotedHours={quotedHours}
        quote={money(quote)}
        loggedHours={loggedHours}
        loggedValue={money(loggedValue)}
        anyLogged={anyLogged}
        gap={loggedValue - quote}
        gapHours={loggedHours - quotedHours}
        money={money}
      />
    </section>
  )
}

function previewSlice(hours: number, startMinutes: number, schedule: WorkSchedule) {
  const start = fitSlot(hours, startMinutes, schedule)
  const end = Math.min(workdayEndMinutes(schedule.hoursPerDay), start + hours * 60)
  return { startMinutes: start, endMinutes: end }
}

function beginSlotDrag(
  pointer: ReactPointerEvent<HTMLButtonElement>,
  drag: {
    id: string
    hours: number
    startMinutes: number
    day: string
    schedule: WorkSchedule
    onPreview: (next: { id: string; startMinutes: number } | null) => void
    onCommit: (date: string, minutes: number) => void
  },
) {
  const target = pointer.currentTarget
  const grid = target.closest('.cal-grid')
  if (!(grid instanceof HTMLElement)) return
  const originY = pointer.clientY
  const grab = pointer.clientY - target.getBoundingClientRect().top
  let moved = false
  try {
    target.setPointerCapture(pointer.pointerId)
  } catch {
    // A synthetic pointer can still drag through the window listeners.
  }

  function minutesAt(clientY: number) {
    const rect = grid instanceof HTMLElement ? grid.getBoundingClientRect() : null
    if (!rect) return drag.startMinutes
    const y = clientY - grab - rect.top
    return GRID_START + (y / HOUR_PX) * 60
  }

  function move(event: PointerEvent) {
    if (!moved && Math.abs(event.clientY - originY) < 4) return
    moved = true
    drag.onPreview({ id: drag.id, startMinutes: minutesAt(event.clientY) })
  }

  function finish(event: PointerEvent) {
    try {
      target.releasePointerCapture(pointer.pointerId)
    } catch {
      // The pointer may already be released.
    }
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', finish)
    if (!moved) {
      drag.onPreview(null)
      return
    }
    const hit = document.elementFromPoint(event.clientX, event.clientY)
    let date = drag.day
    if (hit?.closest('[aria-label="Next day"]')) date = shiftDay(drag.day, 1)
    else if (hit?.closest('[aria-label="Previous day"]')) date = shiftDay(drag.day, -1)
    const placed = placeBlock(drag.id, drag.hours, date, minutesAt(event.clientY), drag.schedule)
    drag.onPreview(null)
    if (placed) drag.onCommit(placed.start, placed.startMinutes)
  }

  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', finish)
}

function EventInspector({
  event,
  onStatus,
  onNote,
  onLogged,
}: {
  event: {
    id: string
    title: string
    phaseName: string
    color: string
    hours: number
    line: LineItem | null
    block: ScheduledBlock
  } | null
  onStatus: (status: WorkStatus) => void
  onNote: (note: string) => void
  onLogged: (hours: number | null) => void
}) {
  if (!event) {
    return (
      <div className="cal-inspector empty">
        <p>Select a block to log time, status, and notes.</p>
      </div>
    )
  }
  const sameDay = event.block.start === event.block.end
  return (
    <div className="cal-inspector">
      <h3>{event.title}</h3>
      <p className="cal-calname">
        <i style={{ background: event.color }} />
        {event.phaseName}
      </p>
      <p className="cal-when">
        {sameDay ? formatScheduleDate(parseIsoDate(event.block.start)!) : `${formatScheduleDate(parseIsoDate(event.block.start)!)} – ${formatScheduleDate(parseIsoDate(event.block.end)!)}`}
        <span>
          {clockLabel(event.block.startMinutes, true)} to {clockLabel(event.block.endMinutes, true)}
        </span>
      </p>
      <p className="hint">{formatHours(event.hours)} scheduled</p>
      {event.line ? (
        <>
          <div className="step-status" role="group" aria-label={`${event.title} status`}>
            {STATUSES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={event.line?.workStatus === item.id}
                onClick={() => onStatus(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <label className="field">
            <span>Notes</span>
            <textarea
              aria-label={`${event.title} work note`}
              value={event.line.workNote}
              placeholder="Note the work as it happens."
              onChange={(input) => onNote(input.target.value)}
            />
          </label>
          <label className="field">
            <span>Actual time</span>
            <ActualTime value={event.line.loggedHours} onCommit={onLogged} label={`${event.title} actual time`} />
          </label>
        </>
      ) : (
        <p className="hint">This buffer is held after the tasks. It is not a task to log.</p>
      )}
    </div>
  )
}

function ActualTime({
  value,
  onCommit,
  label,
}: {
  value: number | null
  onCommit: (hours: number | null) => void
  label: string
}) {
  const [text, setText] = useState(value == null ? '' : formatPlainNumber(value))
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused) setText(value == null ? '' : formatPlainNumber(value))
  }, [value, focused])

  function commit(raw: string) {
    const trimmed = raw.trim()
    if (!trimmed || trimmed === '.') {
      onCommit(null)
      return
    }
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed) || parsed < 0) return
    onCommit(parsed)
  }

  return (
    <input
      aria-label={label}
      inputMode="decimal"
      placeholder="Hours"
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(input) => {
        const next = input.target.value
        if (next && !/^\d*\.?\d*$/.test(next)) return
        setText(next)
        if (next && !next.endsWith('.')) commit(next)
      }}
      onBlur={() => {
        setFocused(false)
        commit(text)
      }}
    />
  )
}

function BillingCheck({
  quotedHours,
  quote,
  loggedHours,
  loggedValue,
  anyLogged,
  gap,
  gapHours,
  money,
}: {
  quotedHours: number
  quote: string
  loggedHours: number
  loggedValue: string
  anyLogged: boolean
  gap: number
  gapHours: number
  money: (amount: number) => string
}) {
  let verdict = 'No actual time logged yet.'
  if (anyLogged) {
    if (Math.abs(gap) < 0.5) verdict = 'Logged time matches the quote.'
    else if (gap > 0) verdict = `Underbilled by ${money(gap)} — logged time is over the quote.`
    else verdict = `Overbilled by ${money(-gap)} so far · ${formatHours(-gapHours)} hrs not logged yet.`
  }
  return (
    <footer className="cal-check">
      <div>
        <p className="kicker">Quote</p>
        <p>
          {quote}
          <span>{formatHours(quotedHours)} hrs</span>
        </p>
      </div>
      <div>
        <p className="kicker">Logged</p>
        <p>
          {anyLogged ? loggedValue : '—'}
          <span>{anyLogged ? `${formatHours(loggedHours)} hrs` : 'Nothing entered'}</span>
        </p>
      </div>
      <div>
        <p className="kicker">Billing check</p>
        <p>{verdict}</p>
      </div>
    </footer>
  )
}

function PhaseKey({ phases, contingency }: { phases: { name: string; color: string }[]; contingency: boolean }) {
  return (
    <ul className="phase-key">
      {phases.map((phase) => (
        <li key={phase.name}>
          <i style={{ background: phase.color }} />
          {phase.name}
        </li>
      ))}
      {contingency && (
        <li>
          <i style={{ background: '#8a847c' }} />
          Contingency buffer
        </li>
      )}
    </ul>
  )
}

function NowLine({ day, gridEnd }: { day: string; gridEnd: number }) {
  if (day !== toIsoDate(new Date())) return null
  const now = new Date()
  const minutes = now.getHours() * 60 + now.getMinutes()
  if (minutes < GRID_START || minutes > gridEnd) return null
  return <div className="cal-now" style={{ top: ((minutes - GRID_START) / 60) * HOUR_PX }} />
}

function hourMarks(gridEnd: number): number[] {
  const marks: number[] = []
  for (let minutes = GRID_START; minutes <= gridEnd; minutes += 60) marks.push(minutes)
  return marks
}

function shiftDay(iso: string, delta: number): string {
  const date = parseIsoDate(iso) ?? new Date()
  date.setDate(date.getDate() + delta)
  return toIsoDate(date)
}

function dayHeading(iso: string): string {
  const date = parseIsoDate(iso)
  if (!date) return iso
  return date.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
}

function weekdayName(iso: string): string {
  const date = parseIsoDate(iso)
  if (!date) return ''
  return date.toLocaleDateString(undefined, { weekday: 'long' })
}

function clockLabel(minutes: number, withMinutes: boolean): string {
  const rounded = Math.round(minutes)
  const hour24 = Math.floor(rounded / 60)
  const mins = rounded % 60
  const suffix = hour24 >= 12 ? 'PM' : 'AM'
  const hour = hour24 % 12 === 0 ? 12 : hour24 % 12
  if (!withMinutes && mins === 0) return `${hour} ${suffix}`
  return `${hour}:${String(mins).padStart(2, '0')} ${suffix}`
}
