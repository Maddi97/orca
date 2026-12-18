import { expect, it } from 'vitest'
import { resolveQuickCreateLinkedWorkItemPrompt } from './linked-work-item-context'

it('sends the kickoff only for an explicitly opted-in ticket launch', () => {
  const ticket = { number: 42, url: 'https://github.com/acme/app/issues/42' }
  const note = 'Ask for approval before implementation.'
  const kickoff = `${note}\n\n${ticket.url}`
  expect(resolveQuickCreateLinkedWorkItemPrompt(ticket, note)).toEqual({
    prompt: '',
    draftPrompt: kickoff
  })
  expect(resolveQuickCreateLinkedWorkItemPrompt(ticket, note, true)).toEqual({
    prompt: kickoff,
    draftPrompt: null
  })
  expect(resolveQuickCreateLinkedWorkItemPrompt(null, note, true)).toEqual({
    prompt: note,
    draftPrompt: null
  })
})
