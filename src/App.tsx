import { useEffect, useState } from 'react'
import { ClientDialog, Sidebar } from './components/Sidebar'
import { Onboarding } from './components/Onboarding'
import { Workspace } from './components/ProjectScreen'
import { SettingsScreen } from './components/SettingsScreen'
import { storage } from './storage'
import { APP_NAME, APP_VERSION } from './types'
import { StoreProvider, useStore } from './store'

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

function Shell() {
  const store = useStore()
  const [clientDialog, setClientDialog] = useState(false)

  useEffect(() => {
    const theme = store.snap?.settings.theme ?? 'office'
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme === 'night' ? 'dark' : 'light')
  }, [store.snap?.settings.theme])

  useEffect(() => {
    const project = store.snap?.projects.find((item) => item.id === store.snap?.settings.lastProjectId)
    document.title = project ? `${project.name} · ${APP_NAME}` : APP_NAME
  }, [store.snap])

  if (store.error) {
    return (
      <div className="app">
        <Fatal message={store.error} />
      </div>
    )
  }

  if (!store.ready || !store.snap) {
    return (
      <div className="app">
        <Boot />
      </div>
    )
  }

  if (!store.snap.settings.onboarded) {
    return (
      <div className="app">
        <div className="drag-strip" />
        <Onboarding />
      </div>
    )
  }

  return (
    <div className="app">
      <div className="drag-strip" />
      <div className="app-body">
        <Sidebar onNewClient={() => setClientDialog(true)} />
        <main className="workspace">
          {store.view === 'settings' ? <SettingsScreen /> : <Workspace onNewClient={() => setClientDialog(true)} />}
        </main>
      </div>
      {clientDialog && <ClientDialog onClose={() => setClientDialog(false)} />}
    </div>
  )
}

function Boot() {
  return (
    <div className="boot">
      <div className="boot-inner">
        <p className="kicker">Version {APP_VERSION}</p>
        <h1 className="brand-name">
          <span>EZ</span>
          <span>FreeLance</span>
        </h1>
        <p>Opening your projects…</p>
      </div>
    </div>
  )
}

function Fatal({ message }: { message: string }) {
  return (
    <div className="fatal">
      <div className="fatal-inner">
        <p className="kicker">{APP_NAME} · Version {APP_VERSION}</p>
        <h1>The database didn’t open.</h1>
        <p>{message}</p>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            storage.clear()
            window.location.reload()
          }}
        >
          Start with an empty database
        </button>
      </div>
    </div>
  )
}
