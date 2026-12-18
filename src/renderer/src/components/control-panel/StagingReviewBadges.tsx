import { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { BoardWorkspace } from '../../../../shared/control-panel/agent-board'
import { parseGitHubIssueOrPRLink } from '../../../../shared/github/repositories/links'

export function StagingReviewBadges({
  pr
}: {
  pr: NonNullable<BoardWorkspace['pr']>
}): React.JSX.Element {
  const t = useTranslate()
  const repo = useAppStoreKey('repos', (repos) => repos.find((item) => item.id === pr.githubRepoId))
  const { number, url } = pr
  const [unresolved, setUnresolved] = useState(false)
  useEffect(() => {
    if (!repo || !url) {
      return
    }
    const link = parseGitHubIssueOrPRLink(url)
    if (link?.type !== 'pr' || link.number !== number) {
      return
    }
    let active = true
    const refresh = () => {
      void useAppStore
        .getState()
        .readPRComments(repo.path, number, {
          repoId: repo.id,
          prRepo: link.slug
        })
        .then((comments) => {
          if (active && comments) {
            setUnresolved(
              comments.some((comment) => comment.threadId && comment.isResolved === false)
            )
          }
        })
        .catch(() => undefined)
    }
    refresh()
    return () => {
      active = false
    }
  }, [repo, url, number])

  const approvedLabel = t('controlPanel.review.approved', 'Approved')
  const commentsLabel = t('controlPanel.review.openComments', 'Unresolved review comments')
  const failedLabel = t('controlPanel.review.ciFailed', 'CI failed')
  return (
    <span className="inline-flex gap-1.5">
      {pr.approved ? (
        <span role="img" title={approvedLabel} aria-label={approvedLabel}>
          ✅
        </span>
      ) : null}
      {unresolved ? (
        <span role="img" title={commentsLabel} aria-label={commentsLabel}>
          📝
        </span>
      ) : null}
      {pr.ciFailed ? (
        <span role="img" title={failedLabel} aria-label={failedLabel}>
          ❌
        </span>
      ) : null}
    </span>
  )
}
