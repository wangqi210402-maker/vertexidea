import {
  ADMIN_LEDGER_FLOW_LABEL,
  classifyAdminLedger,
  type PointsLedgerEntry,
} from '@vertexidea/shared'
import { formatDateTime } from '../../lib/datetime'
import styles from './wallet.module.css'

function dash(value: string): string {
  return value.trim() ? value : '—'
}

/** User ledger rows, same columns as the admin points flow except the account. */
export function PointsFlowTable({ rows }: { rows: PointsLedgerEntry[] }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>时间</th>
            <th>类别</th>
            <th>项目名称</th>
            <th>类目</th>
            <th>变动</th>
            <th>余额</th>
            <th>备注</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const view = classifyAdminLedger(row)
            return (
              <tr key={row.id}>
                <td className={styles.cellMeta}>{formatDateTime(row.createdAt)}</td>
                <td>{ADMIN_LEDGER_FLOW_LABEL[view.flow]}</td>
                <td>
                  <span className={styles.cellTitle}>{view.projectName}</span>
                </td>
                <td className={styles.cellMeta}>{dash(view.itemName)}</td>
                <td>
                  <span className={row.delta >= 0 ? styles.deltaPos : styles.deltaNeg}>
                    {row.delta > 0 ? '+' : ''}
                    {row.delta.toLocaleString('zh-CN')}
                  </span>
                </td>
                <td className={styles.mono}>
                  {row.balanceAfter.toLocaleString('zh-CN')}
                </td>
                <td className={`${styles.cellMeta} ${styles.noteCell}`}>
                  {view.note ?? '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
