import { priceProject, type PriceFailure, type PriceResult } from './calc'
import type { Phase, Project, Settings } from './types'

export function priceSnapshot(project: Project, phases: Phase[], settings: Settings): PriceResult | PriceFailure {
  const ordered = [...phases].sort((a, b) => a.sortOrder - b.sortOrder)
  return priceProject({
    hourlyRate: settings.hourlyRate,
    costRate: settings.costRate,
    developmentHours: project.developmentHours,
    contingencyPercent: project.contingencyPercent,
    additionalExpenses: project.additionalExpenses,
    depositPercent: project.depositPercent,
    quoteAmount: project.quoteAmount,
    independent: project.independent,
    phases: ordered.map((phase) => ({
      percent: phase.allocationPercent,
      estimatedHours: phase.estimatedHours,
      actualHours: phase.actualHours,
    })),
  })
}
