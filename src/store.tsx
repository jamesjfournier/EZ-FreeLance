import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { clampHours, clampMoney, clampPercent, clampRate } from './calc'
import { normalizeWorkdayHours, normalizeWorkdays } from './schedule'
import { AppDatabase } from './db'
import { storage } from './storage'
import type { Complexity, Settings, Snapshot, WorkStatus } from './types'

type SaveState = 'saved' | 'error'
type View = 'workspace' | 'settings'

type Store = {
  ready: boolean
  error: string | null
  saveState: SaveState
  saveError: string | null
  snap: Snapshot | null
  view: View
  setView: (view: View) => void
  focusTitleFor: string | null
  clearTitleFocus: () => void
  actions: {
    completeOnboarding: (input: {
      hourlyRate: number
      businessName: string
      logoDataUrl?: string
      logoWidth?: number
      logoHeight?: number
    }) => void
    saveSettings: (patch: Partial<Settings>) => void
    createClient: (name: string, location: string) => void
    updateClient: (id: string, patch: { name?: string; location?: string }) => void
    deleteClient: (id: string) => void
    createProject: (clientId: string) => void
    updateProject: (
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
    ) => void
    applyPreset: (id: string, complexity: Exclude<Complexity, 'custom'>) => void
    updatePhase: (
      id: string,
      patch: { allocationPercent?: number; estimatedHours?: number; actualHours?: number },
    ) => void
    deleteProject: (id: string) => void
    duplicateProject: (id: string) => void
    selectProject: (id: string) => void
    renamePhase: (id: string, name: string) => void
    addLineItem: (phaseId: string) => string | null
    updateLineItem: (
      id: string,
      patch: {
        description?: string
        hours?: number
        workNote?: string
        workStatus?: WorkStatus
        loggedHours?: number | null
        slotDate?: string | null
        slotMinutes?: number | null
      },
    ) => void
    deleteLineItem: (id: string) => void
    downloadDatabase: () => void
    resetDatabase: () => Promise<void>
  }
}

