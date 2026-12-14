import { DecimalInput } from './Fields'

const DAYS = [
  { day: 0, label: 'Su', name: 'Sunday' },
  { day: 1, label: 'Mo', name: 'Monday' },
  { day: 2, label: 'Tu', name: 'Tuesday' },
  { day: 3, label: 'We', name: 'Wednesday' },
  { day: 4, label: 'Th', name: 'Thursday' },
  { day: 5, label: 'Fr', name: 'Friday' },
  { day: 6, label: 'Sa', name: 'Saturday' },
]

export function WorkWeekFields({
  workdayHours,
  workdays,
  onHours,
  onDays,
}: {
  workdayHours: number
  workdays: number[]
  onHours: (hours: number) => void
  onDays: (days: number[]) => void
}) {
  return (
    <div className="work-week">
      <label className="field">
        <span>Hours each working day</span>
        <div className="affix suffix">
          <DecimalInput
            ariaLabel="Hours each working day"
            value={workdayHours}
            min={0.25}
            max={12}
            emptyBlur="revert"
            onCommit={onHours}
          />
          <span>hours</span>
        </div>
      </label>
      <div className="field">
        <span>Working days</span>
        <div className="day-toggles" role="group" aria-label="Working days">
          {DAYS.map((item) => {
            const on = workdays.includes(item.day)
            return (
              <button
                key={item.name}
                type="button"
                aria-label={item.name}
                aria-pressed={on}
                onClick={() => {
                  if (on && workdays.length === 1) return
                  const next = on ? workdays.filter((day) => day !== item.day) : [...workdays, item.day]
                  onDays(next)
                }}
              >
                {item.label}
              </button>
            )
          })}
        </div>
        <p className="hint">Days left off are skipped. The calendar and the quoted finish date follow this week.</p>
      </div>
    </div>
  )
}
