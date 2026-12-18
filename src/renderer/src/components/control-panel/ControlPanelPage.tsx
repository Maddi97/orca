import { useCallback, useRef } from 'react'
import { toast } from 'sonner'
import {
  reviewTicketWorkspace,
  TICKET_DRAG_TYPE,
  type StartTicket,
  type TicketActions
} from './ticket-start'
import { useTranslate } from '@/i18n/use-translate'
import { useMobilePageEscape } from '@/components/mobile/use-mobile-page-escape'
import { RailPage, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '@/components/ui/dropdown-menu'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import type {
  ControlPanelBoardId,
  ControlPanelSettings
} from '../../../../shared/settings/fork-settings'
import { AgentBoard } from './AgentBoard'
import { CreateTicket } from './CreateTicket'
import { ExternalBoard } from './ExternalBoard'
import { LinearBoard } from './LinearBoard'
import { useControlPanelSources } from './use-control-panel-tickets'

const EMPTY_SOURCES: string[] = []
export default function ControlPanelPage(): React.JSX.Element {
  const t = useTranslate()
  const onClose = appStoreActions.closeControlPanelPage
  useMobilePageEscape(onClose)
  const config = useAppStoreKey('settings', (settings) => settings?.controlPanel)
  const sources = useControlPanelSources()
  const expandedBoards: ControlPanelBoardId[] =
    config?.expandedBoards ??
    (config?.externalBoard && config.externalBoard !== 'none'
      ? ['agent', config.externalBoard]
      : ['agent'])
  const update = useCallback(
    (patch: Partial<ControlPanelSettings>) => {
      void appStoreActions.updateSettings({ controlPanel: { ...config, ...patch } })
    },
    [config]
  )
  const title = t('controlPanel.title', 'Control Panel')
  const providers = {
    jira: t('controlPanel.board.jira', 'Jira'),
    'github-project': t('controlPanel.board.githubProject', 'GitHub Project'),
    linear: t('controlPanel.board.linear', 'Linear')
  }
  const providerIds = ['jira', 'github-project', 'linear'] as const
  const added =
    config?.addedBoards ??
    providerIds.filter((id) => id === config?.externalBoard || expandedBoards.includes(id))
  const available = providerIds.filter((id) => !added.includes(id))
  const dragged = useRef<StartTicket | null>(null)
  const starting = useRef(false)
  const ticketActions: TicketActions = {
    start: (ticket) => {
      if (starting.current) {
        return
      }
      starting.current = true
      const failed = () =>
        toast.error(
          t(
            'controlPanel.startFailed',
            'Could not prepare this ticket. Check its source and try again.'
          )
        )
      void reviewTicketWorkspace(ticket)
        .then((opened) => {
          if (!opened) {
            failed()
          }
        })
        .catch(failed)
        .finally(() => {
          starting.current = false
        })
    },
    beginDrag: (event, ticket) => {
      dragged.current = ticket
      event.dataTransfer.setData(TICKET_DRAG_TYPE, 'ticket')
      event.dataTransfer.effectAllowed = 'move'
    },
    endDrag: () => {
      dragged.current = null
    },
    acceptDrop: (event) => {
      if (!dragged.current || !event.dataTransfer.types.includes(TICKET_DRAG_TYPE)) {
        return
      }
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
    },
    drop: (event) => {
      if (!dragged.current || !event.dataTransfer.types.includes(TICKET_DRAG_TYPE)) {
        return
      }
      event.preventDefault()
      const ticket = dragged.current
      dragged.current = null
      ticketActions.start(ticket)
    }
  }

  const boardSection = (id: ControlPanelBoardId, label: string, render: () => React.ReactNode) => {
    if (id !== 'agent' && !added.includes(id)) {
      return null
    }
    const expanded = expandedBoards.includes(id)
    return (
      <section className="min-w-0 rounded-lg border border-border" aria-label={label}>
        <div className="flex items-center gap-2 pr-2">
          <h2 className="min-w-0 flex-1">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={`control-board-${id}`}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-muted focus-visible:outline-ring"
              onClick={() =>
                update({
                  expandedBoards: expanded
                    ? expandedBoards.filter((board) => board !== id)
                    : [...expandedBoards, id]
                })
              }
            >
              <ChevronRight className={expanded ? 'size-4 rotate-90' : 'size-4'} aria-hidden />
              {label}
            </button>
          </h2>
          {id === 'jira' && expanded ? <CreateTicket /> : null}
          {id !== 'agent' ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label={t('controlPanel.board.options', 'Board options')}
                >
                  ⋯
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() =>
                    update({
                      addedBoards: added.filter((board) => board !== id),
                      expandedBoards: expandedBoards.filter((board) => board !== id)
                    })
                  }
                >
                  {t('controlPanel.board.remove', 'Remove board')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        <div id={`control-board-${id}`} hidden={!expanded} className="min-w-0 px-3 pb-3 pt-1">
          {expanded ? render() : null}
        </div>
      </section>
    )
  }

  return (
    <RailPage as="main" aria-label={title} data-control-panel-page="">
      <RailPageHeader
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="toolbar" disabled={available.length === 0}>
                {t('controlPanel.board.add', 'Add board')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {available.map((id) => (
                <DropdownMenuItem
                  key={id}
                  onSelect={() =>
                    update({ addedBoards: [...added, id], expandedBoards: [...expandedBoards, id] })
                  }
                >
                  {providers[id]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
        title={title}
        close={{
          label: t('controlPanel.close', 'Close control panel'),
          tooltip: t('auto.components.skills.SkillsPage.closeTooltip', 'Close · Esc'),
          onClose
        }}
      />
      <RailPageScroll as="section" className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        <div className="rail-page-row-gutter flex flex-col gap-6 py-5">
          {boardSection('jira', providers.jira, () => (
            <ExternalBoard
              ticketActions={ticketActions}
              board="jira"
              jiraJql={config?.jiraJql ?? ''}
              onJiraJqlChange={(jiraJql) => update({ jiraJql })}
            />
          ))}
          {boardSection(
            'github-project',
            t('controlPanel.board.githubProject', 'GitHub Project'),
            () => (
              <ExternalBoard
                ticketActions={ticketActions}
                board="github-project"
                jiraJql=""
                onJiraJqlChange={() => {}}
              />
            )
          )}
          {boardSection('linear', t('controlPanel.board.linear', 'Linear'), () => (
            <LinearBoard
              scope={config?.linearBoardScope}
              onScopeChange={(linearBoardScope) => update({ linearBoardScope })}
              ticketActions={ticketActions}
            />
          ))}
          {boardSection('agent', t('controlPanel.agentBoard.title', 'Agent board'), () => (
            <AgentBoard
              ticketActions={ticketActions}
              sources={sources}
              selectedSources={config?.sources ?? EMPTY_SOURCES}
              onSelectedSourcesChange={(next) => update({ sources: next })}
            />
          ))}
        </div>
      </RailPageScroll>
    </RailPage>
  )
}
