import { useMemo } from 'react'
import { ExternalLink, GitPullRequest, MessageCircleQuestion, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { activateWorktreeAgentPane } from '@/components/sidebar/workspace-card/activity/use-worktree-agent-activation'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import {
  AGENT_BOARD_COLUMNS,
  buildAgentBoard,
  type AgentBoardCard,
  type AgentBoardColumnId,
  type AgentBoardWorkspaceCard,
  type BoardTicket
} from '../../../../shared/control-panel/agent-board'
import { KanbanBoard, KanbanCardButton, type KanbanColumn } from './KanbanBoard'
import { ControlPanelSourcePicker } from './ControlPanelSourcePicker'
import { useAgentBoardWorkspaces } from './use-agent-board-workspaces'
import { useControlPanelTickets, type ControlPanelSource } from './use-control-panel-tickets'
import type { TicketActions } from './ticket-start'
import { StagingReviewBadges } from './StagingReviewBadges'

const COLUMN_ACCENT: Record<AgentBoardColumnId, string> = {
  todo: 'bg-muted-foreground/50',
  'in-progress': 'bg-workspace-status-progress',
  human: 'bg-agent-question',
  staging: 'bg-workspace-status-review',
  done: 'bg-workspace-status-done'
}

function openWorkspaceCard(card: AgentBoardWorkspaceCard, failed: () => void): void {
  const { workspace } = card
  const hostId = workspace.hostId
  if (workspace.waitingPane) {
    activateWorktreeAgentPane(
      workspace.worktreeId,
      workspace.waitingPane.tabId,
      workspace.waitingPane.paneKey,
      hostId
    )
    return
  }
  if (
    activateAndRevealWorktree(workspace.worktreeId, {
      navigationIntent: 'user-open',
      ...(hostId ? { executionHostId: hostId } : {})
    }) === false
  ) {
    failed()
  }
}

function TicketLabels({ tickets }: { tickets: readonly BoardTicket[] }): React.JSX.Element | null {
  if (tickets.length === 0) {
    return null
  }
  return (
    <span className="flex flex-wrap gap-1">
      {tickets.map((ticket) => (
        <span
          key={ticket.keys[0]}
          className="rounded bg-muted px-1.5 py-px font-mono text-[11px] text-muted-foreground"
        >
          {ticket.label}
        </span>
      ))}
    </span>
  )
}

export function AgentBoard({
  ticketActions,
  sources,
  selectedSources,
  onSelectedSourcesChange
}: {
  ticketActions: TicketActions
  sources: readonly ControlPanelSource[]
  selectedSources: readonly string[]
  onSelectedSourcesChange: (next: string[]) => void
}): React.JSX.Element {
  const t = useTranslate()
  const workspaces = useAgentBoardWorkspaces()
  const { tickets, loading, errors, refresh } = useControlPanelTickets(selectedSources)
  const board = useMemo(() => buildAgentBoard(tickets, workspaces), [tickets, workspaces])
  const titles: Record<AgentBoardColumnId, { title: string; hint: string }> = {
    todo: {
      title: t('controlPanel.agentBoard.todo', 'To do'),
      hint: t('controlPanel.agentBoard.todoHint', 'Open tickets no agent has picked up')
    },
    'in-progress': {
      title: t('controlPanel.agentBoard.inProgress', 'In progress'),
      hint: t('controlPanel.agentBoard.inProgressHint', 'Agents are working on it')
    },
    human: {
      title: t('controlPanel.agentBoard.human', 'Human'),
      hint: t(
        'controlPanel.agentBoard.humanHint',
        'An agent needs your answer - click to open its chat'
      )
    },
    staging: {
      title: t('controlPanel.agentBoard.staging', 'Staging'),
      hint: t('controlPanel.agentBoard.stagingHint', 'Open pull requests; drafts say "Draft:"')
    },
    done: {
      title: t('controlPanel.agentBoard.done', 'Done'),
      hint: t('controlPanel.agentBoard.doneHint', 'Pull request merged')
    }
  }
  const columns: KanbanColumn<AgentBoardCard>[] = AGENT_BOARD_COLUMNS.map((id) => ({
    id,
    ...titles[id],
    items: board[id],
    ...(id === 'in-progress'
      ? { onDragOver: ticketActions.acceptDrop, onDrop: ticketActions.drop }
      : {}),
    accentClassName: COLUMN_ACCENT[id]
  }))
  const openFailed = (): void => {
    toast.error(t('controlPanel.agentBoard.openFailed', 'This workspace could not be opened.'))
  }

  const renderCard = (card: AgentBoardCard): React.ReactNode => {
    if (card.kind === 'ticket') {
      const { ticket } = card
      return (
        <div
          draggable
          onDragStart={(event) => ticketActions.beginDrag(event, { ticket })}
          onDragEnd={ticketActions.endDrag}
        >
          <KanbanCardButton
            title={ticket.url}
            onClick={() => void window.api.shell.openUrl(ticket.url)}
          >
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="font-mono">{ticket.label}</span>
              <span className="truncate">· {ticket.source}</span>
              <ExternalLink className="ml-auto size-3 shrink-0" aria-hidden />
            </span>
            <span className="line-clamp-2 font-medium">{ticket.title}</span>
          </KanbanCardButton>
          <Button size="xs" variant="ghost" onClick={() => ticketActions.start({ ticket })}>
            {t('controlPanel.startTicket', 'Start work')}
          </Button>
        </div>
      )
    }
    const { workspace } = card
    return (
      <div>
        <KanbanCardButton
          highlight={card.column === 'human'}
          onClick={() => openWorkspaceCard(card, openFailed)}
        >
          <span className="line-clamp-2 font-medium">{card.title}</span>
          <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <TicketLabels tickets={card.tickets} />
            {workspace.pr ? (
              <span className="inline-flex items-center gap-0.5">
                <GitPullRequest className="size-3" aria-hidden />#{workspace.pr.number}
              </span>
            ) : null}
            <span className="truncate">{workspace.title}</span>
            {card.column === 'staging' && workspace.pr ? (
              <StagingReviewBadges
                key={`${workspace.pr.githubRepoId}:${workspace.pr.number}:${workspace.pr.url}`}
                pr={workspace.pr}
              />
            ) : null}
          </span>
          {card.column === 'human' ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-agent-question-text">
              <MessageCircleQuestion className="size-3" aria-hidden />
              {t('controlPanel.agentBoard.needsAnswer', 'Waiting for your answer')}
            </span>
          ) : workspace.activity === 'working' ? (
            <span className="text-[11px] text-agent-working-text">
              {t('controlPanel.agentBoard.working', 'Agent working')}
            </span>
          ) : null}
        </KanbanCardButton>
        {workspace.pr?.url ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              if (workspace.pr?.url) {
                void window.api.shell.openUrl(workspace.pr.url)
              }
            }}
          >
            <GitPullRequest aria-hidden />
            {t('controlPanel.openPullRequest', 'Open PR #{{number}}', {
              number: workspace.pr.number
            })}
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <section
      className="flex min-h-0 flex-col gap-3"
      aria-label={t('controlPanel.agentBoard.title', 'Agent board')}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">
          {t('controlPanel.agentBoard.title', 'Agent board')}
        </h2>
        <div className="ml-auto flex items-center gap-2">
          <ControlPanelSourcePicker
            sources={sources}
            selected={selectedSources}
            onChange={onSelectedSourcesChange}
          />
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('controlPanel.refresh', 'Refresh')}
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw className={loading ? 'animate-spin' : undefined} />
          </Button>
        </div>
      </div>
      {errors.length > 0 ? (
        <p className="text-xs text-destructive">
          {t('controlPanel.sourceErrors', 'Some sources could not be read: {{errors}}', {
            errors: errors.join('; ')
          })}
        </p>
      ) : null}
      <KanbanBoard
        className="min-h-80"
        columns={columns}
        getKey={(card) => card.id}
        renderCard={renderCard}
        emptyLabel={t('controlPanel.emptyColumn', 'Nothing here')}
      />
    </section>
  )
}
