import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store/index'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  getWorktreeCardReviewCacheKeys,
  resolveWorktreeCardReview
} from '@/components/sidebar/workspace-card/review/worktree-card-review-resolution'
import { isAgentStatusFresh } from '../../../../shared/agent-status/contracts/agent-status-freshness'
import type { Worktree } from '../../../../shared/worktree/types'
import {
  githubRepoTicketKey,
  githubUrlTicketKey,
  jiraTicketKey,
  linearTicketKey,
  type BoardPrState,
  type BoardWorkspace
} from '../../../../shared/control-panel/agent-board'

/** Every key a workspace's ticket links are known by, so tickets from any source match. */
export function workspaceTicketKeys(worktree: Worktree): string[] {
  const keys = new Set<string>()
  if (worktree.linkedIssue) {
    keys.add(githubRepoTicketKey(worktree.repoId, worktree.linkedIssue))
  }
  if (worktree.linkedLinearIssue) {
    keys.add(linearTicketKey(worktree.linkedLinearIssue))
  }
  const items = [
    ...(worktree.linkedItems ?? []),
    ...(worktree.linkedWorkItem ? [worktree.linkedWorkItem] : [])
  ]
  for (const item of items) {
    if (item.type !== 'issue') {
      continue
    }
    if (item.jiraIdentifier) {
      keys.add(jiraTicketKey(item.jiraIdentifier))
    }
    if (item.linearIdentifier) {
      keys.add(linearTicketKey(item.linearIdentifier))
    }
    if (item.provider === 'github') {
      if (item.repoId) {
        keys.add(githubRepoTicketKey(item.repoId, item.number))
      }
      const byUrl = item.url ? githubUrlTicketKey(item.url) : null
      if (byUrl) {
        keys.add(byUrl)
      }
    }
  }
  return [...keys]
}

function boardPrState(state: string | undefined): BoardPrState | null {
  return state === 'open' || state === 'draft' || state === 'merged' || state === 'closed'
    ? state
    : null
}

/** The workspaces the agent board shows: any with a ticket, a pull request or a live agent. */
export function useAgentBoardWorkspaces(): BoardWorkspace[] {
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const repos = useAppStore((s) => s.repos)
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- the board places every agent, and it is mounted only while the Control Panel is open.
  const agentStatuses = useAppStore((s) => s.agentStatusByPaneKey)
  const prCache = useAppStore((s) => s.prCache)
  const hostedReviewCache = useAppStore((s) => s.hostedReviewCache)
  const settings = useAppStore((s) => s.settings)
  // Freshness ages without a store change, so re-read it every half minute.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    return installWindowVisibilityInterval({
      run: () => setNow(Date.now()),
      intervalMs: 30_000,
      slowWhileUnfocused: true
    })
  }, [])

  return useMemo(() => {
    const agents = new Map<
      string,
      { working: boolean; waiting: { tabId: string; paneKey: string } | null }
    >()
    agentStatuses.forEach((entry, paneKey) => {
      if (!entry.worktreeId || !isAgentStatusFresh(entry, now)) {
        return
      }
      const current = agents.get(entry.worktreeId) ?? { working: false, waiting: null }
      if ((entry.state === 'blocked' || entry.state === 'waiting') && !current.waiting) {
        current.waiting = { tabId: entry.tabId ?? '', paneKey }
      } else if (entry.state === 'working') {
        current.working = true
      }
      agents.set(entry.worktreeId, current)
    })
    const repoById = new Map(repos.map((repo) => [repo.id, repo]))
    const workspaces: BoardWorkspace[] = []
    for (const worktree of Object.values(worktreesByRepo).flat()) {
      if (worktree.isArchived) {
        continue
      }
      const { hostedReviewCacheKey, prCacheKey } = getWorktreeCardReviewCacheKeys(
        worktree,
        repoById.get(worktree.repoId),
        settings
      )
      const review = resolveWorktreeCardReview(
        worktree,
        hostedReviewCacheKey ? hostedReviewCache[hostedReviewCacheKey] : undefined,
        prCacheKey ? prCache?.[prCacheKey] : undefined
      ).prDisplay
      const prState = boardPrState(review?.state)
      const pr =
        review && prState
          ? {
              number: review.number,
              state: prState,
              url: review.url,
              approved: 'reviewDecision' in review && review.reviewDecision === 'APPROVED',
              ciFailed: review.status === 'failure',
              githubRepoId: review.provider === 'github' ? worktree.repoId : undefined
            }
          : null
      const agent = agents.get(worktree.id)
      const ticketKeys = workspaceTicketKeys(worktree)
      if (!agent && !pr && ticketKeys.length === 0) {
        continue
      }
      workspaces.push({
        worktreeId: worktree.id,
        ...(worktree.hostId ? { hostId: worktree.hostId } : {}),
        title: worktree.displayName,
        ticketKeys,
        pr,
        activity: agent?.waiting ? 'waiting' : agent?.working ? 'working' : 'idle',
        waitingPane: agent?.waiting ?? null,
        lastActivityAt: worktree.lastActivityAt
      })
    }
    return workspaces
  }, [agentStatuses, hostedReviewCache, now, prCache, repos, settings, worktreesByRepo])
}
