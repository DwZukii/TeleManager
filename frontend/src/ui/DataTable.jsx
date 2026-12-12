import { Fragment, isValidElement, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react'
import { cn, focusRing } from './cn'
import { Button, IconButton } from './Button'
import { EmptyState, Skeleton } from './Misc'
import { useT } from '../i18n/useT'
import { sortRows } from './tableSort'
import { TONE_COLUMN, TONE_LABEL, TONE_WASH } from './tones'

// A `shrink` column's plain text gives way before the table has to scroll
// sideways: one line, cut short with an ellipsis, the full text on hover.
function clip(column, content) {
  if (!column.shrink || (typeof content !== 'string' && typeof content !== 'number')) return content
  return (
    <span className="line-clamp-1 break-all" title={content}>
      {content}
    </span>
  )
}

function cellOf(column, row) {
  if (column.render) return column.render(row)
  const value = row[column.key]
  return value == null || value === '' ? <span className="text-fg-subtle">—</span> : value
}

// How many tinted cells share a row in the phone strip. Four or more go two
// across, and four across when the row is wide enough for them.
const STRIP_COLS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' }

const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' }

/**
 * DataTable — one column definition, two layouts. A table from `md` up; below
 * that each row becomes a stacked item with the `primary` column as its title.
 *
 *   <DataTable
 *     label="Agents"
 *     rows={agents}
 *     rowKey="email"
 *     onRowClick={openAgent}
 *     columns={[
 *       { key: 'name', header: 'Agent', primary: true, sortable: true },
 *       { key: 'total', header: 'Total', numeric: true, sortable: true },
 *       { key: 'called', header: 'Called', numeric: true, hideOnMobile: true },
 *     ]}
 *     actions={(row) => <Button size="sm" variant="secondary">Revoke</Button>}
 *   />
 *
 * Column options:
 *   primary      the row's title on mobile, and the cell that opens the row
 *   numeric      right-aligned, tabular figures
 *   align        left | right | center (numeric implies right)
 *   sortable     header becomes a sort button; sorts on sortValue(row) or row[key]
 *   render(row)  custom cell content
 *   hideOnMobile left out of the stacked layout
 *   wide         takes a full row in the stacked layout (e.g. a select)
 *   mobileLabel  false hides the label in the stacked layout, for a control
 *                that already says what it is (still read out by screen readers)
 *   className    extra classes for the cell, e.g. a width
 *   shrink       for a text column (a name, an email) in a table that is
 *                tight for room: the text is cut short with an ellipsis
 *                before the table scrolls sideways. Give the cell a floor
 *                with className, e.g. 'min-w-28'. A custom cell has to be
 *                able to narrow by itself (Person takes `shrink` too).
 *   tone         for a column that counts one status: a faded wash of that
 *                status's colour down the column, and its label colour on
 *                the heading (getStatusMeta(kind, status).tone). On phones
 *                these columns become one strip of tinted cells in each row,
 *                with the row's other number columns above them in the same box
 *
 * Sorting is client-side, on the rows passed in. For server-paginated data,
 * pass `sort` and `onSortChange` to control it from outside instead.
 *
 * `expand` lets a row open to show more underneath, e.g. a manager's agents:
 *
 *   expand={{
 *     label: (row, open) => (open ? 'Hide agents' : 'Show 12 agents'),
 *     render: (row) => <AgentList manager={row} />,
 *     enabled: (row) => row.team > 0,   // optional; rows without it get no toggle
 *   }}
 */
export function DataTable({
  label,
  rows,
  columns,
  rowKey = 'id',
  onRowClick,
  actions,
  loading = false,
  loadingRows = 5,
  empty,
  initialSort,
  sort: controlledSort,
  onSortChange,
  expand,
  className,
}) {
  const t = useT()
  const [localSort, setLocalSort] = useState(initialSort ?? null)
  const sort = controlledSort !== undefined ? controlledSort : localSort
  const setSort = onSortChange ?? setLocalSort
  const [openKeys, setOpenKeys] = useState(() => new Set())

  const keyOf = (row) => (typeof rowKey === 'function' ? rowKey(row) : row[rowKey])
  const primary = columns.find((column) => column.primary) ?? columns[0]
  const secondary = columns.filter((column) => column !== primary && !column.hideOnMobile)
  // On phones, columns that each count one status (`tone`) are drawn together
  // as one strip of tinted cells, like the counters at the top of a page. The
  // table's other number columns sit above them in the same box, so a row's
  // figures read as one block instead of loose numbers.
  const boxed = secondary.some((column) => column.tone) ? secondary.filter((column) => column.tone || column.numeric) : []
  const listed = secondary.filter((column) => !boxed.includes(column))
  const cells = boxed.filter((column) => column.tone).length
  // Numbers line up in an even grid; names and phone numbers need their own
  // width, so a row with any text in it wraps instead of squeezing columns.
  const textual = listed.some((column) => !column.numeric && !column.wide)

  const sorted = useMemo(() => (onSortChange ? rows : sortRows(rows, columns, sort)), [rows, columns, sort, onSortChange])

  function toggleSort(column) {
    if (sort?.key !== column.key) {
      // Numbers are usually wanted biggest first; text A to Z.
      setSort({ key: column.key, dir: column.numeric ? 'desc' : 'asc' })
    } else {
      setSort({ key: column.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' })
    }
  }

  const canExpand = (row) => Boolean(expand) && (expand.enabled ? expand.enabled(row) : true)
  const isOpen = (row) => canExpand(row) && openKeys.has(keyOf(row))
  function toggleOpen(row) {
    const key = keyOf(row)
    setOpenKeys((keys) => {
      const next = new Set(keys)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }
  const columnCount = columns.length + (expand ? 1 : 0) + (actions ? 1 : 0)

  const showEmpty = !loading && sorted.length === 0
  const emptyNode =
    empty && typeof empty === 'object' && !isValidElement(empty) ? (
      <EmptyState {...empty} />
    ) : (
      empty ?? <EmptyState title={t('common.noResults')} />
    )

  function openRow(event, row) {
    // React bubbles clicks from portalled popovers (a Combobox list, a menu)
    // up to this row; those are not clicks on the row.
    if (!event.currentTarget.contains(event.target)) return
    // Clicks on a button, link or field inside the row do their own thing.
    if (event.target.closest('button, a, input, select, textarea, [role="menu"], [role="listbox"], [data-row-detail]')) return
    onRowClick?.(row)
  }

  function primaryContent(row) {
    const content = cellOf(primary, row)
    if (!onRowClick) return content
    return (
      <button
        type="button"
        onClick={() => onRowClick(row)}
        // A button is as wide as its text, so cap it at the row (plus its own
        // negative margin): a long name truncates instead of widening the page.
        className={cn(
          '-mx-1 max-w-[calc(100%+0.5rem)] rounded-control px-1 text-left font-medium text-fg hover:underline',
          focusRing
        )}
      >
        {content}
      </button>
    )
  }

  return (
    <div className={className} aria-busy={loading || undefined}>
      {/* ── md and up: a real table ─────────────────────────────────────── */}
      {/* `relative` keeps the screen-reader-only labels inside the scrolling box, so a wide table never widens the page. */}
      <div className="relative hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-sm">
          {label && <caption className="sr-only">{label}</caption>}
          <thead>
            <tr className="border-b border-line bg-sunken">
              {expand && (
                <th scope="col" className="h-10 w-10 pl-2 pr-0">
                  <span className="sr-only">{t('table.details')}</span>
                </th>
              )}
              {columns.map((column) => {
                const align = column.numeric ? 'right' : column.align ?? 'left'
                const active = sort?.key === column.key
                const SortIcon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn(
                      'h-10 font-medium',
                      // Numbers are short, so their columns sit a little closer together.
                      column.numeric ? 'px-3' : 'px-4',
                      column.tone ? [TONE_WASH[column.tone], TONE_LABEL[column.tone]] : 'text-fg-muted',
                      ALIGN[align],
                      column.className
                    )}
                  >
                    {column.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-control hover:text-fg',
                          active && 'text-fg',
                          // A heading long enough to wrap keeps to its column's side.
                          align === 'right' ? 'flex-row-reverse text-right' : 'text-left',
                          focusRing
                        )}
                      >
                        {column.header}
                        <SortIcon className={cn('size-3.5 shrink-0', !active && 'text-fg-subtle')} aria-hidden="true" />
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                )
              })}
              {actions && (
                <th scope="col" className="h-10 px-4 text-right font-medium text-fg-muted">
                  <span className="sr-only">{t('table.actions')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: loadingRows }, (_, i) => (
                <tr key={`loading-${i}`} className="border-b border-line last:border-0">
                  {expand && <td className="h-12 pl-2 pr-0" />}
                  {columns.map((column) => (
                    <td key={column.key} className={cn('h-12', column.numeric ? 'px-3' : 'px-4')}>
                      <Skeleton className={cn('h-4', column.numeric ? 'ml-auto w-10' : 'w-3/4')} />
                    </td>
                  ))}
                  {actions && <td className="h-12 px-4" />}
                </tr>
              ))}
            {!loading &&
              sorted.map((row) => (
                <Fragment key={keyOf(row)}>
                <tr
                  onClick={onRowClick ? (event) => openRow(event, row) : undefined}
                  className={cn(
                    'border-b border-line last:border-0',
                    onRowClick && 'cursor-pointer hover:bg-sunken/60'
                  )}
                >
                  {expand && (
                    <td className="h-12 py-2 pl-2 pr-0">
                      {canExpand(row) && (
                        <IconButton
                          size="sm"
                          icon={isOpen(row) ? ChevronDown : ChevronRight}
                          label={expand.label(row, isOpen(row))}
                          aria-expanded={isOpen(row)}
                          onClick={() => toggleOpen(row)}
                        />
                      )}
                    </td>
                  )}
                  {columns.map((column) => {
                    const align = column.numeric ? 'right' : column.align ?? 'left'
                    return (
                      <td
                        key={column.key}
                        className={cn(
                          'h-12 py-2 text-fg',
                          column.numeric ? 'px-3' : 'px-4',
                          ALIGN[align],
                          column.numeric && 'tabular-nums',
                          TONE_COLUMN[column.tone],
                          column.className
                        )}
                      >
                        {column === primary ? primaryContent(row) : clip(column, cellOf(column, row))}
                      </td>
                    )
                  })}
                  {actions && (
                    <td className="h-12 px-4 py-2 text-right">
                      <div className="inline-flex items-center justify-end gap-2">{actions(row)}</div>
                    </td>
                  )}
                </tr>
                {isOpen(row) && (
                  <tr className="border-b border-line bg-sunken/60 last:border-0">
                    <td colSpan={columnCount} className="py-4 pl-12 pr-4">
                      {expand.render(row)}
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
          </tbody>
        </table>
        {showEmpty && emptyNode}
      </div>

      {/* ── below md: stacked rows ──────────────────────────────────────── */}
      <div className="md:hidden">
        {loading && (
          <ul aria-label={t('table.loading')}>
            {Array.from({ length: loadingRows }, (_, i) => (
              <li key={i} className="space-y-2 border-b border-line px-4 py-3.5 last:border-0">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </li>
            ))}
          </ul>
        )}
        {!loading && sorted.length > 0 && (
          <ul aria-label={label}>
            {sorted.map((row) => {
              // A row may have no actions (null), and then gets no empty box.
              const rowActions = actions?.(row)
              return (
              <li
                key={keyOf(row)}
                onClick={onRowClick ? (event) => openRow(event, row) : undefined}
                className={cn(
                  'border-b border-line px-4 py-3.5 last:border-0',
                  onRowClick && 'cursor-pointer active:bg-sunken'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 text-base font-medium text-fg">{primaryContent(row)}</div>
                  {onRowClick && !actions && (
                    <ChevronRight className="mt-1 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                  )}
                </div>
                {listed.length > 0 && (
                  <dl
                    className={cn(
                      'mt-2 gap-y-2',
                      textual ? 'flex flex-wrap gap-x-6' : 'grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-x-3'
                    )}
                  >
                    {listed.map((column) => (
                      <div
                        key={column.key}
                        className={cn(
                          'flex min-w-0 flex-col',
                          textual && 'min-w-16 max-w-full',
                          column.wide && (textual ? 'basis-full' : 'col-span-full')
                        )}
                      >
                        <dt className={cn('text-xs', TONE_LABEL[column.tone] ?? 'text-fg-subtle', column.mobileLabel === false && 'sr-only')}>
                          {column.header}
                        </dt>
                        <dd className={cn('mt-auto pt-0.5 text-sm text-fg', column.numeric && 'tabular-nums')}>
                          {cellOf(column, row)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {boxed.length > 0 && (
                  <div className="@container mt-2.5">
                    {/* The 1px gap over a line-coloured background draws the dividers. */}
                    <dl className={cn('grid gap-px overflow-hidden rounded-control border border-line bg-line', STRIP_COLS[cells] ?? 'grid-cols-2 @2xs:grid-cols-4')}>
                      {boxed.map((column) =>
                        column.tone ? (
                          <div key={column.key} className={cn('flex min-w-0 flex-col px-2 py-1.5', TONE_WASH[column.tone])}>
                            <dt className={cn('text-xs', TONE_LABEL[column.tone])}>{column.header}</dt>
                            <dd className="mt-auto text-base font-medium tabular-nums text-fg">{cellOf(column, row)}</dd>
                          </div>
                        ) : (
                          <div key={column.key} className="col-span-full flex items-baseline justify-between gap-3 bg-surface px-2 py-1.5">
                            <dt className="text-xs text-fg-muted">{column.header}</dt>
                            <dd className="text-sm font-medium tabular-nums text-fg">{cellOf(column, row)}</dd>
                          </div>
                        )
                      )}
                    </dl>
                  </div>
                )}
                {rowActions && <div className="mt-3 flex flex-wrap gap-2">{rowActions}</div>}
                {canExpand(row) && (
                  <Button
                    variant="ghost"
                    size="lg"
                    icon={isOpen(row) ? ChevronDown : ChevronRight}
                    aria-expanded={isOpen(row)}
                    onClick={() => toggleOpen(row)}
                    className="-mx-3 mt-1 px-3 text-sm"
                  >
                    {expand.label(row, isOpen(row))}
                  </Button>
                )}
                {isOpen(row) && (
                  <div data-row-detail className="mt-1 cursor-default border-t border-line pt-3">
                    {expand.render(row)}
                  </div>
                )}
              </li>
              )
            })}
          </ul>
        )}
        {showEmpty && emptyNode}
      </div>
    </div>
  )
}

/**
 * Pagination — "1–25 of 700" with previous and next. `page` is 1-based.
 */
export function Pagination({ page, pageSize, total, onPageChange, className }) {
  const t = useT()
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)

  return (
    <nav
      aria-label={t('pagination.label')}
      className={cn('flex items-center justify-between gap-3 text-sm text-fg-muted', className)}
    >
      <p className="tabular-nums">
        {t('pagination.range', {
          from: from.toLocaleString(),
          to: to.toLocaleString(),
          total: total.toLocaleString(),
        })}
      </p>
      <div className="flex items-center gap-2">
        <span className="sr-only" aria-live="polite">
          {t('pagination.page', { page, pages })}
        </span>
        <Button
          variant="secondary"
          icon={ChevronLeft}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <span className="max-sm:sr-only">{t('common.previous')}</span>
        </Button>
        <Button
          variant="secondary"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          <span className="max-sm:sr-only">{t('common.next')}</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  )
}
