import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import browserWasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'
import { assertPricingMath } from './calc'
import { assertSchedule, normalizeWorkdayHours, normalizeWorkdays } from './schedule'
import {
  CLIENT_COLORS,
  DEFAULT_DEVELOPMENT_HOURS,
  PHASE_BLUEPRINT,
  PRESETS,
  type Client,
  type Complexity,
  isWorkStatus,
  type LineItem,
  type WorkStatus,
  type Phase,
  type Project,
  type Settings,
  type Snapshot,
  isComplexity,
  isCurrencyCode,
  isTheme,
} from './types'

type SqlParam = string | number | null

interface Statement {
  bind(values?: SqlParam[]): boolean
  step(): boolean
  getAsObject(): Record<string, SqlParam | Uint8Array>
  free(): void
}

interface SqlDatabase {
  run(sql: string, params?: SqlParam[]): SqlDatabase
  exec(sql: string): void
  prepare(sql: string): Statement
  export(): Uint8Array
  close(): void
}

type SqlModule = {
  Database: new (data?: ArrayLike<number> | null) => SqlDatabase
}

let sqlModulePromise: Promise<SqlModule> | null = null

function loadSql(): Promise<SqlModule> {
  if (!sqlModulePromise) {
    sqlModulePromise = initSqlJs({
      locateFile: (file: string) => (file.includes('browser') ? browserWasmUrl : wasmUrl),
    }) as Promise<SqlModule>
  }
  return sqlModulePromise
}

function queryAll(db: SqlDatabase, sql: string, params: SqlParam[] = []): Record<string, SqlParam | Uint8Array>[] {
  const statement = db.prepare(sql)
  try {
    if (params.length) statement.bind(params)
    const rows: Record<string, SqlParam | Uint8Array>[] = []
    while (statement.step()) rows.push(statement.getAsObject())
    return rows
  } finally {
    statement.free()
  }
}

function execute(db: SqlDatabase, sql: string, params: SqlParam[] = []) {
  if (params.length) db.run(sql, params)
  else db.run(sql)
}

function transaction(db: SqlDatabase, run: () => void) {
  db.run('BEGIN')
  try {
    run()
    db.run('COMMIT')
  } catch (error) {
    try {
      db.run('ROLLBACK')
    } catch {
      /* The transaction may already be closed. */
    }
    throw error
  }
}

function num(value: SqlParam | Uint8Array | undefined): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function readLoggedHours(value: SqlParam | Uint8Array | undefined): number | null {
  if (value == null || value instanceof Uint8Array || value === '') return null
  const hours = Number(value)
  return Number.isFinite(hours) ? hours : null
}

function readSlot(date: SqlParam | Uint8Array | undefined, minutes: SqlParam | Uint8Array | undefined): {
  slotDate: string | null
  slotMinutes: number | null
} {
  const slotDate = text(date)
  const slotMinutes = readLoggedHours(minutes)
  if (!slotDate || slotMinutes == null) return { slotDate: null, slotMinutes: null }
  return { slotDate, slotMinutes }
}

function readWorkStatus(value: SqlParam | Uint8Array | undefined): WorkStatus {
  const status = text(value)
  return isWorkStatus(status) ? status : 'todo'
}

function readComplexity(value: SqlParam | Uint8Array | undefined): Complexity {
  const complexity = text(value)
  return isComplexity(complexity) ? complexity : 'standard'
}

function text(value: SqlParam | Uint8Array | undefined): string {
  if (value == null || value instanceof Uint8Array) return ''
  return String(value)
}

