export const WORKDAY_START_MINUTES = 8 * 60
export const WORKDAY_END_MINUTES = WORKDAY_START_MINUTES + 8 * 60

export type WorkSchedule = {
  hoursPerDay: number
  /** Weekday numbers that are worked. 0 is Sunday, 6 is Saturday. */
  workdays: number[]
}

export const DEFAULT_WORK_SCHEDULE: WorkSchedule = {
  hoursPerDay: 8,
  workdays: [1, 2, 3, 4, 5],
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function normalizeWorkdayHours(hours: number): number {
  if (!Number.isFinite(hours)) return DEFAULT_WORK_SCHEDULE.hoursPerDay
  const bounded = Math.min(12, Math.max(0.25, hours))
  return Math.round(bounded * 4) / 4
}

export function normalizeWorkdays(days: readonly number[]): number[] {
  const unique = [...new Set(days.map((day) => Math.trunc(day)).filter((day) => day >= 0 && day <= 6))].sort(
    (a, b) => a - b,
  )
  return unique.length > 0 ? unique : [...DEFAULT_WORK_SCHEDULE.workdays]
}

export function resolveWorkSchedule(schedule?: Partial<WorkSchedule> | null): WorkSchedule {
  return {
    hoursPerDay: normalizeWorkdayHours(schedule?.hoursPerDay ?? DEFAULT_WORK_SCHEDULE.hoursPerDay),
    workdays: normalizeWorkdays(schedule?.workdays ?? DEFAULT_WORK_SCHEDULE.workdays),
  }
}

export function workdayEndMinutes(hoursPerDay: number): number {
  return WORKDAY_START_MINUTES + normalizeWorkdayHours(hoursPerDay) * 60
}

export function describeWorkSchedule(schedule?: Partial<WorkSchedule> | null): string {
  const resolved = resolveWorkSchedule(schedule)
  const hours = `${trimHours(resolved.hoursPerDay)} hour${resolved.hoursPerDay === 1 ? '' : 's'}`
  const days = resolved.workdays
  if (days.join(',') === '1,2,3,4,5') return `${hours} a day, Monday to Friday`
  if (days.length === 7) return `${hours} a day, every day`
  const names = days.map((day) => DAY_NAMES[day])
  if (names.length === 1) return `${hours} on ${names[0]}`
  const last = names[names.length - 1]
  return `${hours} on ${names.slice(0, -1).join(', ')} and ${last}`
}

function trimHours(hours: number): string {
  return String(Math.round(hours * 100) / 100)
}

function isWorkday(date: Date, workdays: readonly number[]): boolean {
  return workdays.includes(date.getDay())
}

function advanceToWorkday(date: Date, workdays: readonly number[]) {
  let guard = 0
  while (!isWorkday(date, workdays) && guard < 14) {
    date.setDate(date.getDate() + 1)
    guard += 1
  }
}

function nextWorkday(date: Date, workdays: readonly number[]): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  next.setDate(next.getDate() + 1)
  advanceToWorkday(next, workdays)
  return next
}

export function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return date
}

export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** First working day on or after the start, then one working day per hours-per-day. */
export function completionDate(startIso: string, totalHours: number, schedule?: Partial<WorkSchedule> | null): Date | null {
  const start = parseIsoDate(startIso)
  const resolved = resolveWorkSchedule(schedule)
  if (!start || !(totalHours > 0)) return null
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  advanceToWorkday(cursor, resolved.workdays)
  let remaining = totalHours
  while (remaining > resolved.hoursPerDay) {
    remaining -= resolved.hoursPerDay
    const next = nextWorkday(cursor, resolved.workdays)
    cursor.setTime(next.getTime())
  }
  return cursor
}

export function formatScheduleDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

/** Share a phase's quoted hours across its tasks in 15-minute steps. */
export function splitQuarterHours(totalHours: number, count: number): number[] {
  if (count <= 0) return []
  const quarters = Math.max(0, Math.round(totalHours * 4))
  const base = Math.floor(quarters / count)
  let extra = quarters - base * count
  return Array.from({ length: count }, () => {
    const share = base + (extra > 0 ? 1 : 0)
    if (extra > 0) extra -= 1
    return share / 4
  })
}

export type ScheduledBlock = {
  id: string
  hours: number
  start: string
  end: string
  startMinutes: number
  endMinutes: number
}

export type DaySlice = {
  startMinutes: number
  endMinutes: number
}

