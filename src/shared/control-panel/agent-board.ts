/**
 * The Control Panel's agent board, derived from Orca state rather than stored:
 * - To do: open tickets from the chosen sources that no workspace has picked up yet.
 * - In progress: workspaces whose agents are working on something.
 * - Human: a workspace with an agent waiting for an answer or approval.
 * - Staging: a workspace with an open pull request; draft pull requests are titled "Draft: …".
 * - Done: a workspace whose pull request merged.
 * Agents move cards by linking their workspace to its ticket and pull request, which Orca
 * already tracks, so the board can't drift from what the agents actually did.
 */

import type { ExecutionHostId } from '../execution-host/execution-host'

export const AGENT_BOARD_COLUMNS = ['todo', 'in-progress', 'human', 'staging', 'done'] as const
export type AgentBoardColumnId = (typeof AGENT_BOARD_COLUMNS)[number]

export type BoardTicketProvider = 'jira' | 'github' | 'linear'

export type BoardTicket = {
  /** Every key this ticket is known by (see ticket-key helpers); a workspace claims it by any. */
  keys: string[]
  provider: BoardTicketProvider
  /** Short id shown on the card: ABC-12, ENG-3, #42. */
  label: string
  title: string
  url: string
  /** Where it came from, e.g. the Jira site or repository name. */
  source: string
}

export type BoardPrState = 'open' | 'draft' | 'merged' | 'closed'

export type BoardWorkspace = {
  worktreeId: string
  hostId?: ExecutionHostId
  title: string
  ticketKeys: string[]
  pr: {
    number: number
    state: BoardPrState
    url?: string
    approved?: boolean
    ciFailed?: boolean
    githubRepoId?: string
  } | null
  activity: 'working' | 'waiting' | 'idle'
  /** The agent waiting for the user; clicking a Human card opens it. */
  waitingPane: { tabId: string; paneKey: string } | null
  lastActivityAt: number
}

export type AgentBoardTicketCard = {
  kind: 'ticket'
  id: string
  column: 'todo'
  ticket: BoardTicket
}

export type AgentBoardWorkspaceCard = {
  kind: 'workspace'
  id: string
  column: AgentBoardColumnId
  title: string
  workspace: BoardWorkspace
  tickets: BoardTicket[]
}

export type AgentBoardCard = AgentBoardTicketCard | AgentBoardWorkspaceCard
export type AgentBoard = Record<AgentBoardColumnId, AgentBoardCard[]>

export const DRAFT_TITLE_PREFIX = 'Draft: '

export function jiraTicketKey(issueKey: string): string {
  return `jira:${issueKey.trim().toUpperCase()}`
}

export function linearTicketKey(identifier: string): string {
  return `linear:${identifier.trim().toUpperCase()}`
}

/** A GitHub issue by its repository row in Orca, for links that carry only a number. */
export function githubRepoTicketKey(repoId: string, issueNumber: number): string {
  return `github-repo:${repoId}#${issueNumber}`
}

/** A GitHub issue by its web URL, e.g. https://github.com/acme/app/issues/12 -> github:acme/app#12. */
export function githubUrlTicketKey(url: string): string | null {
  const match = /^https?:\/\/[^/]+\/([^/]+)\/([^/]+)\/(?:issues|pull)\/(\d+)/i.exec(url.trim())
  return match ? `github:${match[1]}/${match[2]}#${match[3]}`.toLowerCase() : null
}

export function agentBoardColumnFor(
  workspace: Pick<BoardWorkspace, 'pr' | 'activity'>
): AgentBoardColumnId {
  if (workspace.pr?.state === 'merged') {
    return 'done'
  }
  if (workspace.activity === 'waiting') {
    return 'human'
  }
  if (workspace.pr?.state === 'open' || workspace.pr?.state === 'draft') {
    return 'staging'
  }
  return 'in-progress'
}

function workspaceCardTitle(workspace: BoardWorkspace, tickets: readonly BoardTicket[]): string {
  const base = tickets[0]?.title || workspace.title
  return workspace.pr?.state === 'draft' && !base.startsWith(DRAFT_TITLE_PREFIX)
    ? `${DRAFT_TITLE_PREFIX}${base}`
    : base
}

export function buildAgentBoard(
  tickets: readonly BoardTicket[],
  workspaces: readonly BoardWorkspace[]
): AgentBoard {
  const board: AgentBoard = { todo: [], 'in-progress': [], human: [], staging: [], done: [] }
  const ticketByKey = new Map<string, BoardTicket>()
  for (const ticket of tickets) {
    for (const key of ticket.keys) {
      if (!ticketByKey.has(key)) {
        ticketByKey.set(key, ticket)
      }
    }
  }
  const claimed = new Set<BoardTicket>()
  const ordered = [...workspaces].sort((a, b) => b.lastActivityAt - a.lastActivityAt)
  for (const workspace of ordered) {
    const linked: BoardTicket[] = []
    for (const key of workspace.ticketKeys) {
      const ticket = ticketByKey.get(key)
      if (ticket && !linked.includes(ticket)) {
        linked.push(ticket)
        claimed.add(ticket)
      }
    }
    const column = agentBoardColumnFor(workspace)
    board[column].push({
      kind: 'workspace',
      id: `workspace:${workspace.worktreeId}`,
      column,
      title: workspaceCardTitle(workspace, linked),
      workspace,
      tickets: linked
    })
  }
  const seen = new Set<BoardTicket>()
  for (const ticket of tickets) {
    if (claimed.has(ticket) || seen.has(ticket)) {
      continue
    }
    seen.add(ticket)
    board.todo.push({ kind: 'ticket', id: `ticket:${ticket.keys[0]}`, column: 'todo', ticket })
  }
  return board
}
