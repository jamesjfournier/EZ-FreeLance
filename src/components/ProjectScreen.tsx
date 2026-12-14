import { useState } from 'react'
import { roundDisplayed } from '../calc'
import { downloadClientEstimate } from '../clientPdf'
import { priceSnapshot } from '../estimate'
import { completionDate, describeWorkSchedule, formatScheduleDate, type WorkSchedule } from '../schedule'
import { currencySymbol, formatEdited, formatHours, formatMoney, formatPlainNumber, formatVariance } from '../format'
import { useStore } from '../store'
import {
  CONTINGENCY_LEVELS,
  PHASE_BLUEPRINT,
  PRESETS,
  type Client,
  type Complexity,
  type Phase,
  type Project,
} from '../types'
import { Dialog } from './Dialog'
import { ProjectBoard } from './ProjectBoard'
import { DecimalInput, DraftText } from './Fields'
import { IconTrash } from './icons'

export function Workspace({ onNewClient }: { onNewClient: () => void }) {
  const { snap } = useStore()
  if (!snap) return null
  const project = snap.projects.find((item) => item.id === snap.settings.lastProjectId) ?? null
  const client = project ? (snap.clients.find((item) => item.id === project.clientId) ?? null) : null

  if (!project || !client) {
    return (
      <div className="workspace-scroll">
        <div className="empty">
          <p className="kicker">Four phase budget</p>
          <h2>Price the build, then the rest of the work.</h2>
          <p>
            Create a client folder, then add a project. Enter the development hours and the app spreads Discovery,
            Design, and Validation from the phase split. Contingency sits on top of that budget.
          </p>
          {snap.clients.length === 0 ? (
            <button type="button" className="btn-primary" onClick={onNewClient}>
              New client folder
            </button>
          ) : (
            <p className="hint">Choose a project in the sidebar, or add one inside a client folder.</p>
          )}
        </div>
      </div>
    )
  }

  return <ProjectScreen key={project.id} project={project} client={client} />
}

