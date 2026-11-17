import type { ModulePageProps } from '../../registry'
import { LedgerPage } from './LedgerPage'
import { OrdersPage } from './OrdersPage'
import { PayPage } from './PayPage'
import { RechargePage } from './RechargePage'
import { WalletHome } from './WalletHome'

export default function WalletPage({ featureId }: ModulePageProps) {
  if (featureId === 'recharge') return <RechargePage />
  if (featureId === 'pay') return <PayPage />
  if (featureId === 'ledger') return <LedgerPage />
  if (featureId === 'orders') return <OrdersPage />
  return <WalletHome />
}