/** Place tasks one after another from the start date, filling each working day. */
export function assignTimeblocks(
  startIso: string,
  tasks: { id: string; hours: number }[],
  schedule?: Partial<WorkSchedule> | null,
): ScheduledBlock[] | null {
  const start = parseIsoDate(startIso)
  if (!start) return null
  const resolved = resolveWorkSchedule(schedule)
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  advanceToWorkday(cursor, resolved.workdays)
  let hoursLeft = resolved.hoursPerDay
  const blocks: ScheduledBlock[] = []
  for (const task of tasks) {
    const hours = Math.max(0, task.hours)
    if (hours === 0) {
      const day = toIsoDate(cursor)
      const minutes = WORKDAY_START_MINUTES + (resolved.hoursPerDay - hoursLeft) * 60
      blocks.push({ id: task.id, hours: 0, start: day, end: day, startMinutes: minutes, endMinutes: minutes })
      continue
    }
    if (hours > hoursLeft + 1e-9 && hours <= resolved.hoursPerDay + 1e-9) {
      const next = nextWorkday(cursor, resolved.workdays)
      cursor.setTime(next.getTime())
      hoursLeft = resolved.hoursPerDay
    }
    const blockStart = toIsoDate(cursor)
    const startMinutes = WORKDAY_START_MINUTES + (resolved.hoursPerDay - hoursLeft) * 60
    let remaining = hours
    while (remaining > hoursLeft + 1e-9) {
      remaining -= hoursLeft
      const next = nextWorkday(cursor, resolved.workdays)
      cursor.setTime(next.getTime())
      hoursLeft = resolved.hoursPerDay
    }
    const blockEnd = toIsoDate(cursor)
    const endMinutes = WORKDAY_START_MINUTES + (resolved.hoursPerDay - hoursLeft + remaining) * 60
    hoursLeft -= remaining
    if (hoursLeft <= 1e-9) {
      const next = nextWorkday(cursor, resolved.workdays)
      cursor.setTime(next.getTime())
      hoursLeft = resolved.hoursPerDay
    }
    blocks.push({ id: task.id, hours, start: blockStart, end: blockEnd, startMinutes, endMinutes })
  }
  return blocks
}

/** Keep a dropped block inside the working day when the task fits in one day. */
export function fitSlot(hours: number, startMinutes: number, schedule?: Partial<WorkSchedule> | null): number {
  const resolved = resolveWorkSchedule(schedule)
  const dayEnd = workdayEndMinutes(resolved.hoursPerDay)
  const snapped = Math.round(startMinutes / 15) * 15
  if (hours <= resolved.hoursPerDay + 1e-9) {
    return Math.max(WORKDAY_START_MINUTES, Math.min(snapped, dayEnd - hours * 60))
  }
  return Math.max(WORKDAY_START_MINUTES, Math.min(snapped, dayEnd - 15))
}

/** Place one task at a chosen day and time. Longer tasks continue on the next working days. */
export function placeBlock(
  id: string,
  hours: number,
  dateIso: string,
  startMinutes: number,
  schedule?: Partial<WorkSchedule> | null,
): ScheduledBlock | null {
  const origin = parseIsoDate(dateIso)
  const resolved = resolveWorkSchedule(schedule)
  if (!origin || !(hours > 0)) return null
  advanceToWorkday(origin, resolved.workdays)
  const fitted = fitSlot(hours, startMinutes, resolved)
  const dayEnd = workdayEndMinutes(resolved.hoursPerDay)
  const blockStart = toIsoDate(origin)
  const firstHours = (dayEnd - fitted) / 60
  if (hours <= firstHours + 1e-9) {
    return { id, hours, start: blockStart, end: blockStart, startMinutes: fitted, endMinutes: fitted + hours * 60 }
  }
  let remaining = hours - firstHours
  const cursor = new Date(origin)
  while (remaining > resolved.hoursPerDay + 1e-9) {
    const next = nextWorkday(cursor, resolved.workdays)
    cursor.setTime(next.getTime())
    remaining -= resolved.hoursPerDay
  }
  const next = nextWorkday(cursor, resolved.workdays)
  cursor.setTime(next.getTime())
  return {
    id,
    hours,
    start: blockStart,
    end: toIsoDate(cursor),
    startMinutes: fitted,
    endMinutes: WORKDAY_START_MINUTES + remaining * 60,
  }
}

