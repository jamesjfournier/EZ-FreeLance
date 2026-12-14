import { useState } from 'react'
import { clampPercent, clampRate, priceProject, roundDisplayed } from '../calc'
import { currencySymbol, formatHours, formatMoney, formatPlainNumber } from '../format'
import { normalizeWorkdayHours, normalizeWorkdays } from '../schedule'
import { storage } from '../storage'
import { useStore } from '../store'
import { APP_VERSION, CURRENCIES, PRESETS, THEMES, type CurrencyCode, type Settings } from '../types'
import { Dialog } from './Dialog'
import { DecimalInput } from './Fields'
import { LogoField } from './LogoField'
import { WorkWeekFields } from './WorkWeekFields'

type SettingsTab = 'company' | 'user'

export function SettingsScreen() {
  const { snap, actions, setView } = useStore()
  const [confirming, setConfirming] = useState(false)
  const [confirmingSave, setConfirmingSave] = useState(false)
  const [tab, setTab] = useState<SettingsTab>('company')
  const [draft, setDraft] = useState<Settings | null>(null)
  const saved = snap?.settings
  const settings = draft ?? saved ?? null
  if (!snap || !settings || !saved) return null
  const example = priceProject({
    hourlyRate: settings.hourlyRate,
    costRate: settings.costRate,
    developmentHours: 20,
    contingencyPercent: settings.contingencyPercent,
    additionalExpenses: 0,
    depositPercent: settings.depositPercent,
    quoteAmount: null,
    independent: false,
    phases: [
      { percent: PRESETS.standard.allocation.discovery, estimatedHours: 0, actualHours: 0 },
      { percent: PRESETS.standard.allocation.design, estimatedHours: 0, actualHours: 0 },
      { percent: PRESETS.standard.allocation.development, estimatedHours: 0, actualHours: 0 },
      { percent: PRESETS.standard.allocation.deployment, estimatedHours: 0, actualHours: 0 },
    ],
  })
  const shortcut = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘,' : 'Ctrl+,'
  const dirty = settingsChanged(settings, saved)

  function updateDraft(patch: Partial<Settings>) {
    setDraft((current) => clampDraft({ ...(current ?? saved!), ...patch }))
  }

  function saveDraft() {
    if (!settings) return
    const next = clampDraft({
      ...settings,
      businessName: settings.businessName.trim(),
      reviewCadence: settings.reviewCadence.trim() || 'Weekly',
    })
    setDraft(next)
    actions.saveSettings({
      hourlyRate: next.hourlyRate,
      costRate: next.costRate,
      discountPercent: next.discountPercent,
      contingencyPercent: next.contingencyPercent,
      depositPercent: next.depositPercent,
      sprintWeeks: next.sprintWeeks,
      reviewCadence: next.reviewCadence,
      warrantyDays: next.warrantyDays,
      currency: next.currency,
      businessName: next.businessName,
      logoDataUrl: next.logoDataUrl,
      logoWidth: next.logoWidth,
      logoHeight: next.logoHeight,
      theme: next.theme,
      workdayHours: next.workdayHours,
      workdays: next.workdays,
    })
    setConfirmingSave(false)
  }

  return (
    <div className="workspace-scroll">
      <div className="settings">
        <button type="button" className="text-btn" onClick={() => setView('workspace')}>
          Back to projects
        </button>
        <p className="kicker">Settings · Version {APP_VERSION}</p>
        <div className="settings-toolbar">
          <div className="view-tabs" role="tablist" aria-label="Settings pages">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'company'}
              className={tab === 'company' ? 'view-tab selected' : 'view-tab'}
              onClick={() => setTab('company')}
            >
              Company info
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'user'}
              className={tab === 'user' ? 'view-tab selected' : 'view-tab'}
              onClick={() => setTab('user')}
            >
              User info
            </button>
          </div>
          <button type="button" className="btn-primary" disabled={!dirty} onClick={() => setConfirmingSave(true)}>
            Save
          </button>
        </div>

        {tab === 'company' ? (
          <>
            <h2>The business on every estimate.</h2>
            <p className="settings-lead">
              The name, logo, and billing rate go out with the client quote. The internal cost rate stays on this
              screen.
            </p>
            <div className="stack settings-fields">
              <label className="field">
                <span>Freelance business name</span>
                <input
                  value={settings.businessName}
                  aria-label="Freelance business name"
                  placeholder="Your business"
                  onChange={(event) => updateDraft({ businessName: event.target.value })}
                  onBlur={(event) => updateDraft({ businessName: event.target.value.trim() })}
                />
              </label>
              <LogoField
                logoDataUrl={settings.logoDataUrl}
                onLogo={(logo) =>
                  updateDraft(
                    logo
                      ? { logoDataUrl: logo.dataUrl, logoWidth: logo.width, logoHeight: logo.height }
                      : { logoDataUrl: '', logoWidth: 0, logoHeight: 0 },
                  )
                }
              />
              <label className="field">
                <span>Currency</span>
                <select
                  aria-label="Currency"
                  value={settings.currency}
                  onChange={(event) => updateDraft({ currency: event.target.value as CurrencyCode })}
                >
                  {CURRENCIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Internal billing rate</span>
                <div className="affix">
                  <span>{currencySymbol(settings.currency)}</span>
                  <DecimalInput
                    ariaLabel="Internal billing rate"
                    value={settings.hourlyRate}
                    max={1_000_000}
                    emptyBlur="revert"
                    onCommit={(hourlyRate) => updateDraft({ hourlyRate })}
                  />
                </div>
              </label>
              <label className="field">
                <span>Internal cost rate</span>
                <div className="affix">
                  <span>{currencySymbol(settings.currency)}</span>
                  <DecimalInput
                    ariaLabel="Internal cost rate"
                    value={settings.costRate}
                    max={1_000_000}
                    emptyBlur="zero"
                    onCommit={(costRate) => updateDraft({ costRate })}
                  />
                </div>
              </label>
              <label className="field">
                <span>Default contingency</span>
                <div className="affix suffix">
                  <DecimalInput
                    ariaLabel="Default contingency percent"
                    value={settings.contingencyPercent}
                    max={500}
                    emptyBlur="revert"
                    onCommit={(contingencyPercent) => updateDraft({ contingencyPercent })}
                  />
                  <span>%</span>
                </div>
              </label>
              <label className="field">
                <span>Initial deposit</span>
                <div className="affix suffix">
                  <DecimalInput
                    ariaLabel="Initial deposit percent"
                    value={settings.depositPercent}
                    max={100}
                    emptyBlur="revert"
                    onCommit={(depositPercent) => updateDraft({ depositPercent })}
                  />
                  <span>%</span>
                </div>
              </label>
              <div className="example">
                {example.ok && settings.hourlyRate > 0 ? (
                  <p>
                    20 development hours on a standard project is about{' '}
                    <strong>{formatHours(example.totalHours)} hours</strong> and{' '}
                    <strong>{formatMoney(roundDisplayed(example.calculated), settings.currency)}</strong> after a{' '}
                    {formatPlainNumber(settings.contingencyPercent)}% contingency.
                  </p>
                ) : (
                  <p>Set a billing rate above zero so estimates have a price.</p>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <h2>How you work.</h2>
            <p className="settings-lead">
              Hours and days off set the calendar and the quoted finish date. The color scheme and database stay on
              this computer.
            </p>
            <div className="stack settings-fields">
              <WorkWeekFields
                workdayHours={settings.workdayHours}
                workdays={settings.workdays}
                onHours={(workdayHours) => updateDraft({ workdayHours })}
                onDays={(workdays) => updateDraft({ workdays })}
              />
              <label className="field">
                <span>Development sprint</span>
                <div className="affix suffix">
                  <DecimalInput
                    ariaLabel="Sprint length in weeks"
                    value={settings.sprintWeeks}
                    min={1}
                    max={52}
                    emptyBlur="revert"
                    onCommit={(sprintWeeks) => updateDraft({ sprintWeeks })}
                  />
                  <span>weeks</span>
                </div>
              </label>
              <label className="field">
                <span>Client progress review</span>
                <input
                  aria-label="Client progress review"
                  value={settings.reviewCadence}
                  onChange={(event) => updateDraft({ reviewCadence: event.target.value })}
                  onBlur={(event) => updateDraft({ reviewCadence: event.target.value.trim() || 'Weekly' })}
                />
              </label>
              <label className="field">
                <span>Bug-fix warranty</span>
                <div className="affix suffix">
                  <DecimalInput
                    ariaLabel="Bug-fix warranty in days"
                    value={settings.warrantyDays}
                    max={365}
                    emptyBlur="revert"
                    onCommit={(warrantyDays) => updateDraft({ warrantyDays })}
                  />
                  <span>days</span>
                </div>
              </label>
            </div>

            <section className="settings-section">
              <p className="kicker">Appearance</p>
              <h3>Color scheme</h3>
              <div className="theme-picker" role="radiogroup" aria-label="Color scheme">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.theme === theme.id}
                    className={settings.theme === theme.id ? 'theme-option selected' : 'theme-option'}
                    onClick={() => updateDraft({ theme: theme.id })}
                  >
                    <span className={`swatch swatch-${theme.id}`} aria-hidden="true">
                      <span className="swatch-side" />
                      <span className="swatch-main" />
                    </span>
                    <span className="theme-label">{theme.label}</span>
                    <span className="theme-blurb">{theme.blurb}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="settings-section database-block">
              <p className="kicker">Database</p>
              <h3>SQLite, on this computer</h3>
              <p>Client folders and projects are stored in a local SQLite database. Nothing is sent to a server.</p>
              <code className="path">{storage.locationLabel()}</code>
              <div className="database-actions">
                <button type="button" className="btn-secondary" onClick={() => actions.downloadDatabase()}>
                  Download database
                </button>
                <button type="button" className="btn-danger" onClick={() => setConfirming(true)}>
                  Erase all data
                </button>
              </div>
              <p className="hint">Press {shortcut} for settings.</p>
            </section>
          </>
        )}

      </div>

      {confirmingSave && (
        <Dialog title="Are you sure you want to save your changes?" onClose={() => setConfirmingSave(false)}>
          <div className="dialog-actions">
            <button type="button" className="btn-secondary" autoFocus onClick={() => setConfirmingSave(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={saveDraft}>
              Save
            </button>
          </div>
        </Dialog>
      )}

      {confirming && (
        <Dialog title="Erase all data?" onClose={() => setConfirming(false)}>
          <p>This deletes every client, project, and your rate settings from this computer. The removal is permanent.</p>
          <div className="dialog-actions">
            <button type="button" className="btn-secondary" autoFocus onClick={() => setConfirming(false)}>
              Keep data
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                void actions.resetDatabase()
                setConfirming(false)
              }}
            >
              Erase all data
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

function clampDraft(settings: Settings): Settings {
  return {
    ...settings,
    hourlyRate: clampRate(settings.hourlyRate),
    costRate: clampRate(settings.costRate),
    contingencyPercent: clampPercent(settings.contingencyPercent, 500),
    depositPercent: clampPercent(settings.depositPercent, 100),
    sprintWeeks: clampPercent(settings.sprintWeeks, 52),
    warrantyDays: clampPercent(settings.warrantyDays, 365),
    workdayHours: normalizeWorkdayHours(settings.workdayHours),
    workdays: normalizeWorkdays(settings.workdays),
  }
}

function settingsChanged(draft: Settings, saved: Settings): boolean {
  const left = clampDraft(draft)
  const right = clampDraft(saved)
  return (
    left.hourlyRate !== right.hourlyRate ||
    left.costRate !== right.costRate ||
    left.discountPercent !== right.discountPercent ||
    left.contingencyPercent !== right.contingencyPercent ||
    left.depositPercent !== right.depositPercent ||
    left.sprintWeeks !== right.sprintWeeks ||
    left.reviewCadence.trim() !== right.reviewCadence.trim() ||
    left.warrantyDays !== right.warrantyDays ||
    left.currency !== right.currency ||
    left.businessName.trim() !== right.businessName.trim() ||
    left.logoDataUrl !== right.logoDataUrl ||
    left.logoWidth !== right.logoWidth ||
    left.logoHeight !== right.logoHeight ||
    left.theme !== right.theme ||
    left.workdayHours !== right.workdayHours ||
    left.workdays.join(',') !== right.workdays.join(',')
  )
}
