import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import type { GitHubProjectOwnerType } from '../../../../shared/github/projects/project-types'
import {
  githubRepoTicketKey,
  githubUrlTicketKey,
  jiraTicketKey,
  linearTicketKey,
  type BoardTicket
} from '../../../../shared/control-panel/agent-board'

export type ControlPanelSource = {
  /** Stable key saved in settings.controlPanel.sources. */
  key: string
  kind: 'jira' | 'github-repo' | 'github-project' | 'linear'
  label: string
}

type GitHubProjectRef = {
  owner: string
  ownerType: GitHubProjectOwnerType
  number: number
  host?: string
}

function githubProjectSourceKey(project: GitHubProjectRef): string {
  return [
    'github-project',
    project.ownerType,
    project.owner,
    project.number,
    project.host ?? ''
  ].join(':')
}

function parseGitHubProjectSourceKey(key: string): GitHubProjectRef | null {
  const [, ownerType, owner, number, host] = key.split(':')
  if ((ownerType !== 'user' && ownerType !== 'organization') || !owner || !Number(number)) {
    return null
  }
  return { ownerType, owner, number: Number(number), ...(host ? { host } : {}) }
}

/** Every source the user could pick: connected Jira sites and Linear workspaces, repositories, GitHub Projects. */
export function useControlPanelSources(): ControlPanelSource[] {
  const jiraSites = useAppStoreKey('jiraStatus', (status) => status.sites)
  const linearWorkspaces = useAppStoreKey('linearStatus', (status) => status.workspaces)
  const repos = useAppStoreKey('repos')
  const githubProjects = useAppStoreKey('settings', (settings) => settings?.githubProjects)
  useEffect(() => {
    void appStoreActions.checkJiraConnection()
    void appStoreActions.checkLinearConnection()
  }, [])
  return useMemo(() => {
    const sources: ControlPanelSource[] = []
    for (const site of jiraSites ?? []) {
      sources.push({
        key: `jira:${site.id}`,
        kind: 'jira',
        label: site.displayName || site.siteUrl
      })
    }
    for (const workspace of linearWorkspaces ?? []) {
      sources.push({
        key: `linear:${workspace.id}`,
        kind: 'linear',
        label: workspace.organizationName
      })
    }
    const projects = new Map<string, GitHubProjectRef>()
    for (const project of [
      ...(githubProjects?.pinned ?? []),
      ...(githubProjects?.recent ?? []),
      ...(githubProjects?.activeProject ? [githubProjects.activeProject] : [])
    ]) {
      projects.set(githubProjectSourceKey(project), project)
    }
    for (const [key, project] of projects) {
      sources.push({
        key,
        kind: 'github-project',
        label: `${project.owner} #${project.number}`
      })
    }
    for (const repo of repos) {
      sources.push({ key: `github-repo:${repo.id}`, kind: 'github-repo', label: repo.displayName })
    }
    return sources
  }, [githubProjects, jiraSites, linearWorkspaces, repos])
}

async function readSource(key: string): Promise<BoardTicket[]> {
  const state = useAppStore.getState()
  const [kind, ...rest] = key.split(':')
  const id = rest.join(':')
  if (kind === 'jira') {
    const site = state.jiraStatus.sites?.find((candidate) => candidate.id === id)
    const issues = await state.listJiraIssues('assigned', 50, { siteId: id })
    return issues
      .filter((issue) => issue.status.categoryKey !== 'done')
      .map((issue) => ({
        keys: [jiraTicketKey(issue.key)],
        provider: 'jira',
        label: issue.key,
        title: issue.title,
        url: issue.url,
        source: site?.displayName || issue.siteName || 'Jira'
      }))
  }
  if (kind === 'linear') {
    const result = await window.api.linear.listIssues({
      filter: 'assigned',
      limit: 50,
      workspaceId: id
    })
    return result.items
      .filter((issue) => issue.state.type !== 'completed' && issue.state.type !== 'canceled')
      .map((issue) => ({
        keys: [linearTicketKey(issue.identifier)],
        provider: 'linear',
        label: issue.identifier,
        title: issue.title,
        url: issue.url,
        source: issue.team.name
      }))
  }
  if (kind === 'github-repo') {
    const repo = state.repos.find((candidate) => candidate.id === id)
    if (!repo) {
      return []
    }
    const items =
      (await state.fetchWorkItems(repo.id, repo.path, 50, 'assignee:@me is:issue is:open')) ?? []
    return items
      .filter((item) => item.type === 'issue' && item.state === 'open')
      .map((item) => ({
        keys: [githubRepoTicketKey(repo.id, item.number), githubUrlTicketKey(item.url)].filter(
          (value): value is string => value !== null
        ),
        provider: 'github',
        label: `#${item.number}`,
        title: item.title,
        url: item.url,
        source: repo.displayName
      }))
  }
  if (kind === 'github-project') {
    const project = parseGitHubProjectSourceKey(key)
    if (!project) {
      return []
    }
    const result = await state.fetchProjectViewTable(
      { kind: 'local' },
      {
        owner: project.owner,
        ownerType: project.ownerType,
        projectNumber: project.number,
        ...(project.host ? { host: project.host } : {})
      }
    )
    if (!result.ok) {
      throw new Error(`${project.owner} #${project.number}: ${result.error.type}`)
    }
    const source = result.data.project.title
    return result.data.rows
      .filter(
        (row) =>
          row.itemType !== 'REDACTED' &&
          row.itemType !== 'PULL_REQUEST' &&
          row.content.state?.toUpperCase() !== 'CLOSED'
      )
      .map((row) => {
        const byUrl = row.content.url ? githubUrlTicketKey(row.content.url) : null
        return {
          keys: [byUrl ?? `github-project-item:${row.id}`],
          provider: 'github',
          label: row.content.number ? `#${row.content.number}` : 'Draft',
          title: row.content.title,
          url: row.content.url ?? result.data.project.url,
          source
        }
      })
  }
  return []
}

export type ControlPanelTickets = {
  tickets: BoardTicket[]
  loading: boolean
  errors: string[]
  refresh: () => void
}

/** Open tickets from the chosen sources; a failing source is reported and the rest still show. */
export function useControlPanelTickets(sourceKeys: readonly string[]): ControlPanelTickets {
  const [tickets, setTickets] = useState<BoardTicket[]>([])
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [nonce, setNonce] = useState(0)
  const keysSignature = sourceKeys.join('\n')
  useEffect(() => {
    let live = true
    const keys = keysSignature ? keysSignature.split('\n') : []
    setLoading(true)
    void Promise.allSettled(keys.map((key) => readSource(key))).then((results) => {
      if (!live) {
        return
      }
      const next: BoardTicket[] = []
      const failures: string[] = []
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          next.push(...result.value)
        } else {
          const reason =
            result.reason instanceof Error ? result.reason.message : String(result.reason)
          failures.push(`${keys[index]}: ${reason}`)
        }
      })
      setTickets(next)
      setErrors(failures)
      setLoading(false)
    })
    return () => {
      live = false
    }
  }, [keysSignature, nonce])
  const refresh = useCallback(() => setNonce((value) => value + 1), [])
  return { tickets, loading, errors, refresh }
}
