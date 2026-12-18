import { useAppStore } from '@/store/index'
import { getRepoWorkspaceCreationTargetHint } from '@/lib/workspace/creation/project-host-workspace-target'
import { findJiraIssueDefaultRepo } from '../../../../shared/jira/jira-project-reference'
import type { BoardTicket } from '../../../../shared/control-panel/agent-board'
import type { JiraIssue } from '../../../../shared/jira/jira-types'
import { bindTaskPageJiraItemSourceContext } from '../task-page/jira/task-page-jira-item-source-context'
import type { TaskSourceContext } from '../../../../shared/work-items/task-source-context'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'

export const TICKET_DRAG_TYPE = 'application/x-orca-control-panel-ticket'
export type StartTicket = {
  ticket: BoardTicket
  jiraIssue?: JiraIssue
  jiraHostId?: ExecutionHostId
}
export type TicketActions = {
  start: (ticket: StartTicket) => void
  beginDrag: (event: React.DragEvent, ticket: StartTicket) => void
  endDrag: () => void
  acceptDrop: (event: React.DragEvent) => void
  drop: (event: React.DragEvent) => void
}

export function jiraStartTicket(issue: JiraIssue, jiraHostId?: ExecutionHostId): StartTicket {
  return {
    jiraIssue: issue,
    jiraHostId,
    ticket: {
      keys: [],
      provider: 'jira',
      label: issue.key,
      title: issue.title,
      url: issue.url,
      source: issue.project.key
    }
  }
}

export async function reviewTicketWorkspace({
  ticket,
  jiraIssue,
  jiraHostId
}: StartTicket): Promise<boolean> {
  const state = useAppStore.getState()
  const repoKey = ticket.keys.find((key) => key.startsWith('github-repo:'))
  const repoId = repoKey?.slice('github-repo:'.length, repoKey.lastIndexOf('#'))
  let repo = state.repos.find((candidate) => candidate.id === repoId)
  let taskSourceContext: TaskSourceContext | null = null
  if (ticket.provider === 'jira') {
    const sites = state.jiraStatus.sites ?? []
    const site = sites.find((candidate) => {
      try {
        return new URL(candidate.siteUrl).origin === new URL(ticket.url).origin
      } catch {
        return false
      }
    })
    const issue = jiraIssue ?? (site ? await state.fetchJiraIssue(ticket.label, site.id) : null)
    if (!issue) {
      return false
    }
    taskSourceContext = bindTaskPageJiraItemSourceContext({
      issue,
      sites:
        jiraHostId && issue.siteId?.startsWith('acli:') && issue.siteName
          ? [
              {
                id: issue.siteId,
                siteUrl: new URL(issue.url).origin,
                displayName: issue.siteName,
                email: '',
                accountId: ''
              }
            ]
          : sites,
      sourceContext: {
        kind: 'task-source',
        provider: 'jira',
        hostId: jiraHostId ?? 'local',
        projectId: 'account-backed-task-source'
      }
    })
    if (!taskSourceContext) {
      return false
    }
    repo = findJiraIssueDefaultRepo(state.repos, issue, taskSourceContext.hostId) ?? undefined
  }
  const number = ticket.provider === 'github' ? Number(ticket.label.replace(/^#/, '')) : 0
  if (!Number.isSafeInteger(number) || !ticket.url) {
    return false
  }
  state.openModal('new-workspace-composer', {
    linkedWorkItem: {
      type: 'issue',
      provider: ticket.provider,
      number,
      title: ticket.title,
      url: ticket.url,
      ...(repoId ? { repoId } : {}),
      ...(ticket.provider === 'jira' ? { jiraIdentifier: ticket.label } : {}),
      ...(ticket.provider === 'linear' ? { linearIdentifier: ticket.label } : {})
    },
    taskSourceContext,
    initialRepoId: repo?.id,
    initialWorkspaceTarget: repo
      ? getRepoWorkspaceCreationTargetHint(repo, state.projectHostSetups)
      : undefined,
    prefilledName: `${ticket.label} ${ticket.title}`,
    initialWorkspaceStatus: 'in-progress',
    autoSubmitLinkedTicketPrompt: true,
    prefilledNote:
      'Before editing files, inspect this ticket and workspace. Summarize the repository, branch, workspace location, and proposed approach. Ask me to confirm the setup and answer any open questions. Wait for explicit approval in chat before implementing.',
    telemetrySource: 'sidebar'
  })
  return true
}
