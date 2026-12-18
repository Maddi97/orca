import { useEffect, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import type { LinearIssue } from '../../../../shared/linear/issue-types'
import { linearTicketKey } from '../../../../shared/control-panel/agent-board'
import { KanbanBoard, KanbanCardButton } from './KanbanBoard'
import { Button } from '@/components/ui/button'
import type { TicketActions } from './ticket-start'

type Scope = { workspaceId: string; projectId: string }
type Project = { id: string; name: string; url?: string }

export function LinearBoard({
  scope,
  onScopeChange,
  ticketActions
}: {
  scope?: Scope
  onScopeChange: (scope: Scope) => void
  ticketActions: TicketActions
}): React.JSX.Element {
  const t = useTranslate()
  const workspaces = useAppStoreKey('linearStatus', (status) => status.workspaces)
  const workspaceId = scope?.workspaceId || workspaces?.[0]?.id || ''
  const projectId = scope?.projectId ?? ''
  const organization = workspaces?.find(
    (workspace) => workspace.id === workspaceId
  )?.organizationUrlKey
  const [projects, setProjects] = useState<{ workspaceId: string; items: Project[] }>({
    workspaceId: '',
    items: []
  })
  const [result, setResult] = useState<{
    key: string
    issues: LinearIssue[]
    error: boolean
    limited?: boolean
  }>()
  const key = JSON.stringify([workspaceId, projectId])
  useEffect(() => {
    if (!workspaceId) {
      return
    }
    let active = true
    void window.api.linear
      .listProjects({ workspaceId, limit: 100 })
      .then(({ items }) => {
        if (active) {
          setProjects({ workspaceId, items })
        }
      })
      .catch(() => {
        if (active) {
          setProjects({ workspaceId, items: [] })
        }
      })
    return () => {
      active = false
    }
  }, [workspaceId])
  useEffect(() => {
    if (!workspaceId) {
      return
    }
    let active = true
    const read = projectId
      ? window.api.linear.listProjectIssues({ projectId, workspaceId, limit: 100 })
      : window.api.linear.listIssues({ workspaceId, filter: 'assigned', limit: 100 })
    void read
      .then(({ items, errors, hasMore }) => {
        if (active) {
          setResult({ key, issues: items, error: Boolean(errors?.length), limited: hasMore })
        }
      })
      .catch(() => {
        if (active) {
          setResult({ key, issues: [], error: true })
        }
      })
    return () => {
      active = false
    }
  }, [workspaceId, projectId, key])
  const current = result?.key === key ? result : undefined
  const createUrl = projectId
    ? projects.workspaceId === workspaceId
      ? projects.items.find((project) => project.id === projectId)?.url
      : undefined
    : organization
      ? `https://linear.app/${encodeURIComponent(organization)}/new`
      : undefined
  const columns = new Map<string, LinearIssue[]>()
  for (const issue of current?.issues ?? []) {
    const lane = columns.get(issue.state.name) ?? []
    lane.push(issue)
    columns.set(issue.state.name, lane)
  }
  if (!workspaceId) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('controlPanel.linear.connect', 'Connect Linear in Tasks to show a board here.')}
      </p>
    )
  }
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap gap-3 text-sm">
        <select
          aria-label={t('controlPanel.linear.workspace', 'Linear workspace')}
          value={workspaceId}
          onChange={(event) => onScopeChange({ workspaceId: event.target.value, projectId: '' })}
        >
          {workspaces?.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>
              {workspace.organizationName}
            </option>
          ))}
        </select>
        <select
          aria-label={t('controlPanel.linear.project', 'Linear project')}
          value={projectId}
          onChange={(event) => onScopeChange({ workspaceId, projectId: event.target.value })}
        >
          <option value="">{t('controlPanel.linear.assigned', 'Assigned to me')}</option>
          {projects.workspaceId === workspaceId &&
            projects.items.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
        </select>
        {createUrl ? (
          <Button
            variant="outline"
            size="toolbar"
            onClick={() => void window.api.shell.openUrl(createUrl)}
          >
            {t('controlPanel.board.createLinear', 'Create in Linear')}
          </Button>
        ) : null}
      </div>
      {!current ? (
        <p role="status">{t('controlPanel.linear.loading', 'Loading Linear issues…')}</p>
      ) : null}
      {current?.error ? (
        <p role="alert" className="text-destructive">
          {t('controlPanel.linear.error', 'Some Linear issues could not be loaded.')}
        </p>
      ) : null}
      {current?.limited ? (
        <p className="text-muted-foreground">
          {t('controlPanel.linear.limited', 'Showing the first 100 issues.')}
        </p>
      ) : null}
      {current && !current.error && columns.size === 0 ? (
        <p>{t('controlPanel.linear.empty', 'No Linear issues match.')}</p>
      ) : null}
      {columns.size > 0 ? (
        <KanbanBoard
          columns={[...columns].map(([title, items]) => ({ id: title, title, items }))}
          className="max-h-96"
          getKey={(issue) => issue.id}
          emptyLabel={t('controlPanel.emptyColumn', 'Nothing here')}
          renderCard={(issue) => {
            const item = {
              ticket: {
                keys: [linearTicketKey(issue.identifier)],
                provider: 'linear' as const,
                label: issue.identifier,
                title: issue.title,
                url: issue.url,
                source: issue.team.name
              }
            }
            return (
              <div
                draggable
                onDragStart={(event) => ticketActions.beginDrag(event, item)}
                onDragEnd={ticketActions.endDrag}
              >
                <KanbanCardButton onClick={() => void window.api.shell.openUrl(issue.url)}>
                  {issue.identifier} {issue.title}
                </KanbanCardButton>
                <Button size="xs" variant="ghost" onClick={() => ticketActions.start(item)}>
                  {t('controlPanel.startTicket', 'Start work')}
                </Button>
              </div>
            )
          }}
        />
      ) : null}
    </div>
  )
}
