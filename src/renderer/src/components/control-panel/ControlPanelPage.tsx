import { useCallback } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useMobilePageEscape } from '@/components/mobile/use-mobile-page-escape'
import { RailPage, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import type {
  ControlPanelExternalBoard,
  ControlPanelSettings
} from '../../../../shared/settings/fork-settings'
import { AgentBoard } from './AgentBoard'
import { ExternalBoard } from './ExternalBoard'
import { useControlPanelSources } from './use-control-panel-tickets'

const EMPTY_SOURCES: string[] = []
const EXTERNAL_BOARDS: readonly ControlPanelExternalBoard[] = ['none', 'jira', 'github-project']

function isExternalBoard(value: string): value is ControlPanelExternalBoard {
  return EXTERNAL_BOARDS.some((board) => board === value)
}

/** Fork-only page: an optional team board (Jira or GitHub Project) above the agent board. */
export default function ControlPanelPage(): React.JSX.Element {
  const t = useTranslate()
  const onClose = appStoreActions.closeControlPanelPage
  useMobilePageEscape(onClose)
  const config = useAppStore((s) => s.settings?.controlPanel)
  const sources = useControlPanelSources()
  const externalBoard = config?.externalBoard ?? 'none'
  const update = useCallback(
    (patch: Partial<ControlPanelSettings>) => {
      void appStoreActions.updateSettings({ controlPanel: { ...config, ...patch } })
    },
    [config]
  )
  const title = t('controlPanel.title', 'Control Panel')

  return (
    <RailPage as="main" aria-label={title} data-control-panel-page="">
      <RailPageHeader
        title={title}
        close={{
          label: t('controlPanel.close', 'Close control panel'),
          tooltip: t('auto.components.skills.SkillsPage.closeTooltip', 'Close · Esc'),
          onClose
        }}
      />
      <RailPageScroll as="section" className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        <div className="rail-page-row-gutter flex flex-col gap-6 py-5">
          <section
            className="flex flex-col gap-3"
            aria-label={t('controlPanel.teamBoard', 'Team board')}
          >
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">{t('controlPanel.teamBoard', 'Team board')}</h2>
              <ToggleGroup
                type="single"
                variant="outline"
                size="xs"
                className="ml-auto"
                value={externalBoard}
                onValueChange={(value) => {
                  if (isExternalBoard(value)) {
                    update({ externalBoard: value })
                  }
                }}
              >
                <ToggleGroupItem value="none">
                  {t('controlPanel.board.none', 'Hidden')}
                </ToggleGroupItem>
                <ToggleGroupItem value="jira">
                  {t('controlPanel.board.jira', 'Jira')}
                </ToggleGroupItem>
                <ToggleGroupItem value="github-project">
                  {t('controlPanel.board.githubProject', 'GitHub Project')}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
            <ExternalBoard
              board={externalBoard}
              jiraJql={config?.jiraJql ?? ''}
              onJiraJqlChange={(jiraJql) => update({ jiraJql })}
            />
          </section>
          <AgentBoard
            sources={sources}
            selectedSources={config?.sources ?? EMPTY_SOURCES}
            onSelectedSourcesChange={(next) => update({ sources: next })}
          />
        </div>
      </RailPageScroll>
    </RailPage>
  )
}
