import { ListFilter } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { ControlPanelSource } from './use-control-panel-tickets'

const KIND_ORDER: ControlPanelSource['kind'][] = ['jira', 'github-project', 'linear', 'github-repo']

/** Multi-select of the sources whose open tickets fill the agent board's To do column. */
export function ControlPanelSourcePicker({
  sources,
  selected,
  onChange
}: {
  sources: readonly ControlPanelSource[]
  selected: readonly string[]
  onChange: (next: string[]) => void
}): React.JSX.Element {
  const t = useTranslate()
  const kindLabel: Record<ControlPanelSource['kind'], string> = {
    jira: t('controlPanel.sources.jira', 'Jira (assigned to you)'),
    'github-project': t('controlPanel.sources.githubProject', 'GitHub Projects'),
    linear: t('controlPanel.sources.linear', 'Linear (assigned to you)'),
    'github-repo': t('controlPanel.sources.githubRepo', 'GitHub issues (assigned to you)')
  }
  const toggle = (key: string): void =>
    onChange(selected.includes(key) ? selected.filter((each) => each !== key) : [...selected, key])
  const groups = KIND_ORDER.map((kind) => ({
    kind,
    items: sources.filter((source) => source.kind === kind)
  })).filter((group) => group.items.length > 0)
  const shown = selected.filter((key) => sources.some((source) => source.key === key)).length

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="toolbar">
          <ListFilter className="size-3.5" />
          {t('controlPanel.sources.button', 'Sources ({{count}})', { count: shown })}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <div className="max-h-96 overflow-y-auto scrollbar-sleek">
          {groups.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              {t(
                'controlPanel.sources.none',
                'Connect Jira, Linear or GitHub in Tasks to pick ticket sources.'
              )}
            </p>
          ) : null}
          {groups.map((group, index) => (
            <div key={group.kind}>
              {index > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuLabel>{kindLabel[group.kind]}</DropdownMenuLabel>
              {group.items.map((source) => (
                <DropdownMenuCheckboxItem
                  key={source.key}
                  checked={selected.includes(source.key)}
                  onCheckedChange={() => toggle(source.key)}
                  onSelect={(event) => event.preventDefault()}
                >
                  <span className="truncate">{source.label}</span>
                </DropdownMenuCheckboxItem>
              ))}
            </div>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