const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const value = useContext(StoreContext)
  if (!value) throw new Error('Store missing')
  return value
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const dbRef = useRef<AppDatabase | null>(null)
  const dirtyRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const saveStateRef = useRef<SaveState>('saved')
  const flushRef = useRef<() => void>(() => {})
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [view, setView] = useState<View>('workspace')
  const [focusTitleFor, setFocusTitleFor] = useState<string | null>(null)

  function markSave(next: SaveState, message: string | null = null) {
    const unchanged = saveStateRef.current === next && (next === 'saved' || message === saveError)
    saveStateRef.current = next
    if (unchanged && next === 'saved') return
    setSaveState(next)
    setSaveError(message)
  }

  function flush() {
    const database = dbRef.current
    if (!database || !dirtyRef.current) return
    dirtyRef.current = false
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    try {
      storage.save(database.export())
      markSave('saved')
    } catch (caught) {
      dirtyRef.current = true
      markSave('error', caught instanceof Error ? caught.message : 'Could not save.')
    }
  }

  flushRef.current = flush

  function persistSoon() {
    dirtyRef.current = true
    if (timerRef.current != null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => flushRef.current(), 180)
  }

  function commit(run: (database: AppDatabase) => void) {
    const database = dbRef.current
    if (!database) return
    run(database)
    setSnap(database.snapshot())
    persistSoon()
  }

  useEffect(() => {
    document.body.classList.toggle('platform-mac', window.desktop?.platform === 'darwin')
    let alive = true
    let database: AppDatabase | null = null

    AppDatabase.open(safeLoad())
      .then((opened) => {
        if (!alive) {
          opened.close()
          return
        }
        const initial = opened.snapshot()
        if (
          initial.settings.lastProjectId &&
          !initial.projects.some((project) => project.id === initial.settings.lastProjectId)
        ) {
          opened.saveSettings({ lastProjectId: null })
          dirtyRef.current = true
        }
        database = opened
        dbRef.current = opened
        setSnap(opened.snapshot())
        setReady(true)
        if (dirtyRef.current) flushRef.current()
      })
      .catch((caught: unknown) => {
        if (!alive) return
        setError(caught instanceof Error ? caught.message : 'Could not open the local database.')
      })

    const onLeave = () => flushRef.current()
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushRef.current()
    }
    window.addEventListener('beforeunload', onLeave)
    window.addEventListener('pagehide', onLeave)
    document.addEventListener('visibilitychange', onHide)
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === ',') {
        event.preventDefault()
        setView((current) => (current === 'settings' ? 'workspace' : 'settings'))
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        flushRef.current()
      }
    }
    window.addEventListener('keydown', onKey)

    return () => {
      alive = false
      window.removeEventListener('beforeunload', onLeave)
      window.removeEventListener('pagehide', onLeave)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('keydown', onKey)
      flushRef.current()
      database?.close()
      if (dbRef.current === database) dbRef.current = null
    }
  }, [])

  const actions: Store['actions'] = {
    completeOnboarding(input) {
      commit((database) => {
        database.saveSettings({
          hourlyRate: clampRate(input.hourlyRate),
          businessName: input.businessName.trim(),
          logoDataUrl: input.logoDataUrl ?? '',
          logoWidth: input.logoWidth ?? 0,
          logoHeight: input.logoHeight ?? 0,
          onboarded: true,
        })
      })
      setView('workspace')
    },
    saveSettings(patch) {
      commit((database) => {
        const next = { ...patch }
        if (next.hourlyRate != null) next.hourlyRate = clampRate(next.hourlyRate)
        if (next.costRate != null) next.costRate = clampRate(next.costRate)
        if (next.contingencyPercent != null) next.contingencyPercent = clampPercent(next.contingencyPercent, 500)
        if (next.depositPercent != null) next.depositPercent = clampPercent(next.depositPercent, 100)
        if (next.sprintWeeks != null) next.sprintWeeks = clampPercent(next.sprintWeeks, 52)
        if (next.warrantyDays != null) next.warrantyDays = clampPercent(next.warrantyDays, 365)
        if (next.workdayHours != null) next.workdayHours = normalizeWorkdayHours(next.workdayHours)
        if (next.workdays != null) next.workdays = normalizeWorkdays(next.workdays)
        database.saveSettings(next)
      })
    },
    createClient(name, location) {
      commit((database) => database.createClient(name, location))
    },
    updateClient(id, patch) {
      commit((database) => database.updateClient(id, patch))
    },
    deleteClient(id) {
      commit((database) => database.deleteClient(id))
      setView('workspace')
    },
    createProject(clientId) {
      const database = dbRef.current
      if (!database) return
      const id = database.createProject(clientId)
      setSnap(database.snapshot())
      persistSoon()
      setFocusTitleFor(id)
      setView('workspace')
    },
    updateProject(id, patch) {
      commit((database) => {
        const next = { ...patch }
        if (next.developmentHours != null) next.developmentHours = clampHours(next.developmentHours)
        if (next.contingencyPercent != null) next.contingencyPercent = clampPercent(next.contingencyPercent, 500)
        if (next.additionalExpenses != null) next.additionalExpenses = clampMoney(next.additionalExpenses)
        if (next.quoteAmount != null) next.quoteAmount = clampMoney(next.quoteAmount)
        if (next.depositPercent != null) next.depositPercent = clampPercent(next.depositPercent, 100)
        database.updateProject(id, next)
      })
    },
    applyPreset(id, complexity) {
      commit((database) => database.applyPreset(id, complexity))
    },
    updatePhase(id, patch) {
      commit((database) => {
        const next = { ...patch }
        if (next.allocationPercent != null) next.allocationPercent = clampPercent(next.allocationPercent, 100)
        if (next.estimatedHours != null) next.estimatedHours = clampHours(next.estimatedHours)
        if (next.actualHours != null) next.actualHours = clampHours(next.actualHours)
        database.updatePhase(id, next)
      })
    },
    deleteProject(id) {
      commit((database) => database.deleteProject(id))
      setView('workspace')
    },
    duplicateProject(id) {
      const database = dbRef.current
      if (!database) return
      const copyId = database.duplicateProject(id)
      setSnap(database.snapshot())
      persistSoon()
      if (copyId) setFocusTitleFor(copyId)
      setView('workspace')
    },
    selectProject(id) {
      commit((database) => database.selectProject(id))
      setView('workspace')
    },
    renamePhase(id, name) {
      commit((database) => database.renamePhase(id, name))
    },
    addLineItem(phaseId) {
      const database = dbRef.current
      if (!database) return null
      const id = database.addLineItem(phaseId)
      setSnap(database.snapshot())
      persistSoon()
      return id
    },
    updateLineItem(id, patch) {
      commit((database) => {
        const next = { ...patch }
        if (next.hours != null) next.hours = clampHours(next.hours)
        if (next.loggedHours != null) next.loggedHours = clampHours(next.loggedHours)
        if (next.slotMinutes != null) next.slotMinutes = Math.round(next.slotMinutes / 15) * 15
        database.updateLineItem(id, next)
      })
    },
    deleteLineItem(id) {
      commit((database) => database.deleteLineItem(id))
    },
    downloadDatabase() {
      const database = dbRef.current
      if (!database) return
      const bytes = database.export()
      const blob = new Blob([Uint8Array.from(bytes)], { type: 'application/vnd.sqlite3' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'freelance-pricing-tool.sqlite'
      link.click()
      URL.revokeObjectURL(url)
    },
    async resetDatabase() {
      dbRef.current?.close()
      storage.clear()
      const opened = await AppDatabase.open(null)
      dbRef.current = opened
      storage.save(opened.export())
      dirtyRef.current = false
      setSnap(opened.snapshot())
      setView('workspace')
      setFocusTitleFor(null)
      markSave('saved')
    },
  }

  const value: Store = {
    ready,
    error,
    saveState,
    saveError,
    snap,
    view,
    setView,
    focusTitleFor,
    clearTitleFocus: () => setFocusTitleFor(null),
    actions,
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

function safeLoad(): Uint8Array | null {
  try {
    return storage.load()
  } catch {
    return null
  }
}