function ProjectScreen({ project, client }: { project: Project; client: Client }) {
  const { snap, actions, focusTitleFor, clearTitleFocus, setView } = useStore()
  const [confirming, setConfirming] = useState(false)
  const [panel, setPanel] = useState<'quote' | 'project'>('quote')
  const [focusLineId, setFocusLineId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  if (!snap) return null

  const settings = snap.settings
  const phases = snap.phases
    .filter((phase) => phase.projectId === project.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const priced = priceSnapshot(project, phases, settings)
  const money = (amount: number) => formatMoney(roundDisplayed(amount), settings.currency)
  const matchedLevel = CONTINGENCY_LEVELS.find((level) => level.percent === project.contingencyPercent)
  const quoteIsCustom =
    project.quoteAmount != null && priced.ok && Math.round(project.quoteAmount * 100) !== Math.round(priced.calculated * 100)
  const shareTotal = Math.round(phases.reduce((sum, phase) => sum + phase.allocationPercent, 0) * 100) / 100
  const tracked = priced.ok ? priced.phases.filter((phase) => phase.actualHours > 0) : []
  const trackedActual = tracked.reduce((sum, phase) => sum + phase.actualHours, 0)
  const trackedVariance = tracked.reduce((sum, phase) => sum + phase.varianceHours, 0)

  function addLine(phaseId: string) {
    const id = actions.addLineItem(phaseId)
    if (id) setFocusLineId(id)
  }

  async function copyEstimate() {
    if (!priced.ok) return
    const rows = phases.map((phase, index) => {
      const row = priced.phases[index]
      if (!row) return ''
      return `${phase.name} (${formatPlainNumber(row.percent)}%) — ${formatHours(row.hours)} hrs — ${money(row.cost)}`
    })
    const text = [
      project.name,
      `${client.name}${client.location ? ` · ${client.location}` : ''}`,
      '',
      ...rows,
      `Base estimate — ${formatHours(priced.baseHours)} hrs — ${money(priced.baseCost)}`,
      `Contingency (${formatPlainNumber(priced.contingencyPercent)}%) — ${formatHours(priced.contingencyHours)} hrs — ${money(priced.contingencyCost)}`,
      `Additional expenses — ${money(priced.additionalExpenses)}`,
      '',
      `Total budgeted hours: ${formatHours(priced.totalHours)}`,
      `Calculated project price: ${money(priced.calculated)}`,
      `Final client quote: ${money(priced.quote)}`,
      `${formatPlainNumber(priced.depositPercent)}% initial deposit: ${money(priced.deposit)}`,
      `Remaining balance: ${money(priced.remaining)}`,
      '',
      'All prices before applicable sales taxes.',
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="workspace-scroll">
      <header className="estimate-head">
        <div className="estimate-title">
          <DraftText
            className="project-title"
            value={project.name}
            ariaLabel="Project name"
            autoFocus={focusTitleFor === project.id}
            onFocused={clearTitleFocus}
            onCommit={(name) => actions.updateProject(project.id, { name })}
          />
          <p className="estimate-meta">
            {client.name}
            {client.location ? ` · ${client.location}` : ''}
            {project.updatedAt ? ` · Edited ${formatEdited(project.updatedAt)}` : ''}
          </p>
          <div className="title-actions">
            <button type="button" className="text-btn" onClick={() => actions.duplicateProject(project.id)}>
              Duplicate
            </button>
            <button type="button" className="text-btn danger" onClick={() => setConfirming(true)}>
              Delete
            </button>
            <button type="button" className="text-btn" onClick={() => void copyEstimate()} disabled={!priced.ok}>
              {copied ? 'Copied' : 'Copy estimate'}
            </button>
          </div>
        </div>
        <article className="total-card suggested">
          <p className="kicker">Client quoted price</p>
          <p className="figure" data-testid="client-quote">
            {priced.ok ? money(priced.quote) : '—'}
          </p>
          <p className="total-note" data-testid="deposit">
            {priced.ok
              ? `${formatPlainNumber(priced.depositPercent)}% deposit ${money(priced.deposit)} · balance ${money(priced.remaining)}`
              : 'Fix the phase split to price this project.'}
          </p>
        </article>
        <div className="view-tabs" role="tablist" aria-label="Project pages">
          <button
            type="button"
            role="tab"
            aria-selected={panel === 'quote'}
            className={panel === 'quote' ? 'view-tab selected' : 'view-tab'}
            onClick={() => setPanel('quote')}
          >
            Quote view
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panel === 'project'}
            className={panel === 'project' ? 'view-tab selected' : 'view-tab'}
            onClick={() => setPanel('project')}
          >
            Project view
          </button>
        </div>
      </header>

      <div className="estimate-body">
        {panel === 'project' ? (
          <ProjectBoard project={project} />
        ) : (
          <>
        <ClientEstimate
          project={project}
          clientName={client.name}
          clientLocation={client.location}
          businessName={settings.businessName}
          logoDataUrl={settings.logoDataUrl}
          logoWidth={settings.logoWidth}
          logoHeight={settings.logoHeight}
          currency={settings.currency}
          hours={priced.ok ? priced.totalHours : 0}
          estimatedCost={priced.ok ? money(priced.quote) : '—'}
          deposit={priced.ok ? money(priced.deposit) : '—'}
          balance={priced.ok ? money(priced.remaining) : '—'}
          depositPercent={priced.ok ? priced.depositPercent : project.depositPercent}
          canExport={priced.ok}
          schedule={{ hoursPerDay: settings.workdayHours, workdays: settings.workdays }}
        />
        <section className="calc-panel">
          <div className="calc-intro">
            <p className="kicker">Agile project estimator</p>
            <p>
              Start with the development hours. The other phases are a share of the whole budget, not a second guess
              at the build. Quoted hours round to the nearest 15 minutes, so a phase is 1, 1.25, 1.5, or 1.75 hours
              rather than 1.33. These are budgeting categories: design, development, testing, and client feedback still
              happen throughout the work.
            </p>
          </div>

          <div className="preset-row" role="radiogroup" aria-label="Project complexity">
            {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={project.complexity === key}
                className={project.complexity === key ? 'preset selected' : 'preset'}
                onClick={() => actions.applyPreset(project.id, key)}
              >
                <strong>{PRESETS[key].label}</strong>
                <span>
                  Dev {PRESETS[key].allocation.development}% · contingency {PRESETS[key].contingency}%
                </span>
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={project.complexity === 'custom'}
              className={project.complexity === 'custom' ? 'preset selected' : 'preset'}
              onClick={() => actions.updateProject(project.id, { complexity: 'custom' })}
            >
              <strong>Custom time allocation</strong>
              <span>Type each phase share yourself</span>
            </button>
          </div>
          <p className="preset-detail">
            {project.complexity === 'custom'
              ? 'Custom splits are for a job that does not match the three presets. The four shares still need to add up to 100%, and development has to stay above zero.'
              : PRESETS[project.complexity].detail}
          </p>

          <div className="calc-fields">
            {!project.independent && (
              <label className="field">
                <span>Estimated development hours</span>
                <DecimalInput
                  ariaLabel="Estimated development hours"
                  value={project.developmentHours}
                  max={100_000}
                  emptyBlur="zero"
                  onCommit={(developmentHours) => actions.updateProject(project.id, { developmentHours })}
                />
              </label>
            )}
            <label className="field">
              <span>Contingency</span>
              <div className="field-pair">
              <select
                aria-label="Contingency level"
                value={matchedLevel ? String(matchedLevel.percent) : 'custom'}
                onChange={(event) => {
                  if (event.target.value === 'custom') return
                  actions.updateProject(project.id, { contingencyPercent: Number(event.target.value) })
                }}
              >
                {CONTINGENCY_LEVELS.map((level) => (
                  <option key={level.percent} value={level.percent}>
                    {level.label} · {level.percent}%
                  </option>
                ))}
                <option value="custom">Custom percentage</option>
              </select>
              <div className="affix suffix">
                <DecimalInput
                  ariaLabel="Contingency percent"
                  value={project.contingencyPercent}
                  max={500}
                  emptyBlur="revert"
                  onCommit={(contingencyPercent) => actions.updateProject(project.id, { contingencyPercent })}
                />
                <span>%</span>
              </div>
              </div>
            </label>
            <label className="field">
              <span>Additional expenses</span>
              <div className="affix">
                <span>{currencySymbol(settings.currency)}</span>
                <DecimalInput
                  ariaLabel="Additional expenses"
                  value={project.additionalExpenses}
                  max={100_000_000}
                  emptyBlur="zero"
                  onCommit={(additionalExpenses) => actions.updateProject(project.id, { additionalExpenses })}
                />
              </div>
            </label>
            <label className="field">
              <span>Initial deposit</span>
              <div className="affix suffix">
                <DecimalInput
                  ariaLabel="Initial deposit percent"
                  value={project.depositPercent}
                  max={100}
                  emptyBlur="revert"
                  onCommit={(depositPercent) => actions.updateProject(project.id, { depositPercent })}
                />
                <span>%</span>
              </div>
            </label>
          </div>
          <p className="hint">
            {matchedLevel
              ? `${matchedLevel.label} contingency: ${matchedLevel.when}.`
              : 'This contingency does not match a preset risk level.'}{' '}
            Contingency covers unforeseen work inside the agreed scope. A new feature is a separate change request.
            {project.contingencyPercent >= 50
              ? ' At 50% or more, a paid discovery engagement is usually clearer than burying the uncertainty in the build.'
              : ''}
          </p>
          <label className="check-row">
            <input
              type="checkbox"
              checked={project.independent}
              onChange={(event) => {
                const independent = event.target.checked
                if (independent && priced.ok) {
                  phases.forEach((phase, index) => {
                    const hours = priced.phases[index]?.hours ?? 0
                    actions.updatePhase(phase.id, { estimatedHours: hours })
                  })
                }
                if (!independent && project.developmentHours === 0) {
                  actions.updateProject(project.id, {
                    independent: false,
                    developmentHours: phases[2]?.estimatedHours ?? 0,
                  })
                  return
                }
                actions.updateProject(project.id, { independent })
              }}
            />
            <span>Estimate each phase independently, instead of using the percentage formula.</span>
          </label>

          {!priced.ok && <p className="field-error">{priced.error}</p>}
          {!project.independent && (
            <p className={shareTotal === 100 ? 'share-total' : 'share-total bad'}>
              Phase shares add up to {formatPlainNumber(shareTotal)}%.
            </p>
          )}

          <div className="table-wrap">
            <table className="breakdown">
              <thead>
                <tr>
                  <th>Phase</th>
                  <th>Share</th>
                  <th>Hours</th>
                  <th>Cost</th>
                  <th>Actual</th>
                  <th>Variance</th>
                </tr>
              </thead>
              <tbody>
                {phases.map((phase, index) => {
                  const row = priced.ok ? priced.phases[index] : null
                  return (
                    <tr key={phase.id}>
                      <td>{phase.name}</td>
                      <td>
                        {project.independent ? (
                          formatPlainNumber(row?.percent ?? phase.allocationPercent) + '%'
                        ) : (
                          <DecimalInput
                            className="cell-input"
                            ariaLabel={`${phase.name} share`}
                            value={phase.allocationPercent}
                            max={100}
                            emptyBlur="revert"
                            onCommit={(allocationPercent) => actions.updatePhase(phase.id, { allocationPercent })}
                          />
                        )}
                      </td>
                      <td>
                        {project.independent ? (
                          <DecimalInput
                            className="cell-input"
                            ariaLabel={`${phase.name} estimated hours`}
                            value={phase.estimatedHours}
                            max={100_000}
                            emptyBlur="zero"
                            onCommit={(estimatedHours) => actions.updatePhase(phase.id, { estimatedHours })}
                          />
                        ) : (
                          formatHours(row?.hours ?? 0)
                        )}
                      </td>
                      <td>{row ? money(row.cost) : '—'}</td>
                      <td>
                        <DecimalInput
                          className="cell-input"
                          ariaLabel={`${phase.name} actual hours`}
                          value={phase.actualHours}
                          max={100_000}
                          emptyBlur="zero"
                          onCommit={(actualHours) => actions.updatePhase(phase.id, { actualHours })}
                        />
                      </td>
                      <td className={row && row.actualHours > 0 && row.varianceHours > 0.001 ? 'variance over' : row && row.actualHours > 0 && row.varianceHours < -0.001 ? 'variance under' : 'variance'}>
                        {row && row.actualHours > 0 ? formatVariance(row.varianceHours) : '—'}
                      </td>
                    </tr>
                  )
                })}
                <tr className="total-row">
                  <td>Base estimate</td>
                  <td />
                  <td>{priced.ok ? formatHours(priced.baseHours) : '—'}</td>
                  <td>{priced.ok ? money(priced.baseCost) : '—'}</td>
                  <td>{tracked.length > 0 ? formatHours(trackedActual) : '—'}</td>
                  <td className={trackedVariance > 0.001 ? 'variance over' : trackedVariance < -0.001 ? 'variance under' : 'variance'}>
                    {tracked.length > 0 ? formatVariance(trackedVariance) : '—'}
                  </td>
                </tr>
                <tr>
                  <td>Contingency ({formatPlainNumber(project.contingencyPercent)}%)</td>
                  <td />
                  <td>{priced.ok ? formatHours(priced.contingencyHours) : '—'}</td>
                  <td>{priced.ok ? money(priced.contingencyCost) : '—'}</td>
                  <td />
                  <td />
                </tr>
                <tr>
                  <td>Additional expenses</td>
                  <td />
                  <td>N/A</td>
                  <td>{money(project.additionalExpenses)}</td>
                  <td />
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          <div className="budget-grid">
            <div>
              <p className="kicker">Total budgeted hours</p>
              <p className="budget-figure" data-testid="budget-hours">
                {priced.ok ? formatHours(priced.totalHours) : '—'}
              </p>
            </div>
            <div>
              <p className="kicker">Internal delivery cost</p>
              <p className="budget-figure">
                {priced.ok && priced.internalCost != null ? money(priced.internalCost) : '—'}
              </p>
              <p className="hint">
                {settings.costRate > 0
                  ? `${formatMoney(settings.costRate, settings.currency)}/hr operating cost, before client expenses.`
                  : 'Set an internal cost rate in Settings to separate what the work costs you from what you bill.'}
              </p>
            </div>
            <div>
              <p className="kicker">Final client quote</p>
              {priced.ok ? (
                <div className="affix">
                  <span>{currencySymbol(settings.currency)}</span>
                  <DecimalInput
                    ariaLabel="Final client quote"
                    value={project.quoteAmount ?? roundDisplayed(priced.calculated)}
                    max={100_000_000}
                    emptyBlur="revert"
                    onCommit={(amount) => {
                      const calculated = roundDisplayed(priced.calculated)
                      actions.updateProject(project.id, {
                        quoteAmount: Math.round(amount * 100) === Math.round(calculated * 100) ? null : amount,
                      })
                    }}
                  />
                </div>
              ) : (
                <p className="budget-figure">—</p>
              )}
              {quoteIsCustom && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => actions.updateProject(project.id, { quoteAmount: null })}
                >
                  Use calculated price
                </button>
              )}
            </div>
          </div>
          <p className="hint tax-note">All prices before applicable sales taxes.</p>
          {settings.hourlyRate <= 0 && (
            <button type="button" className="text-btn" onClick={() => setView('settings')}>
              Set an hourly rate
            </button>
          )}
        </section>

        <div className="phase-strip">
          {phases.map((phase, index) => {
            const row = priced.ok ? priced.phases[index] : null
            return (
              <button
                key={phase.id}
                type="button"
                className="phase-chip"
                onClick={() => document.getElementById(`phase-${phase.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                <span>
                  {String(phase.sortOrder + 1).padStart(2, '0')} {phase.name}
                  {row ? ` · ${formatHours(row.hours)} hrs` : ''}
                </span>
                <strong>{row ? money(row.cost) : '—'}</strong>
              </button>
            )
          })}
        </div>

        {phases.map((phase, index) => (
          <PhaseBlock
            key={phase.id}
            phase={phase}
            lines={snap.lineItems
              .filter((line) => line.phaseId === phase.id)
              .sort((a, b) => a.sortOrder - b.sortOrder)}
            hours={priced.ok ? priced.phases[index]?.hours ?? 0 : 0}
            cost={priced.ok ? priced.phases[index]?.cost ?? 0 : 0}
            share={priced.ok ? priced.phases[index]?.percent ?? phase.allocationPercent : phase.allocationPercent}
            currency={settings.currency}
            focusLineId={focusLineId}
            onAdd={() => addLine(phase.id)}
          />
        ))}

        <p className="terms">
          Development sprints are {formatPlainNumber(settings.sprintWeeks)}{' '}
          {settings.sprintWeeks === 1 ? 'week' : 'weeks'}. Client progress review is {settings.reviewCadence.toLowerCase()}.
          Proposed bug-fix warranty is {formatPlainNumber(settings.warrantyDays)} days. These percentages are estimation
          defaults, not an industry standard.
        </p>

        <label className="notes">
          <span className="kicker">Internal notes</span>
          <textarea
            value={project.notes}
            placeholder="Scope boundaries and anything the client PDF should not include."
            onChange={(event) => actions.updateProject(project.id, { notes: event.target.value })}
          />
        </label>
          </>
        )}
      </div>

      {confirming && (
        <Dialog title={`Delete ${project.name}?`} onClose={() => setConfirming(false)}>
          <p>This removes the estimate from {client.name}. The removal is permanent.</p>
          <div className="dialog-actions">
            <button type="button" className="btn-secondary" autoFocus onClick={() => setConfirming(false)}>
              Keep project
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                actions.deleteProject(project.id)
                setConfirming(false)
              }}
            >
              Delete project
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

function projectTypeLabel(complexity: Complexity): string {
  if (complexity === 'custom') return 'Custom time allocation'
  return PRESETS[complexity].label
}

function ClientEstimate({
  project,
  clientName,
  clientLocation,
  businessName,
  logoDataUrl,
  logoWidth,
  logoHeight,
  currency,
  hours,
  estimatedCost,
  deposit,
  balance,
  depositPercent,
  canExport,
  schedule,
}: {
  project: Project
  clientName: string
  clientLocation: string
  businessName: string
  logoDataUrl: string
  logoWidth: number
  logoHeight: number
  currency: string
  hours: number
  estimatedCost: string
  deposit: string
  balance: string
  depositPercent: number
  canExport: boolean
  schedule: WorkSchedule
}) {
  const { actions } = useStore()
  const finish = completionDate(project.startDate, hours, schedule)
  const pace = describeWorkSchedule(schedule)
  const finishLabel = finish ? formatScheduleDate(finish) : 'Set a start date'
  const startLabel = project.startDate ? formatScheduleDate(new Date(project.startDate + 'T12:00:00')) : 'Not set'

  return (
    <section className="client-panel">
      <div className="client-panel-copy">
        <p className="kicker">Client estimate</p>
        <p>
          This is the page the client receives. It uses the quoted hours for{' '}
          {projectTypeLabel(project.complexity).toLowerCase()}, at {pace}. Task lines stay on this screen.
        </p>
      </div>
      <label className="field">
        <span>Project summary</span>
        <textarea
          aria-label="Project summary"
          value={project.clientSummary}
          placeholder="What the client is buying, in a few sentences. Leave the task list out."
          onChange={(event) => actions.updateProject(project.id, { clientSummary: event.target.value })}
        />
      </label>
      <div className="schedule-grid">
        <label className="field">
          <span>Start date</span>
          <input
            type="date"
            aria-label="Project start date"
            value={project.startDate}
            onChange={(event) => actions.updateProject(project.id, { startDate: event.target.value })}
          />
        </label>
        <div>
          <p className="kicker">Estimated completion</p>
          <p className="schedule-date" data-testid="completion-date">
            {finishLabel}
          </p>
          <p className="hint">
            {hours > 0
              ? `${formatHours(hours)} quoted hours, ${pace}.`
              : 'Add development hours to date the work.'}
          </p>
        </div>
        <div>
          <p className="kicker">Due now</p>
          <p className="schedule-date">{deposit}</p>
          <p className="hint">
            {formatPlainNumber(depositPercent)}% deposit. {balance} remainder due {finish ? finishLabel : 'at completion'}.
          </p>
        </div>
      </div>
      <button
        type="button"
        className="btn-primary"
        disabled={!canExport}
        onClick={() =>
          downloadClientEstimate({
            businessName,
            logoDataUrl,
            logoWidth,
            logoHeight,
            projectName: project.name,
            clientName,
            clientLocation,
            summary: project.clientSummary,
            estimatedCost,
            deposit,
            depositPercentLabel: `${formatPlainNumber(depositPercent)}% deposit`,
            balance,
            startLabel,
            completionLabel: finishLabel,
          })
        }
      >
        Export client PDF
      </button>
      <p className="hint">Currency on the PDF follows the {currency} setting. Internal phases and line items are not included.</p>
    </section>
  )
}

function PhaseBlock({
  phase,
  lines,
  hours,
  cost,
  share,
  currency,
  focusLineId,
  onAdd,
}: {
  phase: Phase
  lines: { id: string; description: string }[]
  hours: number
  cost: number
  share: number
  currency: string
  focusLineId: string | null
  onAdd: () => void
}) {
  const { actions } = useStore()
  const stock = PHASE_BLUEPRINT[phase.sortOrder]

  return (
    <section className="phase" id={`phase-${phase.id}`}>
      <header className="phase-head">
        <div>
          <p className="phase-index">
            {String(phase.sortOrder + 1).padStart(2, '0')}
            {` · ${formatPlainNumber(share)}% · ${formatHours(hours)} hrs`}
          </p>
          <DraftText
            className="phase-name"
            value={phase.name}
            ariaLabel={`Phase ${phase.sortOrder + 1} name`}
            onCommit={(name) => actions.renamePhase(phase.id, name)}
          />
          {stock && <p className="phase-blurb">{stock.blurb}</p>}
        </div>
        <div className="phase-total">
          <strong>{formatMoney(roundDisplayed(cost), currency)}</strong>
          <span>{formatHours(hours)} hrs</span>
        </div>
      </header>
      <div className="lines">
        {lines.map((line) => (
          <div className="line scope" key={line.id}>
            <input
              className="line-desc"
              placeholder="Describe the work"
              aria-label="Scope item"
              value={line.description}
              autoFocus={line.id === focusLineId}
              onChange={(event) => actions.updateLineItem(line.id, { description: event.target.value })}
              onBlur={(event) => {
                const next = event.target.value.trim()
                if (next !== line.description) actions.updateLineItem(line.id, { description: next })
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onAdd()
                }
              }}
            />
            <button type="button" className="icon-btn" aria-label="Delete line" onClick={() => actions.deleteLineItem(line.id)}>
              <IconTrash />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="add-line" onClick={onAdd}>
        + Add line
      </button>
    </section>
  )
}
