import { useState, type FormEvent } from 'react'
import { priceProject, roundDisplayed } from '../calc'
import { currencySymbol, formatHours, formatMoney } from '../format'
import type { PreparedLogo } from '../logo'
import { APP_VERSION, PRESETS } from '../types'
import { LogoField } from './LogoField'
import { useStore } from '../store'

export function Onboarding() {
  const { actions } = useStore()
  const [step, setStep] = useState<1 | 2>(1)
  const [businessName, setBusinessName] = useState('')
  const [logo, setLogo] = useState<PreparedLogo | null>(null)
  const [rate, setRate] = useState('')
  const [error, setError] = useState('')

  const rateNumber = Number(rate)
  const rateOk = rate.trim() !== '' && Number.isFinite(rateNumber) && rateNumber > 0 && rateNumber <= 1_000_000
  const example = rateOk
    ? priceProject({
        hourlyRate: rateNumber,
        costRate: 0,
        developmentHours: 20,
        contingencyPercent: 20,
        additionalExpenses: 0,
        depositPercent: 50,
        quoteAmount: null,
        independent: false,
        phases: [
          { percent: PRESETS.standard.allocation.discovery, estimatedHours: 0, actualHours: 0 },
          { percent: PRESETS.standard.allocation.design, estimatedHours: 0, actualHours: 0 },
          { percent: PRESETS.standard.allocation.development, estimatedHours: 0, actualHours: 0 },
          { percent: PRESETS.standard.allocation.deployment, estimatedHours: 0, actualHours: 0 },
        ],
      })
    : null

  function continueFromName() {
    if (!businessName.trim()) {
      setError('Enter your freelance business name.')
      return
    }
    setError('')
    setStep(2)
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (step === 1) {
      continueFromName()
      return
    }
    if (!rateOk) {
      setError('Enter an hourly rate above zero.')
      return
    }
    actions.completeOnboarding({
      hourlyRate: rateNumber,
      businessName: businessName.trim(),
      logoDataUrl: logo?.dataUrl ?? '',
      logoWidth: logo?.width ?? 0,
      logoHeight: logo?.height ?? 0,
    })
  }

  return (
    <section className="onboarding">
      <div className="onboarding-brand">
        <div>
          <p className="kicker">Version {APP_VERSION}</p>
          <h1 className="brand-name">
            <span>EZ</span>
            <span>FreeLance</span>
          </h1>
          {logo && (
            <div className="brand-logo-plate">
              <img className="brand-logo" src={logo.dataUrl} alt="" />
            </div>
          )}
        </div>
        <p className="onboarding-copy">
          Your business name, and a logo if you have one. After that, create a client folder and plan the first project.
        </p>
      </div>
      <div className="onboarding-form">
        <form className="stack" onSubmit={onSubmit}>
          <p className="wizard-progress" aria-live="polite">
            <span className={step === 1 ? 'current' : ''}>1 Business</span>
            <span className={step === 2 ? 'current' : ''}>2 Rate</span>
          </p>
          {step === 1 ? (
            <>
              <div>
                <p className="kicker">Setup</p>
                <h2>What is your freelance business called?</h2>
              </div>
              <label className="field">
                <span>Freelance business name</span>
                <input
                  autoFocus
                  value={businessName}
                  placeholder="Shed Studio"
                  aria-label="Freelance business name"
                  onChange={(event) => {
                    setBusinessName(event.target.value)
                    setError('')
                  }}
                />
              </label>
              <LogoField logoDataUrl={logo?.dataUrl ?? ''} onLogo={setLogo} />
              {error && <p className="field-error">{error}</p>}
              <div className="wizard-actions">
                <button type="submit" className="btn-primary">
                  Continue
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="kicker">Setup</p>
                <h2>What do you charge per hour?</h2>
              </div>
              <label className="field">
                <span>Hourly rate</span>
                <div className="affix">
                  <span>{currencySymbol('USD')}</span>
                  <input
                    autoFocus
                    inputMode="decimal"
                    placeholder="150"
                    aria-label="Hourly rate"
                    value={rate}
                    onChange={(event) => {
                      const next = event.target.value
                      if (next && !/^\d*\.?\d*$/.test(next)) return
                      setRate(next)
                      setError('')
                    }}
                  />
                </div>
              </label>
              <div className="example">
                {example?.ok ? (
                  <p>
                    20 development hours prices at <strong>{formatMoney(roundDisplayed(example.calculated), 'USD')}</strong>{' '}
                    after a 20% contingency, about {formatHours(example.totalHours)} hours. Currency and the phase split
                    can be changed in Settings.
                  </p>
                ) : (
                  <p>Enter a rate to preview 20 development hours on a standard project.</p>
                )}
              </div>
              {error && <p className="field-error">{error}</p>}
              <div className="wizard-actions">
                <button type="submit" className="btn-primary">
                  Start planning
                </button>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    setError('')
                    setStep(1)
                  }}
                >
                  Back
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </section>
  )
}
