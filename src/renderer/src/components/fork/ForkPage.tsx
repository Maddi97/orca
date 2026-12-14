import { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useMobilePageEscape } from '@/components/mobile/use-mobile-page-escape'
import { RailPage, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { appStoreActions } from '@/store/actions'

const FORK_REPOSITORY = 'github.com/Maddi97/orca · custom'

/** Fork-only page: proves this build is Maddi97/orca, not upstream, and shows which build runs. */
export default function ForkPage(): React.JSX.Element {
  const t = useTranslate()
  const onClose = appStoreActions.closeForkPage
  const [version, setVersion] = useState<string | null>(null)
  useMobilePageEscape(onClose)
  useEffect(() => {
    let live = true
    void window.api.updater
      .getVersion()
      .then((v) => live && setVersion(v))
      .catch(() => live && setVersion(null))
    return () => {
      live = false
    }
  }, [])
  const title = t('auto.components.fork.ForkPage.title', 'Fork')
  return (
    <RailPage as="main" aria-label={title} data-fork-page="">
      <RailPageHeader
        title={title}
        close={{
          label: t('auto.components.fork.ForkPage.close', 'Close fork'),
          tooltip: t('auto.components.skills.SkillsPage.closeTooltip', 'Close · Esc'),
          onClose
        }}
      />
      <RailPageScroll as="section" className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        <div className="rail-page-row-gutter flex flex-col gap-3 py-6 text-sm">
          <p>
            {t(
              'auto.components.fork.ForkPage.intro',
              'This Orca is built from the Maddi97/orca fork. It follows each stable Orca release, with your own changes on top.'
            )}
          </p>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted-foreground">
              {t('auto.components.fork.ForkPage.version', 'Version')}
            </dt>
            <dd className="font-mono">{version ?? '…'}</dd>
            <dt className="text-muted-foreground">
              {t('auto.components.fork.ForkPage.repository', 'Repository')}
            </dt>
            <dd className="font-mono">{FORK_REPOSITORY}</dd>
          </dl>
        </div>
      </RailPageScroll>
    </RailPage>
  )
}
