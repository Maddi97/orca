import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Worktree } from '../../../../shared/worktree/types'

/** The workspace the user is in, so board actions run on its host. */
export function useActiveWorkspace(): Worktree | undefined {
  const activeId = useAppStoreKey('activeWorktreeId')
  const worktreesByRepo = useAppStoreKey('worktreesByRepo')
  return useMemo(
    () =>
      activeId
        ? Object.values(worktreesByRepo)
            .flat()
            .find((worktree) => worktree.id === activeId)
        : undefined,
    [activeId, worktreesByRepo]
  )
}
