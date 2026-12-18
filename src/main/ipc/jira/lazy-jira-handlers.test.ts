import { beforeEach, expect, it, vi } from 'vitest'
import type * as LazyIpcHandleGroup from '../lazy-ipc-handle-group'

type Listener = (event: unknown, ...args: unknown[]) => unknown

type Group = { channels: readonly string[]; load: (ipc: unknown) => Promise<void> }

const { handlers, groups } = vi.hoisted(() => {
  const groups: Group[] = []
  return { handlers: new Map<string, Listener>(), groups }
})

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/orca-test', on: vi.fn(), isPackaged: false },
  ipcMain: {
    handle: (channel: string, listener: Listener) => {
      if (handlers.has(channel)) {
        throw new Error(`Attempted to register a second handler for '${channel}'`)
      }
      handlers.set(channel, listener)
    },
    removeHandler: (channel: string) => handlers.delete(channel)
  }
}))

vi.mock('../lazy-ipc-handle-group', async (importOriginal) => {
  const actual = await importOriginal<typeof LazyIpcHandleGroup>()
  return {
    ...actual,
    registerLazyIpcHandleGroup: (
      channels: readonly string[],
      load: (ipc: unknown) => Promise<void>
    ) => {
      groups.push({ channels, load })
      actual.registerLazyIpcHandleGroup(channels, load)
    }
  }
})

beforeEach(() => {
  handlers.clear()
  groups.length = 0
})

it('registers every Jira channel exactly once at startup', async () => {
  const { JIRA_IPC_CHANNELS, registerLazyJiraHandlers } = await import('./lazy-jira-handlers')

  expect(() => registerLazyJiraHandlers({ getSettings: vi.fn() })).not.toThrow()
  expect([...handlers.keys()].sort()).toEqual([...new Set(JIRA_IPC_CHANNELS)].sort())
  expect(new Set(JIRA_IPC_CHANNELS).size).toBe(JIRA_IPC_CHANNELS.length)
})

it('loads a real handler for every declared Jira channel', async () => {
  const { JIRA_IPC_CHANNELS, registerLazyJiraHandlers } = await import('./lazy-jira-handlers')
  registerLazyJiraHandlers({ getSettings: vi.fn() })

  const covered = new Set<string>()
  for (const { channels, load } of groups) {
    const loaded = new Set<string>()
    await load({ handle: (channel: string) => loaded.add(channel) })
    for (const channel of channels) {
      expect(loaded, channel).toContain(channel)
      covered.add(channel)
    }
  }

  expect([...covered].sort()).toEqual([...JIRA_IPC_CHANNELS].sort())
})
