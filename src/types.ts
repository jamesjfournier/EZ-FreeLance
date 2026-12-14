export const APP_NAME = 'EZ FreeLance'
export const APP_VERSION = '1.0'
export const APP_CREDIT = '100% Vibe coded by Jimmy & Cursor AI'

export type CurrencyCode = 'USD' | 'CAD' | 'EUR' | 'GBP' | 'AUD'

export type ThemeId = 'office' | 'paper' | 'night'

export type Settings = {
  hourlyRate: number
  costRate: number
  discountPercent: number
  contingencyPercent: number
  depositPercent: number
  sprintWeeks: number
  reviewCadence: string
  warrantyDays: number
  currency: CurrencyCode
  businessName: string
  logoDataUrl: string
  logoWidth: number
  logoHeight: number
  theme: ThemeId
  onboarded: boolean
  lastProjectId: string | null
  workdayHours: number
  workdays: number[]
}

export type Client = {
  id: string
  name: string
  location: string
  color: string
  createdAt: string
}

export type Complexity = 'simple' | 'standard' | 'complex' | 'custom'

export type Project = {
  id: string
  clientId: string
  name: string
  discountPercent: number
  notes: string
  clientSummary: string
  startDate: string
  complexity: Complexity
  developmentHours: number
  contingencyPercent: number
  additionalExpenses: number
  quoteAmount: number | null
  depositPercent: number
  independent: boolean
  createdAt: string
  updatedAt: string
}

export type Phase = {
  id: string
  projectId: string
  name: string
  sortOrder: number
  allocationPercent: number
  estimatedHours: number
  actualHours: number
}

export type WorkStatus = 'todo' | 'doing' | 'done'

export type LineItem = {
  id: string
  phaseId: string
  description: string
  hours: number
  sortOrder: number
  workNote: string
  workStatus: WorkStatus
  loggedHours: number | null
  slotDate: string | null
  slotMinutes: number | null
}

export type Snapshot = {
  settings: Settings
  clients: Client[]
  projects: Project[]
  phases: Phase[]
  lineItems: LineItem[]
}

export type PhaseKey = 'discovery' | 'design' | 'development' | 'deployment'

export type Allocation = Record<PhaseKey, number>

export const PHASE_BLUEPRINT: {
  key: PhaseKey
  name: string
  blurb: string
  lines: readonly string[]
}[] = [
  {
    key: 'discovery',
    name: 'Discovery & Planning',
    blurb: 'Understand the problem and establish the project requirements.',
    lines: [
      'Client meetings',
      'Existing workflow analysis',
      'Technology and resource assessment',
      'Requirements gathering',
      'Project scope and acceptance criteria',
      'Product backlog creation',
    ],
  },
  {
    key: 'design',
    name: 'Design & Prototyping',
    blurb: 'Determine how the solution will work before committing to full development.',
    lines: [
      'Software architecture',
      'User interface design',
      'Database planning',
      'Integration feasibility',
      'Prototype development',
      'Client feedback and revisions',
    ],
  },
  {
    key: 'development',
    name: 'Development & Iteration',
    blurb: 'Build the solution through incremental development cycles.',
    lines: [
      'Software development',
      'Workflow automation',
      'API integrations',
      'Sprint planning and execution',
      'Functional testing and debugging',
      'Client demonstrations',
      'In-scope feature refinements',
    ],
  },
  {
    key: 'deployment',
    name: 'Validation & Deployment',
    blurb: 'Make sure the solution is reliable, usable, and ready for the business.',
    lines: [
      'Final quality assurance',
      'Security and reliability checks',
      'User acceptance testing',
      'Deployment and configuration',
      'Employee training',
      'Documentation',
      'Project handover',
    ],
  },
]

export const PRESETS: Record<
  Exclude<Complexity, 'custom'>,
  { label: string; detail: string; allocation: Allocation; contingency: number }
> = {
  simple: {
    label: 'Simple automation',
    detail:
      'Document generators, basic scripts, digital forms, small workflow automations, and changes to an existing application.',
    allocation: { discovery: 10, design: 10, development: 60, deployment: 20 },
    contingency: 10,
  },
  standard: {
    label: 'Standard software project',
    detail:
      'Internal business portals, inventory applications, reporting dashboards, and shipping automation.',
    allocation: { discovery: 15, design: 20, development: 45, deployment: 20 },
    contingency: 20,
  },
  complex: {
    label: 'Complex bespoke solution',
    detail:
      'Multi-system integrations, large bespoke applications, legacy systems, and complicated business requirements.',
    allocation: { discovery: 20, design: 25, development: 35, deployment: 20 },
    contingency: 30,
  },
}

/** Quoted development time a new project starts from, so the phase shares have a price. */
export const DEFAULT_DEVELOPMENT_HOURS = 20

export const CONTINGENCY_LEVELS: { percent: number; label: string; when: string }[] = [
  { percent: 5, label: 'Minimal', when: 'Minor changes to familiar software' },
  { percent: 10, label: 'Low', when: 'Clearly defined, familiar projects' },
  { percent: 20, label: 'Moderate', when: 'Standard bespoke software projects' },
  { percent: 30, label: 'High', when: 'Unfamiliar systems or complex integrations' },
  { percent: 40, label: 'Very high', when: 'Legacy systems and significant technical uncertainty' },
]

export const CLIENT_COLORS = ['#d7a15e', '#7f9a72', '#6e8caf', '#c4786a', '#8d7aad', '#4e8d8a']

export const CURRENCIES: { code: CurrencyCode; label: string }[] = [
  { code: 'USD', label: 'USD — US dollar' },
  { code: 'CAD', label: 'CAD — Canadian dollar' },
  { code: 'EUR', label: 'EUR — Euro' },
  { code: 'GBP', label: 'GBP — British pound' },
  { code: 'AUD', label: 'AUD — Australian dollar' },
]

export const THEMES: { id: ThemeId; label: string; blurb: string }[] = [
  { id: 'office', label: 'Office', blurb: 'Warm paper and navy' },
  { id: 'paper', label: 'Paper', blurb: 'White and grey' },
  { id: 'night', label: 'Night', blurb: 'Dark' },
]

export function isCurrencyCode(value: string): value is CurrencyCode {
  return CURRENCIES.some((currency) => currency.code === value)
}

export function isWorkStatus(value: string): value is WorkStatus {
  return value === 'todo' || value === 'doing' || value === 'done'
}

export function isTheme(value: string): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}

export function isComplexity(value: string): value is Complexity {
  return value === 'simple' || value === 'standard' || value === 'complex' || value === 'custom'
}
