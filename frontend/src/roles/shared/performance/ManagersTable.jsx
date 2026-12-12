import { useState } from 'react'
import { Search } from 'lucide-react'
import { Card, DataTable, EmptyState, Input, Person } from '../../../ui'
import { useT } from '../../../i18n/useT'

/** ManagersTable — the Managers tab on Performance: team size and unassigned pool. */
export default function ManagersTable({ managerStats }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const rows = q
    ? managerStats.filter((m) => m.email.toLowerCase().includes(q) || (m.full_name || '').toLowerCase().includes(q))
    : managerStats

  return (
    <Card>
      <div className="border-b border-line p-3 sm:p-4">
        <Input
          icon={Search}
          type="search"
          aria-label={t('perf.searchManagers')}
          placeholder={t('perf.searchManagers')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="sm:max-w-xs"
        />
      </div>
      <DataTable
        label={t('perf.managers')}
        rows={rows}
        rowKey="email"
        initialSort={{ key: 'total_agents', dir: 'desc' }}
        columns={[
          {
            key: 'email',
            header: t('perf.manager'),
            primary: true,
            sortable: true,
            render: (m) => <Person name={m.full_name} email={m.email} showEmail={false} />,
          },
          { key: 'total_agents', header: t('perf.teamSize'), numeric: true, sortable: true },
          { key: 'unassigned_pool', header: t('perf.pool'), numeric: true, sortable: true },
        ]}
        empty={<EmptyState title={t('perf.noManagers')} />}
      />
    </Card>
  )
}
