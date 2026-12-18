import { getRuntimeEnvironmentRegistryRoot } from '../ipc/runtime-environments/catalog/runtime-environment-registry-root'
import {
  requireManagedOrcadEnvironment,
  resolveLinkedOrcadContext
} from '../managed-server/lifecycle/orcad-managed-runtime-context'
import { getSshConnectionManager } from '../ssh/targets/ssh-target-registry'
import { execCommand } from '../ssh/remote-exec/remote-exec-command'
import { quotePosixShell } from '../../shared/shell/launch/shell-argument-quoting'
import { mapJiraIssue } from './jira-issue-mapping'
import { asRecord } from './jira-record-pages'

export async function searchWorkspaceJira(hostId: string, jql: string) {
  if (
    typeof hostId !== 'string' ||
    typeof jql !== 'string' ||
    jql.length > 10_000 ||
    jql.includes('\0')
  ) {
    throw new Error('Invalid Jira search')
  }
  const signal = AbortSignal.timeout(30_000)
  const connection = await workspaceJiraConnection(hostId, signal)
  const hostname = await workspaceJiraHostname(connection, signal)
  return readWorkspaceJira(connection, hostId, hostname, jql, signal)
}

export async function workspaceJiraConnection(hostId: string, signal: AbortSignal) {
  const connection = hostId.startsWith('runtime:')
    ? await (async () => {
        const { environment, deployment } = await requireManagedOrcadEnvironment(
          getRuntimeEnvironmentRegistryRoot(),
          hostId.slice(8)
        )
        return (await resolveLinkedOrcadContext(environment, deployment, signal)).connection
      })()
    : hostId.startsWith('ssh:')
      ? getSshConnectionManager()?.getConnection(hostId.slice(4))
      : undefined
  if (!connection) {
    throw new Error('Connect to the workspace server to use its Jira login.')
  }
  return connection
}

export async function workspaceJiraHostname(
  connection: Awaited<ReturnType<typeof workspaceJiraConnection>>,
  signal: AbortSignal
) {
  const auth = await execCommand(connection, 'LC_ALL=C acli jira auth status', { signal })
  const hostname = /^\s*Site:\s*([a-z0-9][a-z0-9.-]*\.atlassian\.net)\s*$/im.exec(auth)?.[1]
  if (!hostname) {
    throw new Error('Sign in to Jira with acli on the workspace server.')
  }
  return hostname
}

async function readWorkspaceJira(
  connection: Awaited<ReturnType<typeof workspaceJiraConnection>>,
  hostId: string,
  hostname: string,
  jql: string,
  signal: AbortSignal
) {
  const site = {
    id: `acli:${hostId}:${hostname}`,
    siteUrl: `https://${hostname}`,
    email: '',
    displayName: hostname,
    accountId: ''
  }
  const query = jql.trim() || 'assignee = currentUser() ORDER BY updated DESC'
  const raw: unknown = JSON.parse(
    await execCommand(
      connection,
      `acli jira workitem search --jql ${quotePosixShell(query)} --limit 100 --json`,
      { signal }
    )
  )
  if (!Array.isArray(raw)) {
    throw new Error('Unexpected Jira response from acli.')
  }
  return raw.flatMap((row: unknown) => {
    const record = asRecord(row)
    if (typeof record.key !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/i.test(record.key)) {
      return []
    }
    const fields = asRecord(record.fields)
    return [
      mapJiraIssue(site, {
        ...record,
        fields: { ...fields, project: fields.project ?? { key: record.key.split('-')[0] } }
      })
    ]
  })
}
