/** Full-precision project math. Round only when a number is shown. */

export type PhaseInput = {
  percent: number
  estimatedHours: number
  actualHours: number
}

export type PricedPhase = {
  percent: number
  hours: number
  cost: number
  actualHours: number
  varianceHours: number
}

export type PriceResult = {
  ok: true
  phases: PricedPhase[]
  baseHours: number
  baseCost: number
  contingencyPercent: number
  contingencyHours: number
  contingencyCost: number
  additionalExpenses: number
  totalHours: number
  billedHours: number
  labourCost: number
  calculated: number
  quote: number
  depositPercent: number
  deposit: number
  remaining: number
  internalCost: number | null
  actualHours: number
  actualVariance: number
}

export type PriceFailure = { ok: false; error: string }

export function clampPercent(value: number, max = 100): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(max, Math.max(0, value))
}

export function clampRate(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1_000_000, Math.max(0, Math.round(value * 100) / 100))
}

/** Quoted time lands on a 15-minute step: 1, 1.25, 1.5, 1.75. */
export function roundToQuarter(value: number): number {
  if (!Number.isFinite(value)) return 0
  const safe = Math.min(100_000, Math.max(0, value))
  return Math.round(safe * 4) / 4
}

export function clampHours(value: number): number {
  return roundToQuarter(value)
}

export function clampMoney(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100_000_000, Math.max(0, value))
}

export function roundDisplayed(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100) / 100
}

export function priceProject(input: {
  hourlyRate: number
  costRate: number
  developmentHours: number
  contingencyPercent: number
  additionalExpenses: number
  depositPercent: number
  quoteAmount: number | null
  independent: boolean
  phases: PhaseInput[]
}): PriceResult | PriceFailure {
  if (input.phases.length !== 4) return { ok: false, error: 'A project needs four phases.' }
  const development = input.phases[2]
  if (!development) return { ok: false, error: 'Development phase is missing.' }
  const percentTotal = input.phases.reduce((sum, phase) => sum + phase.percent, 0)
  if (!input.independent && Math.abs(percentTotal - 100) > 0.001) {
    return { ok: false, error: 'Phase percentages need to add up to 100.' }
  }
  if (!input.independent && development.percent <= 0) {
    return { ok: false, error: 'Development needs a share of the budget above zero.' }
  }

  const rate = clampRate(input.hourlyRate)
  const expenses = clampMoney(input.additionalExpenses)
  const contingencyPercent = clampPercent(input.contingencyPercent, 500)
  const depositPercent = clampPercent(input.depositPercent, 100)

  const hours = input.phases.map((phase) => clampHours(phase.estimatedHours))
  if (!input.independent) {
    const developmentHours = clampHours(input.developmentHours)
    const rawBase = developmentHours / (development.percent / 100)
    input.phases.forEach((phase, index) => {
      hours[index] = index === 2 ? developmentHours : roundToQuarter(rawBase * (phase.percent / 100))
    })
  }
  const baseHours = hours.reduce((sum, value) => sum + value, 0)
  const billedPhaseHours = input.phases.map((phase, index) => {
    const actualHours = clampHours(phase.actualHours)
    return actualHours > 0 ? actualHours : (hours[index] ?? 0)
  })

  const phases: PricedPhase[] = input.phases.map((phase, index) => {
    const phaseHours = hours[index] ?? 0
    const actualHours = clampHours(phase.actualHours)
    const pricedHours = billedPhaseHours[index] ?? 0
    return {
      percent: input.independent && baseHours > 0 ? (phaseHours / baseHours) * 100 : phase.percent,
      hours: phaseHours,
      cost: pricedHours * rate,
      actualHours,
      varianceHours: actualHours - phaseHours,
    }
  })

  const contingencyHours = roundToQuarter(baseHours * (contingencyPercent / 100))
  const totalHours = baseHours + contingencyHours
  const billedHours = billedPhaseHours.reduce((sum, value) => sum + value, 0) + contingencyHours
  const baseCost = billedPhaseHours.reduce((sum, value) => sum + value, 0) * rate
  const contingencyCost = contingencyHours * rate
  const labourCost = billedHours * rate
  const calculated = labourCost + expenses
  const quote = input.quoteAmount == null ? calculated : clampMoney(input.quoteAmount)
  const deposit = quote * (depositPercent / 100)
  const costRate = clampRate(input.costRate)
  const actualHours = phases.reduce((sum, phase) => sum + phase.actualHours, 0)

  return {
    ok: true,
    phases,
    baseHours,
    baseCost,
    contingencyPercent,
    contingencyHours,
    contingencyCost,
    additionalExpenses: expenses,
    totalHours,
    billedHours,
    labourCost,
    calculated,
    quote,
    depositPercent,
    deposit,
    remaining: quote - deposit,
    internalCost: costRate > 0 ? billedHours * costRate : null,
    actualHours,
    actualVariance: actualHours - baseHours,
  }
}