function migrate(db: SqlDatabase) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      hourly_rate REAL NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 25,
      currency TEXT NOT NULL DEFAULT 'USD',
      business_name TEXT NOT NULL DEFAULT '',
      onboarded INTEGER NOT NULL DEFAULT 0,
      last_project_id TEXT
    );
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      name TEXT NOT NULL,
      discount_percent REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS phases (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS line_items (
      id TEXT PRIMARY KEY,
      phase_id TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      hours REAL NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_projects_client ON projects(client_id);
    CREATE INDEX IF NOT EXISTS idx_phases_project ON phases(project_id);
    CREATE INDEX IF NOT EXISTS idx_lines_phase ON line_items(phase_id);
  `)
  ensureColumn(db, 'settings', 'theme', `TEXT NOT NULL DEFAULT 'office'`)
  ensureColumn(db, 'settings', 'cost_rate', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'settings', 'contingency_percent', 'REAL NOT NULL DEFAULT 20')
  ensureColumn(db, 'settings', 'deposit_percent', 'REAL NOT NULL DEFAULT 50')
  ensureColumn(db, 'settings', 'sprint_weeks', 'REAL NOT NULL DEFAULT 1')
  ensureColumn(db, 'settings', 'review_cadence', `TEXT NOT NULL DEFAULT 'Weekly'`)
  ensureColumn(db, 'settings', 'warranty_days', 'REAL NOT NULL DEFAULT 30')
  ensureColumn(db, 'settings', 'logo_data', `TEXT NOT NULL DEFAULT ''`)
  ensureColumn(db, 'settings', 'logo_width', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'settings', 'logo_height', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'settings', 'workday_hours', 'REAL NOT NULL DEFAULT 8')
  ensureColumn(db, 'settings', 'workdays', `TEXT NOT NULL DEFAULT '1,2,3,4,5'`)
  ensureColumn(db, 'projects', 'complexity', `TEXT NOT NULL DEFAULT 'standard'`)
  ensureColumn(db, 'projects', 'development_hours', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'projects', 'contingency_percent', 'REAL NOT NULL DEFAULT 20')
  ensureColumn(db, 'projects', 'additional_expenses', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'projects', 'quote_amount', 'REAL')
  ensureColumn(db, 'projects', 'deposit_percent', 'REAL NOT NULL DEFAULT 50')
  ensureColumn(db, 'projects', 'independent', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn(db, 'projects', 'client_summary', `TEXT NOT NULL DEFAULT ''`)
  ensureColumn(db, 'projects', 'start_date', `TEXT NOT NULL DEFAULT ''`)
  ensureColumn(db, 'phases', 'allocation_percent', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'phases', 'estimated_hours', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'phases', 'actual_hours', 'REAL NOT NULL DEFAULT 0')
  ensureColumn(db, 'line_items', 'work_note', `TEXT NOT NULL DEFAULT ''`)
  ensureColumn(db, 'line_items', 'work_status', `TEXT NOT NULL DEFAULT 'todo'`)
  ensureColumn(db, 'line_items', 'logged_hours', 'REAL')
  ensureColumn(db, 'line_items', 'slot_date', 'TEXT')
  ensureColumn(db, 'line_items', 'slot_minutes', 'REAL')
  backfillLegacyHours(db)
  execute(
    db,
    `INSERT OR IGNORE INTO settings (id, hourly_rate, discount_percent, currency, business_name, onboarded)
     VALUES (1, 0, 25, 'USD', '', 0)`,
  )
}

function ensureColumn(db: SqlDatabase, table: string, column: string, definition: string) {
  const columns = queryAll(db, `PRAGMA table_info(${table})`)
  if (columns.some((row) => text(row.name) === column)) return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}

function backfillLegacyHours(db: SqlDatabase) {
  const projects = queryAll(db, 'SELECT id, development_hours, independent FROM projects')
  const standard = [15, 20, 45, 20]
  for (const project of projects) {
    const phases = queryAll(db, 'SELECT id, sort_order, allocation_percent, estimated_hours FROM phases WHERE project_id = ? ORDER BY sort_order ASC', [
      text(project.id),
    ])
    phases.forEach((phase, index) => {
      if (num(phase.allocation_percent) === 0) {
        execute(db, 'UPDATE phases SET allocation_percent = ? WHERE id = ?', [standard[index] ?? 0, text(phase.id)])
      }
    })
    if (num(project.development_hours) !== 0 || num(project.independent) === 1) continue
    const lineHours = phases.map((phase) =>
      num(
        queryAll(db, 'SELECT COALESCE(SUM(hours), 0) AS hours FROM line_items WHERE phase_id = ?', [text(phase.id)])[0]
          ?.hours,
      ),
    )
    if (lineHours.every((hours) => hours === 0)) continue
    if (phases.some((phase) => num(phase.estimated_hours) !== 0)) continue
    phases.forEach((phase, index) => {
      execute(db, 'UPDATE phases SET estimated_hours = ? WHERE id = ?', [lineHours[index] ?? 0, text(phase.id)])
      execute(db, 'UPDATE line_items SET hours = 0 WHERE phase_id = ?', [text(phase.id)])
    })
    execute(db, `UPDATE projects SET independent = 1, contingency_percent = 0, complexity = 'custom' WHERE id = ?`, [
      text(project.id),
    ])
  }
  execute(
    db,
    `UPDATE projects SET complexity = 'custom' WHERE independent = 1 AND development_hours = 0 AND complexity != 'custom'`,
  )
}

function readSettings(db: SqlDatabase): Settings {
  const row = queryAll(db, 'SELECT * FROM settings WHERE id = 1')[0]
  const currency = text(row?.currency)
  const theme = text(row?.theme)
  return {
    hourlyRate: num(row?.hourly_rate),
    costRate: num(row?.cost_rate),
    discountPercent: num(row?.discount_percent),
    contingencyPercent: row?.contingency_percent == null ? 20 : num(row.contingency_percent),
    depositPercent: row?.deposit_percent == null ? 50 : num(row.deposit_percent),
    sprintWeeks: row?.sprint_weeks == null ? 1 : num(row.sprint_weeks),
    reviewCadence: text(row?.review_cadence) || 'Weekly',
    warrantyDays: row?.warranty_days == null ? 30 : num(row.warranty_days),
    currency: isCurrencyCode(currency) ? currency : 'USD',
    businessName: text(row?.business_name),
    logoDataUrl: text(row?.logo_data),
    logoWidth: num(row?.logo_width),
    logoHeight: num(row?.logo_height),
    theme: isTheme(theme) ? theme : 'office',
    onboarded: num(row?.onboarded) === 1,
    lastProjectId: row?.last_project_id == null ? null : text(row.last_project_id),
    workdayHours: normalizeWorkdayHours(row?.workday_hours == null ? 8 : num(row.workday_hours)),
    workdays: normalizeWorkdays(
      text(row?.workdays)
        ? text(row?.workdays)
            .split(',')
            .map((day) => Number(day))
        : [1, 2, 3, 4, 5],
    ),
  }
}

function writeSettings(db: SqlDatabase, settings: Settings) {
  execute(
    db,
    `UPDATE settings
     SET hourly_rate = ?, cost_rate = ?, discount_percent = ?, contingency_percent = ?, deposit_percent = ?,
         sprint_weeks = ?, review_cadence = ?, warranty_days = ?, currency = ?, business_name = ?,
         logo_data = ?, logo_width = ?, logo_height = ?,
         onboarded = ?, last_project_id = ?, theme = ?,
         workday_hours = ?, workdays = ?
     WHERE id = 1`,
    [
      settings.hourlyRate,
      settings.costRate,
      settings.discountPercent,
      settings.contingencyPercent,
      settings.depositPercent,
      settings.sprintWeeks,
      settings.reviewCadence,
      settings.warrantyDays,
      settings.currency,
      settings.businessName,
      settings.logoDataUrl,
      settings.logoWidth,
      settings.logoHeight,
      settings.onboarded ? 1 : 0,
      settings.lastProjectId,
      settings.theme,
      settings.workdayHours,
      settings.workdays.join(','),
    ],
  )
}

export class AppDatabase {
  private constructor(private db: SqlDatabase) {}

  static async open(bytes: Uint8Array | null): Promise<AppDatabase> {
    assertPricingMath()
    assertSchedule()
    const SQL = await loadSql()
    const db = bytes ? new SQL.Database(bytes) : new SQL.Database()
    migrate(db)
    return new AppDatabase(db)
  }

  export(): Uint8Array {
    return this.db.export()
  }

  close() {
    this.db.close()
  }

  snapshot(): Snapshot {
    const settings = readSettings(this.db)
    const clients = queryAll(this.db, 'SELECT * FROM clients ORDER BY created_at DESC').map(
      (row): Client => ({
        id: text(row.id),
        name: text(row.name),
        location: text(row.location),
        color: text(row.color),
        createdAt: text(row.created_at),
      }),
    )
    const projects = queryAll(this.db, 'SELECT * FROM projects ORDER BY updated_at DESC').map(
      (row): Project => ({
        id: text(row.id),
        clientId: text(row.client_id),
        name: text(row.name),
        discountPercent: num(row.discount_percent),
        notes: text(row.notes),
        clientSummary: text(row.client_summary),
        startDate: text(row.start_date),
        complexity: readComplexity(row.complexity),
        developmentHours: num(row.development_hours),
        contingencyPercent: num(row.contingency_percent),
        additionalExpenses: num(row.additional_expenses),
        quoteAmount: row.quote_amount == null ? null : num(row.quote_amount),
        depositPercent: num(row.deposit_percent),
        independent: num(row.independent) === 1,
        createdAt: text(row.created_at),
        updatedAt: text(row.updated_at),
      }),
    )
    const phases = queryAll(this.db, 'SELECT * FROM phases ORDER BY sort_order ASC').map(
      (row): Phase => ({
        id: text(row.id),
        projectId: text(row.project_id),
        name: text(row.name),
        sortOrder: num(row.sort_order),
        allocationPercent: num(row.allocation_percent),
        estimatedHours: num(row.estimated_hours),
        actualHours: num(row.actual_hours),
      }),
    )
    const lineItems = queryAll(this.db, 'SELECT * FROM line_items ORDER BY sort_order ASC').map(
      (row): LineItem => ({
        id: text(row.id),
        phaseId: text(row.phase_id),
        description: text(row.description),
        hours: num(row.hours),
        sortOrder: num(row.sort_order),
        workNote: text(row.work_note),
        workStatus: readWorkStatus(row.work_status),
        loggedHours: readLoggedHours(row.logged_hours),
        ...readSlot(row.slot_date, row.slot_minutes),
      }),
    )
    return { settings, clients, projects, phases, lineItems }
  }

  saveSettings(patch: Partial<Settings>) {
    const next = { ...readSettings(this.db), ...patch }
    writeSettings(this.db, next)
  }

  createClient(name: string, location: string): string {
    const id = crypto.randomUUID()
    const count = num(queryAll(this.db, 'SELECT COUNT(*) AS count FROM clients')[0]?.count)
    const now = new Date().toISOString()
    execute(this.db, 'INSERT INTO clients (id, name, location, color, created_at) VALUES (?, ?, ?, ?, ?)', [
      id,
      name.trim(),
      location.trim(),
      CLIENT_COLORS[count % CLIENT_COLORS.length],
      now,
    ])
    return id
  }

  updateClient(id: string, patch: { name?: string; location?: string }) {
    const current = queryAll(this.db, 'SELECT name, location FROM clients WHERE id = ?', [id])[0]
    if (!current) return
    const name = patch.name === undefined ? text(current.name) : patch.name.trim()
    const location = patch.location === undefined ? text(current.location) : patch.location
    if (!name) return
    execute(this.db, 'UPDATE clients SET name = ?, location = ? WHERE id = ?', [name, location, id])
  }

  deleteClient(id: string) {
    const settings = readSettings(this.db)
    transaction(this.db, () => {
      execute(
        this.db,
        `DELETE FROM line_items WHERE phase_id IN (
           SELECT id FROM phases WHERE project_id IN (SELECT id FROM projects WHERE client_id = ?)
         )`,
        [id],
      )
      execute(this.db, 'DELETE FROM phases WHERE project_id IN (SELECT id FROM projects WHERE client_id = ?)', [id])
      execute(this.db, 'DELETE FROM projects WHERE client_id = ?', [id])
      execute(this.db, 'DELETE FROM clients WHERE id = ?', [id])
    })
    this.clearMissingSelection(settings.lastProjectId)
  }

  createProject(clientId: string): string {
    const settings = readSettings(this.db)
    const id = crypto.randomUUID()
    const now = new Date().toISOString()
    const preset = PRESETS.standard
    transaction(this.db, () => {
      execute(
        this.db,
        `INSERT INTO projects (
           id, client_id, name, discount_percent, notes, created_at, updated_at,
           complexity, development_hours, contingency_percent, additional_expenses, quote_amount,
           deposit_percent, independent
         ) VALUES (?, ?, ?, ?, '', ?, ?, 'standard', ?, ?, 0, NULL, ?, 0)`,
        [
          id,
          clientId,
          'New project',
          settings.discountPercent,
          now,
          now,
          DEFAULT_DEVELOPMENT_HOURS,
          settings.contingencyPercent,
          settings.depositPercent,
        ],
      )
      PHASE_BLUEPRINT.forEach((phase, index) => {
        const phaseId = crypto.randomUUID()
        execute(
          this.db,
          `INSERT INTO phases (id, project_id, name, sort_order, allocation_percent, estimated_hours, actual_hours)
           VALUES (?, ?, ?, ?, ?, 0, 0)`,
          [phaseId, id, phase.name, index, preset.allocation[phase.key]],
        )
        phase.lines.forEach((description, lineIndex) => {
          execute(
            this.db,
            'INSERT INTO line_items (id, phase_id, description, hours, sort_order) VALUES (?, ?, ?, 0, ?)',
            [crypto.randomUUID(), phaseId, description, lineIndex],
          )
        })
      })
      writeSettings(this.db, { ...settings, lastProjectId: id })
    })
    return id
  }

  updateProject(
    id: string,
    patch: {
      name?: string
      notes?: string
      clientSummary?: string
      startDate?: string
      complexity?: Complexity
      developmentHours?: number
      contingencyPercent?: number
      additionalExpenses?: number
      quoteAmount?: number | null
      depositPercent?: number
      independent?: boolean
    },
  ) {
    const current = queryAll(this.db, 'SELECT * FROM projects WHERE id = ?', [id])[0]
    if (!current) return
    const name = patch.name === undefined ? text(current.name) : patch.name.trim()
    if (!name) return
    const notes = patch.notes === undefined ? text(current.notes) : patch.notes
    const clientSummary = patch.clientSummary === undefined ? text(current.client_summary) : patch.clientSummary
    const startDate = patch.startDate === undefined ? text(current.start_date) : patch.startDate
    const complexity = patch.complexity === undefined ? readComplexity(current.complexity) : patch.complexity
    const developmentHours = patch.developmentHours === undefined ? num(current.development_hours) : patch.developmentHours
    const contingencyPercent =
      patch.contingencyPercent === undefined ? num(current.contingency_percent) : patch.contingencyPercent
    const additionalExpenses =
      patch.additionalExpenses === undefined ? num(current.additional_expenses) : patch.additionalExpenses
    const quoteAmount = patch.quoteAmount === undefined ? (current.quote_amount == null ? null : num(current.quote_amount)) : patch.quoteAmount
    const depositPercent = patch.depositPercent === undefined ? num(current.deposit_percent) : patch.depositPercent
    const independent = patch.independent === undefined ? num(current.independent) === 1 : patch.independent
    execute(
      this.db,
      `UPDATE projects
       SET name = ?, notes = ?, client_summary = ?, start_date = ?, complexity = ?, development_hours = ?,
           contingency_percent = ?, additional_expenses = ?, quote_amount = ?, deposit_percent = ?,
           independent = ?, updated_at = ?
       WHERE id = ?`,
      [
        name,
        notes,
        clientSummary,
        startDate,
        complexity,
        developmentHours,
        contingencyPercent,
        additionalExpenses,
        quoteAmount,
        depositPercent,
        independent ? 1 : 0,
        new Date().toISOString(),
        id,
      ],
    )
  }

  applyPreset(id: string, complexity: Exclude<Complexity, 'custom'>) {
    const project = queryAll(this.db, 'SELECT id FROM projects WHERE id = ?', [id])[0]
    if (!project) return
    const preset = PRESETS[complexity]
    const current = queryAll(this.db, 'SELECT development_hours FROM projects WHERE id = ?', [id])[0]
    let developmentHours = current ? num(current.development_hours) : 0
    transaction(this.db, () => {
      if (developmentHours === 0) {
        const phases = queryAll(
          this.db,
          'SELECT estimated_hours FROM phases WHERE project_id = ? AND sort_order = 2',
          [id],
        )
        developmentHours = num(phases[0]?.estimated_hours)
      }
      this.updateProject(id, {
        complexity,
        contingencyPercent: preset.contingency,
        independent: false,
        developmentHours,
      })
      const phases = queryAll(this.db, 'SELECT id, sort_order FROM phases WHERE project_id = ? ORDER BY sort_order ASC', [id])
      phases.forEach((phase) => {
        const blueprint = PHASE_BLUEPRINT[num(phase.sort_order)]
        if (!blueprint) return
        execute(this.db, 'UPDATE phases SET allocation_percent = ? WHERE id = ?', [
          preset.allocation[blueprint.key],
          text(phase.id),
        ])
      })
    })
  }

  deleteProject(id: string) {
    const settings = readSettings(this.db)
    transaction(this.db, () => {
      execute(this.db, 'DELETE FROM line_items WHERE phase_id IN (SELECT id FROM phases WHERE project_id = ?)', [id])
      execute(this.db, 'DELETE FROM phases WHERE project_id = ?', [id])
      execute(this.db, 'DELETE FROM projects WHERE id = ?', [id])
    })
    this.clearMissingSelection(settings.lastProjectId)
  }

  duplicateProject(id: string): string | null {
    const project = queryAll(this.db, 'SELECT * FROM projects WHERE id = ?', [id])[0]
    if (!project) return null
    const copyId = crypto.randomUUID()
    const now = new Date().toISOString()
    const settings = readSettings(this.db)
    transaction(this.db, () => {
      execute(
        this.db,
        `INSERT INTO projects (
           id, client_id, name, discount_percent, notes, created_at, updated_at,
           complexity, development_hours, contingency_percent, additional_expenses, quote_amount,
           deposit_percent, independent, client_summary, start_date
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          copyId,
          text(project.client_id),
          `Copy of ${text(project.name)}`,
          num(project.discount_percent),
          text(project.notes),
          now,
          now,
          readComplexity(project.complexity),
          num(project.development_hours),
          num(project.contingency_percent),
          num(project.additional_expenses),
          project.quote_amount == null ? null : num(project.quote_amount),
          num(project.deposit_percent),
          num(project.independent),
          text(project.client_summary),
          text(project.start_date),
        ],
      )
      const phases = queryAll(this.db, 'SELECT * FROM phases WHERE project_id = ? ORDER BY sort_order ASC', [id])
      phases.forEach((phase) => {
        const phaseId = crypto.randomUUID()
        execute(
          this.db,
          `INSERT INTO phases (id, project_id, name, sort_order, allocation_percent, estimated_hours, actual_hours)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            phaseId,
            copyId,
            text(phase.name),
            num(phase.sort_order),
            num(phase.allocation_percent),
            num(phase.estimated_hours),
            num(phase.actual_hours),
          ],
        )
        const lines = queryAll(this.db, 'SELECT * FROM line_items WHERE phase_id = ? ORDER BY sort_order ASC', [
          text(phase.id),
        ])
        lines.forEach((line) => {
          execute(
            this.db,
            `INSERT INTO line_items (
               id, phase_id, description, hours, sort_order, work_note, work_status, logged_hours, slot_date, slot_minutes
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              phaseId,
              text(line.description),
              num(line.hours),
              num(line.sort_order),
              text(line.work_note),
              readWorkStatus(line.work_status),
              readLoggedHours(line.logged_hours),
              text(line.slot_date) || null,
              readLoggedHours(line.slot_minutes),
            ],
          )
        })
      })
      writeSettings(this.db, { ...settings, lastProjectId: copyId })
    })
    return copyId
  }

  selectProject(id: string | null) {
    const settings = readSettings(this.db)
    writeSettings(this.db, { ...settings, lastProjectId: id })
  }

  renamePhase(id: string, name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    const phase = queryAll(this.db, 'SELECT project_id FROM phases WHERE id = ?', [id])[0]
    if (!phase) return
    execute(this.db, 'UPDATE phases SET name = ? WHERE id = ?', [trimmed, id])
    this.touchProject(text(phase.project_id))
  }

  updatePhase(
    id: string,
    patch: { allocationPercent?: number; estimatedHours?: number; actualHours?: number },
  ) {
    const phase = queryAll(
      this.db,
      'SELECT project_id, allocation_percent, estimated_hours, actual_hours FROM phases WHERE id = ?',
      [id],
    )[0]
    if (!phase) return
    const allocation = patch.allocationPercent === undefined ? num(phase.allocation_percent) : patch.allocationPercent
    const estimated = patch.estimatedHours === undefined ? num(phase.estimated_hours) : patch.estimatedHours
    const actual = patch.actualHours === undefined ? num(phase.actual_hours) : patch.actualHours
    execute(
      this.db,
      'UPDATE phases SET allocation_percent = ?, estimated_hours = ?, actual_hours = ? WHERE id = ?',
      [allocation, estimated, actual, id],
    )
    if (patch.allocationPercent !== undefined) {
      execute(this.db, `UPDATE projects SET complexity = 'custom' WHERE id = ?`, [text(phase.project_id)])
    }
    this.touchProject(text(phase.project_id))
  }

  addLineItem(phaseId: string): string | null {
    const phase = queryAll(this.db, 'SELECT project_id FROM phases WHERE id = ?', [phaseId])[0]
    if (!phase) return null
    const next = num(
      queryAll(this.db, 'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM line_items WHERE phase_id = ?', [
        phaseId,
      ])[0]?.next,
    )
    const id = crypto.randomUUID()
    execute(this.db, 'INSERT INTO line_items (id, phase_id, description, hours, sort_order) VALUES (?, ?, ?, 0, ?)', [
      id,
      phaseId,
      '',
      next,
    ])
    this.touchProject(text(phase.project_id))
    return id
  }

  updateLineItem(
    id: string,
    patch: {
      description?: string
      hours?: number
      workNote?: string
      workStatus?: LineItem['workStatus']
      loggedHours?: number | null
      slotDate?: string | null
      slotMinutes?: number | null
    },
  ) {
    const current = queryAll(
      this.db,
      'SELECT phase_id, description, hours, work_note, work_status, logged_hours, slot_date, slot_minutes FROM line_items WHERE id = ?',
      [id],
    )[0]
    if (!current) return
    const description = patch.description === undefined ? text(current.description) : patch.description
    const hours = patch.hours === undefined ? num(current.hours) : patch.hours
    const workNote = patch.workNote === undefined ? text(current.work_note) : patch.workNote
    const workStatus = patch.workStatus === undefined ? readWorkStatus(current.work_status) : patch.workStatus
    const loggedHours = patch.loggedHours === undefined ? readLoggedHours(current.logged_hours) : patch.loggedHours
    const slot = readSlot(current.slot_date, current.slot_minutes)
    const slotDate = patch.slotDate === undefined ? slot.slotDate : patch.slotDate
    const slotMinutes = patch.slotMinutes === undefined ? slot.slotMinutes : patch.slotMinutes
    execute(
      this.db,
      `UPDATE line_items
       SET description = ?, hours = ?, work_note = ?, work_status = ?, logged_hours = ?, slot_date = ?, slot_minutes = ?
       WHERE id = ?`,
      [description, hours, workNote, workStatus, loggedHours, slotDate, slotMinutes, id],
    )
    const phase = queryAll(this.db, 'SELECT project_id FROM phases WHERE id = ?', [text(current.phase_id)])[0]
    if (phase) this.touchProject(text(phase.project_id))
  }

  deleteLineItem(id: string) {
    const current = queryAll(this.db, 'SELECT phase_id FROM line_items WHERE id = ?', [id])[0]
    if (!current) return
    execute(this.db, 'DELETE FROM line_items WHERE id = ?', [id])
    const phase = queryAll(this.db, 'SELECT project_id FROM phases WHERE id = ?', [text(current.phase_id)])[0]
    if (phase) this.touchProject(text(phase.project_id))
  }

  private touchProject(projectId: string) {
    execute(this.db, 'UPDATE projects SET updated_at = ? WHERE id = ?', [new Date().toISOString(), projectId])
  }

  private clearMissingSelection(projectId: string | null) {
    if (!projectId) return
    const stillThere = queryAll(this.db, 'SELECT id FROM projects WHERE id = ?', [projectId])
    if (stillThere.length) return
    const settings = readSettings(this.db)
    writeSettings(this.db, { ...settings, lastProjectId: null })
  }
}
