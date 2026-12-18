import { useState } from 'react'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { getRepoWorkspaceCreationTargetHint } from '@/lib/workspace/creation/project-host-workspace-target'

export function CreateTicket(): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  const [kind, setKind] = useState('')
  const [idea, setIdea] = useState('')
  const [draft, setDraft] = useState<{
    summary: string
    description: string
    possibleDuplicates?: string
  }>()
  const [created, setCreated] = useState<{ key: string; url: string }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const workspace = useAppStore((s) =>
    s.activeWorktreeId ? s.getKnownWorktreeById(s.activeWorktreeId) : undefined
  )
  const hostId = workspace?.hostId
  const remote = hostId?.startsWith('ssh:') || hostId?.startsWith('runtime:')

  async function submit(): Promise<void> {
    if (!hostId || !remote || !kind || !idea.trim() || busy || created) {
      return
    }
    const state = useAppStore.getState()
    setError('')
    if (long) {
      const repo = state.repos.find((item) => item.id === workspace?.repoId)
      if (!repo) {
        return
      }
      setOpen(false)
      state.openModal('new-workspace-composer', {
        initialRepoId: repo.id,
        initialWorkspaceTarget: getRepoWorkspaceCreationTargetHint(repo, state.projectHostSetups),
        prefilledName: idea.trim().split('\n')[0].slice(0, 80),
        autoSubmitLinkedTicketPrompt: true,
        prefilledNote: `Refine a new NDX ${kind} ticket. Read $HOME/Workspace/wandelbots/ndx-skills/skills/grilling/SKILL.md, refine-ticket/SKILL.md, create-ticket/SKILL.md and its template, and jira/SKILL.md (all under the same skills directory). Interview me one question at a time, with recommended answers, until the outcome, boundaries and success criteria are clear. Check for duplicates and show me the final ticket before asking for explicit approval to create it with the server's acli. Do not start implementation.\n\nMy rough description:\n${idea.trim()}`
      })
      return
    }
    setBusy(true)
    try {
      if (draft && window.api.jira.publishNdxTicket) {
        setCreated(
          await window.api.jira.publishNdxTicket({
            hostId,
            kind,
            summary: draft.summary,
            description: draft.description
          })
        )
      } else if (!draft && window.api.jira.draftNdxTicket) {
        setDraft(await window.api.jira.draftNdxTicket({ hostId, kind, description: idea }))
      } else {
        throw new Error(
          t('controlPanel.ticket.unavailable', 'Ticket creation is unavailable in this client.')
        )
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) {
          setOpen(next)
          if (!next) {
            setDraft(undefined)
            setCreated(undefined)
            setError('')
          }
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="toolbar">{t('controlPanel.ticket.create', 'Create ticket')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{t('controlPanel.ticket.title', 'Create an NDX ticket')}</DialogTitle>
        {!remote ? (
          <p>
            {t(
              'controlPanel.ticket.selectHost',
              'Select a workspace on ndx-orca to use its NDX skills and Jira login.'
            )}
          </p>
        ) : null}
        {created ? (
          <Button variant="link" onClick={() => void window.api.shell.openUrl(created.url)}>
            {created.key}
          </Button>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <div className="flex gap-2">
              <Button
                type="button"
                variant={long ? 'outline' : 'default'}
                disabled={busy}
                onClick={() => {
                  setLong(false)
                  setDraft(undefined)
                }}
              >
                {t('controlPanel.ticket.fast', 'Fast track')}
              </Button>
              <Button
                type="button"
                variant={long ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => {
                  setLong(true)
                  setDraft(undefined)
                }}
              >
                {t('controlPanel.ticket.long', 'Long track')}
              </Button>
            </div>
            <label>
              {t('controlPanel.ticket.kind', 'Ticket type')}{' '}
              <select
                value={kind}
                disabled={busy}
                onChange={(event) => {
                  setKind(event.target.value)
                  setDraft(undefined)
                }}
              >
                <option value="">{t('controlPanel.ticket.pickKind', 'Choose a type')}</option>
                {['Story', 'Bug', 'Prototype', 'Task'].map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
            {draft ? (
              <>
                <Input
                  aria-label={t('controlPanel.ticket.summary', 'Summary')}
                  maxLength={255}
                  value={draft.summary}
                  disabled={busy}
                  onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
                />
                <Textarea
                  aria-label={t('controlPanel.ticket.draft', 'Ticket draft')}
                  rows={10}
                  value={draft.description}
                  disabled={busy}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                />
                {draft.possibleDuplicates ? <p>{draft.possibleDuplicates}</p> : null}
              </>
            ) : (
              <Textarea
                aria-label={t('controlPanel.ticket.description', 'Rough description')}
                placeholder={t('controlPanel.ticket.paste', 'Paste your description')}
                rows={7}
                maxLength={16000}
                value={idea}
                disabled={busy}
                onChange={(event) => setIdea(event.target.value)}
              />
            )}
            {error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={
                busy ||
                !remote ||
                !kind ||
                !idea.trim() ||
                Boolean(draft && (!draft.summary.trim() || !draft.description.trim()))
              }
            >
              {busy
                ? t('controlPanel.ticket.working', 'Working…')
                : long
                  ? t('controlPanel.ticket.openWorkspace', 'Set up interview workspace')
                  : draft
                    ? t('controlPanel.ticket.publish', 'Create in Jira')
                    : t('controlPanel.ticket.generate', 'Generate draft')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
