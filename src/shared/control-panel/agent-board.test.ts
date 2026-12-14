import { describe, expect, it } from 'vitest'
import {
  agentBoardColumnFor,
  buildAgentBoard,
  githubRepoTicketKey,
  githubUrlTicketKey,
  jiraTicketKey,
  type BoardTicket,
  type BoardWorkspace
} from './agent-board'

function ticket(key: string, title = key): BoardTicket {
  return {
    keys: [jiraTicketKey(key)],
    provider: 'jira',
    label: key,
    title,
    url: `https://acme.atlassian.net/browse/${key}`,
    source: 'acme'
  }
}

function workspace(overrides: Partial<BoardWorkspace> = {}): BoardWorkspace {
  return {
    worktreeId: 'repo::/wt',
    title: 'wt',
    ticketKeys: [],
    pr: null,
    activity: 'working',
    waitingPane: null,
    lastActivityAt: 0,
    ...overrides
  }
}

describe('agentBoardColumnFor', () => {
  it('puts a merged pull request in Done, even while an agent still waits', () => {
    expect(agentBoardColumnFor({ pr: { number: 1, state: 'merged' }, activity: 'waiting' })).toBe(
      'done'
    )
  })

  it('puts a waiting agent in Human before Staging', () => {
    expect(agentBoardColumnFor({ pr: { number: 1, state: 'open' }, activity: 'waiting' })).toBe(
      'human'
    )
  })

  it('puts open and draft pull requests in Staging', () => {
    expect(agentBoardColumnFor({ pr: { number: 1, state: 'open' }, activity: 'idle' })).toBe(
      'staging'
    )
    expect(agentBoardColumnFor({ pr: { number: 1, state: 'draft' }, activity: 'working' })).toBe(
      'staging'
    )
  })

  it('keeps work without a pull request, or with a closed one, In progress', () => {
    expect(agentBoardColumnFor({ pr: null, activity: 'idle' })).toBe('in-progress')
    expect(agentBoardColumnFor({ pr: { number: 1, state: 'closed' }, activity: 'idle' })).toBe(
      'in-progress'
    )
  })
})

describe('buildAgentBoard', () => {
  it('leaves unclaimed tickets in To do and moves claimed ones with their workspace', () => {
    const board = buildAgentBoard(
      [ticket('ABC-1', 'Login'), ticket('ABC-2')],
      [workspace({ ticketKeys: [jiraTicketKey('abc-1')], pr: { number: 7, state: 'open' } })]
    )
    expect(board.todo.map((card) => card.id)).toEqual(['ticket:jira:ABC-2'])
    expect(board.staging).toHaveLength(1)
    expect(board.staging[0]).toMatchObject({ kind: 'workspace', title: 'Login' })
  })

  it('prefixes draft pull requests with "Draft: "', () => {
    const board = buildAgentBoard(
      [ticket('ABC-1', 'Login')],
      [workspace({ ticketKeys: [jiraTicketKey('ABC-1')], pr: { number: 7, state: 'draft' } })]
    )
    expect(board.staging[0]).toMatchObject({ title: 'Draft: Login' })
  })

  it('falls back to the workspace name and orders by latest activity', () => {
    const board = buildAgentBoard(
      [],
      [
        workspace({ worktreeId: 'a', title: 'older', lastActivityAt: 1 }),
        workspace({ worktreeId: 'b', title: 'newer', lastActivityAt: 2 })
      ]
    )
    expect(board['in-progress'].map((card) => card.kind === 'workspace' && card.title)).toEqual([
      'newer',
      'older'
    ])
  })

  it('matches a ticket by any of its keys', () => {
    const github: BoardTicket = {
      keys: [
        githubUrlTicketKey('https://github.com/Acme/App/issues/12')!,
        githubRepoTicketKey('r1', 12)
      ],
      provider: 'github',
      label: '#12',
      title: 'Bug',
      url: 'https://github.com/Acme/App/issues/12',
      source: 'Acme/App'
    }
    const board = buildAgentBoard(
      [github],
      [workspace({ ticketKeys: [githubRepoTicketKey('r1', 12)], activity: 'waiting' })]
    )
    expect(board.todo).toHaveLength(0)
    expect(board.human[0]).toMatchObject({ title: 'Bug' })
  })
})

describe('githubUrlTicketKey', () => {
  it('normalizes issue and pull URLs and rejects others', () => {
    expect(githubUrlTicketKey('https://github.com/Acme/App/issues/12')).toBe('github:acme/app#12')
    expect(githubUrlTicketKey('https://github.com/acme/app/pull/3/files')).toBe('github:acme/app#3')
    expect(githubUrlTicketKey('https://example.com/x')).toBeNull()
  })
})