/** The part of a block that falls on one calendar day. Days off are empty. */
export function sliceOnDate(block: ScheduledBlock, iso: string, schedule?: Partial<WorkSchedule> | null): DaySlice | null {
  const date = parseIsoDate(iso)
  const resolved = resolveWorkSchedule(schedule)
  if (!date || !isWorkday(date, resolved.workdays) || iso < block.start || iso > block.end || !(block.hours > 0)) {
    return null
  }
  const dayEnd = workdayEndMinutes(resolved.hoursPerDay)
  if (block.start === block.end) return { startMinutes: block.startMinutes, endMinutes: block.endMinutes }
  if (iso === block.start) return { startMinutes: block.startMinutes, endMinutes: dayEnd }
  if (iso === block.end) return { startMinutes: WORKDAY_START_MINUTES, endMinutes: block.endMinutes }
  return { startMinutes: WORKDAY_START_MINUTES, endMinutes: dayEnd }
}

export function assertSchedule(): void {
  const on = (start: string, hours: number) => {
    const date = completionDate(start, hours)
    if (!date) throw new Error(`No completion date for ${hours} hours from ${start}.`)
    return toIsoDate(date)
  }
  if (on('2026-12-14', 8) !== '2026-12-14') throw new Error('8 hours should finish on the start Monday.')
  if (on('2026-12-14', 16) !== '2026-12-15') throw new Error('16 hours should finish Tuesday.')
  if (on('2026-12-14', 40) !== '2026-12-18') throw new Error('40 hours should finish Friday.')
  if (on('2026-12-14', 48) !== '2026-12-21') throw new Error('48 hours should skip the weekend.')
  if (on('2026-12-14', 53.75) !== '2026-12-22') throw new Error('53.75 hours should finish the following Tuesday.')
  if (on('2026-12-12', 8) !== '2026-12-14') throw new Error('A Saturday start should begin work on Monday.')
  if (completionDate('', 8) !== null) throw new Error('A missing start date should not invent a finish.')
  if (completionDate('2026-12-14', 0) !== null) throw new Error('Zero hours should not invent a finish.')
  const shares = splitQuarterHours(6.75, 6)
  if (shares.join(',') !== '1.25,1.25,1.25,1,1,1') throw new Error('6.75 hours should split across six tasks.')
  const blocks = assignTimeblocks('2026-12-14', [
    { id: 'a', hours: 1.25 },
    { id: 'b', hours: 6.75 },
    { id: 'c', hours: 8 },
    { id: 'd', hours: 1 },
  ])
  if (!blocks) throw new Error('A Monday start should schedule tasks.')
  if (blocks[0].start !== '2026-12-14' || blocks[0].end !== '2026-12-14') throw new Error('A short task should stay on the start day.')
  if (blocks[0].startMinutes !== 8 * 60 || blocks[0].endMinutes !== 8 * 60 + 75) {
    throw new Error('1.25 hours should run 8:00 to 9:15.')
  }
  if (blocks[1].startMinutes !== 8 * 60 + 75 || blocks[1].endMinutes !== 16 * 60) {
    throw new Error('The rest of Monday should run 9:15 to 4:00.')
  }
  if (blocks[1].end !== '2026-12-14') throw new Error('The rest of Monday should finish the second task.')
  if (blocks[2].start !== '2026-12-15' || blocks[2].end !== '2026-12-15') throw new Error('The next full day should be Tuesday.')
  if (blocks[3].start !== '2026-12-16') throw new Error('The last hour should land on Wednesday.')
  const weekend = assignTimeblocks('2026-12-12', [{ id: 'a', hours: 8 }])
  if (!weekend || weekend[0].start !== '2026-12-14') throw new Error('A Saturday start should schedule the first task on Monday.')
  if (assignTimeblocks('', [{ id: 'a', hours: 8 }]) !== null) throw new Error('No start date should leave the calendar unset.')
  const spanned = assignTimeblocks('2026-12-14', [{ id: 'long', hours: 10 }])
  const monday = spanned && sliceOnDate(spanned[0], '2026-12-14')
  const tuesday = spanned && sliceOnDate(spanned[0], '2026-12-15')
  if (!monday || monday.startMinutes !== 8 * 60 || monday.endMinutes !== 16 * 60) {
    throw new Error('A 10-hour task should fill the first workday.')
  }
  if (!tuesday || tuesday.startMinutes !== 8 * 60 || tuesday.endMinutes !== 10 * 60) {
    throw new Error('The leftover 2 hours should run 8:00 to 10:00 the next day.')
  }
  if (sliceOnDate(spanned![0], '2026-12-13') !== null) throw new Error('A block should not appear before it starts.')

  const partTime = { hoursPerDay: 4, workdays: [1, 2, 3, 4, 5] }
  if (onSchedule('2026-12-14', 4, partTime) !== '2026-12-14') throw new Error('4 hours at 4 a day should finish Monday.')
  if (onSchedule('2026-12-14', 8, partTime) !== '2026-12-15') throw new Error('8 hours at 4 a day should finish Tuesday.')
  if (onSchedule('2026-12-14', 20, partTime) !== '2026-12-18') throw new Error('20 hours at 4 a day should finish Friday.')
  if (onSchedule('2026-12-14', 24, partTime) !== '2026-12-21') throw new Error('24 hours at 4 a day should skip the weekend.')
  const shortDay = assignTimeblocks('2026-12-14', [{ id: 'long', hours: 6 }], partTime)
  const mondayShort = shortDay && sliceOnDate(shortDay[0], '2026-12-14', partTime)
  const tuesdayShort = shortDay && sliceOnDate(shortDay[0], '2026-12-15', partTime)
  if (!mondayShort || mondayShort.endMinutes !== 12 * 60) throw new Error('A 4-hour day should end at noon.')
  if (!tuesdayShort || tuesdayShort.endMinutes !== 10 * 60) throw new Error('The leftover 2 hours should run until 10:00.')

  const threeDays = { hoursPerDay: 4, workdays: [1, 3, 5] }
  if (onSchedule('2026-12-14', 8, threeDays) !== '2026-12-16') throw new Error('Tuesday off should push the second day to Wednesday.')
  if (onSchedule('2026-12-14', 16, threeDays) !== '2026-12-21') throw new Error('A Mon/Wed/Fri week should skip to the next Monday.')
  const skipped = assignTimeblocks('2026-12-14', [{ id: 'long', hours: 6 }], threeDays)
  if (!skipped || sliceOnDate(skipped[0], '2026-12-15', threeDays) !== null) {
    throw new Error('A day off should not show a block.')
  }
  const wednesday = skipped && sliceOnDate(skipped[0], '2026-12-16', threeDays)
  if (!wednesday || wednesday.startMinutes !== 8 * 60 || wednesday.endMinutes !== 10 * 60) {
    throw new Error('Work after a day off should continue on the next working day.')
  }
  if (describeWorkSchedule(partTime) !== '4 hours a day, Monday to Friday') {
    throw new Error('A Monday to Friday week should read as a weekday schedule.')
  }
  const packed = assignTimeblocks(
    '2026-12-14',
    [
      { id: 'a', hours: 1.25 },
      { id: 'b', hours: 1.25 },
      { id: 'c', hours: 1.25 },
      { id: 'd', hours: 1 },
    ],
    partTime,
  )
  if (!packed || packed[3].start !== '2026-12-15' || packed[3].startMinutes !== 8 * 60) {
    throw new Error('A task that does not fit the rest of the day should start the next morning.')
  }
  const mondaySlice = sliceOnDate(packed[2], '2026-12-14', partTime)
  if (!mondaySlice || mondaySlice.endMinutes !== 8 * 60 + 3.75 * 60) {
    throw new Error('The third task should finish at 11:45, leaving the short gap empty.')
  }
  const dropped = placeBlock('moved', 1.25, '2026-12-14', 11 * 60, partTime)
  if (!dropped || dropped.startMinutes !== 10 * 60 + 45) {
    throw new Error('A 1.25 hour block should move earlier so it still ends at noon.')
  }
  const longDrop = placeBlock('long', 6, '2026-12-14', 8 * 60, partTime)
  const longNext = longDrop && sliceOnDate(longDrop, '2026-12-15', partTime)
  if (!longDrop || longDrop.end !== '2026-12-15' || !longNext || longNext.endMinutes !== 10 * 60) {
    throw new Error('A 6 hour drop on a 4 hour day should continue until 10:00 the next day.')
  }
}

function onSchedule(start: string, hours: number, schedule: WorkSchedule): string {
  const date = completionDate(start, hours, schedule)
  if (!date) throw new Error(`No completion date for ${hours} hours from ${start}.`)
  return toIsoDate(date)
}
