import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { execCommand } from '../ssh/remote-exec/remote-exec-command'
import { quotePosixShell as quote } from '../../shared/shell/launch/shell-argument-quoting'
import { workspaceJiraConnection, workspaceJiraHostname } from './workspace-acli'

const kind = lazyZodSchema(() => z.enum(['Story', 'Bug', 'Prototype', 'Task']))
const draft = lazyZodSchema(() =>
  z.object({
    summary: z.string().trim().min(1).max(255),
    description: z.string().trim().min(1).max(28000)
  })
)
const request = lazyZodSchema(() =>
  z.object({
    hostId: z.string(),
    kind,
    description: z.string().trim().min(1).max(16000)
  })
)
const skills = '$HOME/Workspace/wandelbots/ndx-skills/skills'

export async function draftNdxTicket(input: unknown) {
  const { hostId, kind: type, description } = request.parse(input)
  const signal = AbortSignal.timeout(120000)
  const connection = await workspaceJiraConnection(hostId, signal)
  const read = (file: string) => execCommand(connection, `cat "${skills}/${file}"`, { signal })
  const [skill, template, existing] = await Promise.all([
    read('create-ticket/SKILL.md'),
    read('create-ticket/templates/ticket.md'),
    execCommand(
      connection,
      `acli jira workitem search --jql ${quote('project = NDX AND updated >= -90d ORDER BY updated DESC')} --limit 50 --json`,
      { signal }
    )
  ])
  const prompt = `Draft one NDX ${type} only. Apply the NDX create-ticket skill and template below to this draft-only step. Do not write to Jira or implement. Do not invent missing information; mark it as needing input. Flag any similar issues from the supplied search results in a separate possibleDuplicates string. Return only JSON with summary, description, possibleDuplicates.\n\n${skill}\n\n${template}\n\nSearch results:\n${existing.slice(0, 40000)}\n\nUser description:\n${description}`
  const output = await execCommand(
    connection,
    `cd "$HOME/Workspace/wandelbots" && OPENCODE_PERMISSION=${quote(JSON.stringify({ '*': 'deny' }))} opencode run --format json ${quote(prompt)}`,
    { signal, timeoutMs: 120000 }
  )
  let text = ''
  for (const line of output.split('\n').filter(Boolean)) {
    const event = z
      .object({ type: z.string(), part: z.object({ text: z.string() }).optional() })
      .safeParse(JSON.parse(line))
    if (event.success && event.data.type === 'text') {
      text += event.data.part?.text ?? ''
    }
  }
  return draft
    .extend({ possibleDuplicates: z.string().optional() })
    .parse(JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')))
}

export async function publishNdxTicket(input: unknown) {
  const {
    hostId,
    kind: type,
    summary,
    description
  } = draft.extend({ hostId: z.string(), kind }).parse(input)
  const signal = AbortSignal.timeout(30000)
  const connection = await workspaceJiraConnection(hostId, signal)
  const hostname = await workspaceJiraHostname(connection, signal)
  const adf = JSON.stringify({
    type: 'doc',
    version: 1,
    content: description
      .split('\n')
      .map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] }))
  })
  const output = await execCommand(
    connection,
    `acli jira workitem create --project NDX --type ${quote(type)} --summary ${quote(summary)} --description ${quote(adf)} --json`,
    { signal }
  )
  const key = /\bNDX-\d+\b/.exec(output)?.[0]
  if (!key) {
    throw new Error('Jira did not return a ticket key. Check Jira before retrying.')
  }
  return { key, url: `https://${hostname}/browse/${key}` }
}
