import { useEffect, useState } from 'react'
import { roundDisplayed } from '../calc'
import { priceSnapshot } from '../estimate'
import { formatMoney, formatPlainNumber } from '../format'
import { useStore } from '../store'
import type { Client, Project } from '../types'
import { Dialog } from './Dialog'
import { DraftText } from './Fields'
import { IconChevron, IconPlus, IconSettings, IconTrash } from './icons'

export function Sidebar({ onNewClient }: { onNewClient: () => void }) {
  const store = useStore()
  const { snap, view, setView, saveState, saveError, actions } = store
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!snap?.settings.lastProjectId) return
    const project = snap.projects.find((item) => item.id === snap.settings.lastProjectId)
    if (!project) return
    setCollapsed((current) => {
      if (!current.has(project.clientId)) return current
      const next = new Set(current)
      next.delete(project.clientId)
      return next
    })
  }, [snap])

  if (!snap) return null

  const needle = query.trim().toLowerCase()
  const visible: { client: Client; projects: Project[] }[] = []
  for (const client of snap.clients) {
    const projects = snap.projects.filter((project) => project.clientId === client.id)
    if (!needle) {
      visible.push({ client, projects })
      continue
    }
    const clientHit =
      client.name.toLowerCase().includes(needle) || client.location.toLowerCase().includes(needle)
    const matched = projects.filter((project) => project.name.toLowerCase().includes(needle))
    if (!clientHit && matched.length === 0) continue
    visible.push({ client, projects: clientHit ? projects : matched })
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        {snap.settings.logoDataUrl ? (
          <div className="brand-logo-plate">
            <img className="brand-logo" src={snap.settings.logoDataUrl} alt={snap.settings.businessName || 'Business logo'} />
          </div>
        ) : (
          snap.settings.businessName && <p className="brand-business">{snap.settings.businessName}</p>
        )}
      </div>
      <div className="side-actions">
        <button type="button" className="btn-primary btn-block" onClick={onNewClient}>
          New client folder
        </button>
        {snap.clients.length > 0 && (
          <input
            className="search"
            placeholder="Search clients or projects"
            aria-label="Search clients or projects"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </div>
      <div className="side-scroll">
        {snap.clients.length === 0 && (
          <p className="side-empty">Your client folders will be listed here.</p>
        )}
        {visible.length === 0 && needle && <p className="side-empty">No matches for “{query.trim()}”.</p>}
        {visible.map(({ client, projects }) => (
          <ClientFolder
            key={client.id}
            client={client}
            projects={projects}
            currency={snap.settings.currency}
            expanded={needle.length > 0 || !collapsed.has(client.id)}
            activeProjectId={view === 'workspace' ? snap.settings.lastProjectId : null}
            onToggle={() =>
              setCollapsed((current) => {
                const next = new Set(current)
                if (next.has(client.id)) next.delete(client.id)
                else next.add(client.id)
                return next
              })
            }
            onCreateProject={() => {
              setCollapsed((current) => {
                const next = new Set(current)
                next.delete(client.id)
                return next
              })
              actions.createProject(client.id)
            }}
          />
        ))}
      </div>
      <footer className="side-foot">
        <button
          type="button"
          className={view === 'settings' ? 'settings-btn active' : 'settings-btn'}
          onClick={() => setView(view === 'settings' ? 'workspace' : 'settings')}
        >
          <IconSettings />
          Settings
        </button>
        <p className={saveState === 'error' ? 'save-label error' : 'save-label'} aria-live="polite">
          {saveState === 'error' ? (saveError ?? 'Could not save.') : 'Saved on this computer'}
        </p>
      </footer>
    </aside>
  )
}

function ClientFolder({
  client,
  projects,
  currency,
  expanded,
  activeProjectId,
  onToggle,
  onCreateProject,
}: {
  client: Client
  projects: Project[]
  currency: string
  expanded: boolean
  activeProjectId: string | null
  onToggle: () => void
  onCreateProject: () => void
}) {
  const { actions, snap } = useStore()
  const [confirming, setConfirming] = useState(false)

  return (
    <section className="client">
      <div className="client-head">
        <button
          type="button"
          className={expanded ? 'chevron open' : 'chevron'}
          aria-label={expanded ? `Collapse ${client.name}` : `Expand ${client.name}`}
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <IconChevron />
        </button>
        <span className="dot" style={{ background: client.color }} />
        <div className="client-fields">
          <DraftText
            className="client-name"
            value={client.name}
            ariaLabel="Client name"
            onCommit={(name) => actions.updateClient(client.id, { name })}
          />
          <input
            className="client-location"
            placeholder="Add a location"
            aria-label="Client location"
            value={client.location}
            onChange={(event) => actions.updateClient(client.id, { location: event.target.value })}
          />
        </div>
        <button type="button" className="icon-btn" aria-label={`New project for ${client.name}`} onClick={onCreateProject}>
          <IconPlus />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Delete ${client.name}`}
          onClick={() => setConfirming(true)}
        >
          <IconTrash />
        </button>
      </div>
      {expanded && (
        <div className="project-list">
          {projects.length === 0 && <p className="side-empty tight">No projects yet.</p>}
          {projects.map((project) => {
            const phases = snap?.phases.filter((phase) => phase.projectId === project.id) ?? []
            const priced = snap ? priceSnapshot(project, phases, snap.settings) : null
            const active = project.id === activeProjectId
            const price = priced?.ok ? formatMoney(roundDisplayed(priced.quote), currency) : '—'
            return (
              <button
                key={project.id}
                type="button"
                className={active ? 'project active' : 'project'}
                aria-current={active ? 'page' : undefined}
                title={priced?.ok ? `${formatPlainNumber(roundDisplayed(priced.totalHours))} budgeted hours` : 'Phase split needs to add up to 100%'}
                onClick={() => actions.selectProject(project.id)}
              >
                <span className="project-name">{project.name}</span>
                <span className="project-price">{price}</span>
              </button>
            )
          })}
          <button type="button" className="new-project" onClick={onCreateProject}>
            + New project
          </button>
        </div>
      )}
      {confirming && (
        <Dialog title={`Delete ${client.name}?`} onClose={() => setConfirming(false)}>
          <p>This removes the folder and every project saved inside it. The removal is permanent.</p>
          <div className="dialog-actions">
            <button type="button" className="btn-secondary" autoFocus onClick={() => setConfirming(false)}>
              Keep folder
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                actions.deleteClient(client.id)
                setConfirming(false)
              }}
            >
              Delete folder
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

export function ClientDialog({ onClose }: { onClose: () => void }) {
  const { actions } = useStore()
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [error, setError] = useState('')

  return (
    <Dialog title="New client folder" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) {
            setError('Enter a client name.')
            return
          }
          actions.createClient(name, location)
          onClose()
        }}
      >
        <label className="field">
          <span>Client name</span>
          <input autoFocus value={name} placeholder="Acme Civic" onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          <span>Location</span>
          <input
            value={location}
            placeholder="City or office"
            onChange={(event) => setLocation(event.target.value)}
          />
        </label>
        {error && <p className="field-error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary">
            Create folder
          </button>
        </div>
      </form>
    </Dialog>
  )
}
