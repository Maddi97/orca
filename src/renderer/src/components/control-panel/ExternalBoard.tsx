import { Suspense, useEffect, useMemo, useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useActiveWorkspace } from './use-active-workspace'
import type { JiraIssue } from '../../../../shared/jira/jira-types'
import type { ControlPanelExternalBoard } from '../../../../shared/settings/fork-settings'
import { KanbanBoard, KanbanCardButton, type KanbanColumn } from './KanbanBoard'
import { jiraStartTicket, type TicketActions } from './ticket-start'

const ProjectViewWrapper = lazyWithRetry(
  () => import('@/components/github-project/ProjectViewWrapper'),
  { reloadKey: 'control-panel-github-project' }
)

const CATEGORY_RANK: Record<string, number> = { new: 0, indeterminate: 1, done: 2 }
const CATEGORY_ACCENT: Record<string, string> = {
  new: 'bg-muted-foreground/50',
  indeterminate: 'bg-workspace-status-progress',
  done: 'bg-workspace-status-done'
}

/** Jira issues in one lane per status, in to-do → in-progress → done order. */
export function groupJiraIssuesByStatus(issues: readonly JiraIssue[]): KanbanColumn<JiraIssue>[] {
  const lanes = new Map<string, { items: JiraIssue[]; category: string; first: number }>()
  issues.forEach((issue, index) => {
    const lane = lanes.get(issue.status.name)
    if (lane) {
      lane.items.push(issue)
    } else {
      lanes.set(issue.status.name, {
        items: [issue],
        category: issue.status.categoryKey,
        first: index
      })
    }
  })
  const rank = (category: string): number => CATEGORY_RANK[category] ?? 1
  return [...lanes.entries()]
    .sort(([, a], [, b]) => rank(a.category) - rank(b.category) || a.first - b.first)
    .map(([name, lane]) => ({
      id: name,
      title: name,
      items: lane.items,
      accentClassName: CATEGORY_ACCENT[lane.category]
    }))
}

function JiraBoard({
  ticketActions,
  jql,
  onJqlChange
}: {
  ticketActions: TicketActions
  jql: string
  onJqlChange: (next: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const hostId = useActiveWorkspace()?.hostId
  const remote = hostId?.startsWith('ssh:') || hostId?.startsWith('runtime:')
  const connected =
    useAppStoreKey('jiraStatus', (status) => (status.sites?.length ?? 0) > 0) || remote
  const credentialError = useAppStoreKey('jiraStatus', (status) => status.credentialError)
  const [draft, setDraft] = useState(jql)
  const [issues, setIssues] = useState<JiraIssue[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  useEffect(() => setDraft(jql), [jql])
  useEffect(() => {
    if (!connected) {
      return
    }
    let live = true
    setLoading(true)
    setError(null)
    const state = useAppStore.getState()
    setIssues([])
    const read =
      remote && hostId
        ? (window.api.jira.workspaceAcliSearch?.({ hostId, jql }) ??
          Promise.reject(new Error('Workspace Jira is unavailable in this client.')))
        : jql.trim()
          ? state.searchJiraIssues(jql.trim(), 100, { siteId: 'all', force: nonce > 0 })
          : state.listJiraIssues('assigned', 100, { siteId: 'all', force: nonce > 0 })
    read
      .then((next) => live && setIssues(next))
      .catch(
        (reason: unknown) =>
          live && setError(reason instanceof Error ? reason.message : String(reason))
      )
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [connected, hostId, jql, nonce, remote])
  const columns = useMemo(() => groupJiraIssuesByStatus(issues), [issues])

  if (!connected) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('controlPanel.jira.notConnected', 'Connect Jira in Tasks to show its board here.')}
      </p>
    )
  }
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onJqlChange(draft)
        }}
      >
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t(
            'controlPanel.jira.jqlPlaceholder',
            'JQL, e.g. project = ABC AND sprint in openSprints() - empty shows yours'
          )}
          variant="code"
          className="h-7 flex-1"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t('controlPanel.refresh', 'Refresh')}
          disabled={loading}
          onClick={() => setNonce((value) => value + 1)}
        >
          <RefreshCw className={loading ? 'animate-spin' : undefined} />
        </Button>
      </form>
      {(!remote && credentialError) || error ? (
        <p className="text-xs text-destructive">{error ?? credentialError}</p>
      ) : null}
      {columns.length > 0 ? (
        <KanbanBoard
          className="min-h-64"
          columns={columns}
          getKey={(issue) => `${issue.siteId ?? ''}:${issue.key}`}
          emptyLabel={t('controlPanel.emptyColumn', 'Nothing here')}
          renderCard={(issue) => (
            <div
              draggable
              onDragStart={(event) =>
                ticketActions.beginDrag(event, jiraStartTicket(issue, hostId))
              }
              onDragEnd={ticketActions.endDrag}
            >
              <KanbanCardButton
                title={issue.url}
                onClick={() => void window.api.shell.openUrl(issue.url)}
              >
                <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="font-mono">{issue.key}</span>
                  {issue.assignee ? (
                    <span className="truncate">· {issue.assignee.displayName}</span>
                  ) : null}
                  <ExternalLink className="ml-auto size-3 shrink-0" aria-hidden />
                </span>
                <span className="line-clamp-2 font-medium">{issue.title}</span>
              </KanbanCardButton>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => ticketActions.start(jiraStartTicket(issue, hostId))}
              >
                {t('controlPanel.startTicket', 'Start work')}
              </Button>
            </div>
          )}
        />
      ) : null}
      {!loading && columns.length === 0 && !error ? (
        <p className="text-xs text-muted-foreground">
          {t('controlPanel.jira.empty', 'No Jira issues match.')}
        </p>
      ) : null}
    </div>
  )
}

function GitHubProjectBoard(): React.JSX.Element {
  const repos = useAppStoreKey('repos')
  const repoIds = useMemo(() => new Set(repos.map((repo) => repo.id)), [repos])
  return (
    <div className="flex h-[32rem] min-h-0 flex-col overflow-hidden rounded-lg border border-border">
      <Suspense fallback={null}>
        <ProjectViewWrapper selectedRepoIds={repoIds} sourceHostId="local" showCreateAction />
      </Suspense>
    </div>
  )
}

/** The optional team board on top: Jira grouped by status, or a GitHub Project as in Tasks. */
export function ExternalBoard({
  ticketActions,
  board,
  jiraJql,
  onJiraJqlChange
}: {
  ticketActions: TicketActions
  board: ControlPanelExternalBoard
  jiraJql: string
  onJiraJqlChange: (next: string) => void
}): React.JSX.Element | null {
  if (board === 'jira') {
    return <JiraBoard ticketActions={ticketActions} jql={jiraJql} onJqlChange={onJiraJqlChange} />
  }
  if (board === 'github-project') {
    return <GitHubProjectBoard />
  }
  return null
}
