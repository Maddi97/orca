import { cn } from '@/lib/class-names'

export type KanbanColumn<T> = {
  id: string
  title: string
  /** Short explanation under the title, e.g. what puts a card here. */
  hint?: string
  items: readonly T[]
  accentClassName?: string
  onDragOver?: React.DragEventHandler<HTMLElement>
  onDrop?: React.DragEventHandler<HTMLElement>
}

/** A read-only Kanban: fixed-width lanes side by side, each scrolling its own cards. */
export function KanbanBoard<T>({
  columns,
  getKey,
  renderCard,
  emptyLabel,
  className
}: {
  columns: readonly KanbanColumn<T>[]
  getKey: (item: T) => string
  renderCard: (item: T) => React.ReactNode
  emptyLabel: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('flex min-h-0 gap-3 overflow-x-auto pb-2 scrollbar-sleek', className)}>
      {columns.map((column) => (
        <section
          key={column.id}
          onDragOver={column.onDragOver}
          onDrop={column.onDrop}
          data-kanban-column={column.id}
          aria-label={column.title}
          className="flex max-h-full w-72 shrink-0 flex-col rounded-lg border border-border bg-muted/30"
        >
          <header className="flex flex-col gap-0.5 border-b border-border px-3 py-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'size-2 shrink-0 rounded-full bg-muted-foreground/50',
                  column.accentClassName
                )}
              />
              <h3 className="flex-1 truncate text-[13px] font-semibold">{column.title}</h3>
              <span className="text-xs tabular-nums text-muted-foreground">
                {column.items.length}
              </span>
            </div>
            {column.hint ? (
              <p className="text-[11px] text-muted-foreground">{column.hint}</p>
            ) : null}
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 scrollbar-sleek">
            {column.items.length === 0 ? (
              <p className="px-1 py-3 text-center text-xs text-muted-foreground">{emptyLabel}</p>
            ) : (
              column.items.map((item) => <div key={getKey(item)}>{renderCard(item)}</div>)
            )}
          </div>
        </section>
      ))}
    </div>
  )
}

export function KanbanCardButton({
  onClick,
  title,
  children,
  highlight = false
}: {
  onClick: () => void
  title?: string
  children: React.ReactNode
  highlight?: boolean
}): React.JSX.Element {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'flex w-full flex-col gap-1 rounded-md border bg-background px-3 py-2 text-left text-[13px] shadow-xs transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        highlight ? 'border-question-card-border' : 'border-border'
      )}
    >
      {children}
    </button>
  )
}