export function assertPricingMath(): void {
  const priced = priceProject({
    hourlyRate: 200,
    costRate: 0,
    developmentHours: 20,
    contingencyPercent: 20,
    additionalExpenses: 0,
    depositPercent: 50,
    quoteAmount: null,
    independent: false,
    phases: [
      { percent: 15, estimatedHours: 0, actualHours: 0 },
      { percent: 20, estimatedHours: 0, actualHours: 0 },
      { percent: 45, estimatedHours: 0, actualHours: 0 },
      { percent: 20, estimatedHours: 0, actualHours: 0 },
    ],
  })
  if (!priced.ok) throw new Error(priced.error)
  if (roundToQuarter(1) !== 1 || roundToQuarter(1.25) !== 1.25 || roundToQuarter(1.5) !== 1.5 || roundToQuarter(1.75) !== 1.75) {
    throw new Error('Quarter-hour steps should stay on 15-minute marks.')
  }
  if (roundToQuarter(1.33) !== 1.25) throw new Error('1.33 hours should quote as 1.25.')
  if (priced.phases[0].hours !== 6.75) throw new Error('Discovery hours should quote as 6.75.')
  if (priced.phases[1].hours !== 9) throw new Error('Design hours should quote as 9.')
  if (priced.phases[2].hours !== 20) throw new Error('Development hours should stay at the estimate.')
  if (priced.phases[3].hours !== 9) throw new Error('Deployment hours should quote as 9.')
  if (priced.baseHours !== 44.75) throw new Error('Base hours should be the sum of quarter-hour phases.')
  if (priced.baseCost !== 8950) throw new Error('Base estimate should be $8,950.00.')
  if (priced.contingencyHours !== 9) throw new Error('Contingency hours should quote as 9.')
  if (priced.contingencyCost !== 1800) throw new Error('Contingency should be $1,800.00.')
  if (priced.totalHours !== 53.75) throw new Error('Budgeted hours should be 53.75.')
  if (priced.calculated !== 10750) throw new Error('Project price should be $10,750.00.')
  if (priced.deposit !== 5375) throw new Error('A 50% deposit should be half the quote.')
  if (priced.remaining !== 5375) throw new Error('Remaining balance should be the quote minus the deposit.')
  const broken = priceProject({
    hourlyRate: 200,
    costRate: 0,
    developmentHours: 20,
    contingencyPercent: 20,
    additionalExpenses: 0,
    depositPercent: 50,
    quoteAmount: null,
    independent: false,
    phases: [
      { percent: 10, estimatedHours: 0, actualHours: 0 },
      { percent: 10, estimatedHours: 0, actualHours: 0 },
      { percent: 10, estimatedHours: 0, actualHours: 0 },
      { percent: 10, estimatedHours: 0, actualHours: 0 },
    ],
  })
  if (broken.ok) throw new Error('Percentages that do not add up to 100 should not price.')
  if (priced.billedHours !== priced.totalHours) throw new Error('With no actual hours, the price should follow the budget.')

  const logged = priceProject({
    hourlyRate: 200,
    costRate: 0,
    developmentHours: 10,
    contingencyPercent: 5,
    additionalExpenses: 0,
    depositPercent: 50,
    quoteAmount: null,
    independent: false,
    phases: [
      { percent: 10, estimatedHours: 0, actualHours: 1 },
      { percent: 10, estimatedHours: 0, actualHours: 1 },
      { percent: 60, estimatedHours: 0, actualHours: 8 },
      { percent: 20, estimatedHours: 0, actualHours: 2 },
    ],
  })
  if (!logged.ok) throw new Error(logged.error)
  if (logged.phases[2].hours !== 10) throw new Error('The planned development hours should stay at 10.')
  if (logged.phases[2].cost !== 1600) throw new Error('Typing 8 actual hours should price development at $1,600.')
  if (logged.baseCost !== 2400) throw new Error('The base price should follow the hours that were typed.')
  if (logged.calculated !== 2550) throw new Error('The project price should include the typed hours plus contingency.')
}
