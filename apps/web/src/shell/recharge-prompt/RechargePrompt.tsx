import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Dialog } from '@vertexidea/ui'
import logo from './recharge-logo.svg'
import still from './recharge-empty.png'
import styles from './recharge-prompt.module.css'

export type RechargeNotice = {
  balance: number | null
  cost: number | null
}

type RechargePromptContextValue = {
  requestRecharge: (notice: RechargeNotice) => void
}

const RechargePromptContext = createContext<RechargePromptContextValue | null>(
  null,
)

function pointsLabel(value: number): string {
  return value.toLocaleString('zh-CN')
}

function copyFor(notice: RechargeNotice | null): {
  title: string
  description: string
} {
  const balance = notice?.balance
  const cost = notice?.cost
  const empty = balance == null || balance <= 0
  const priced = cost != null && cost > 0
  if (empty && priced) {
    return {
      title: '还没有积分',
      description: `这次大约需要 ${pointsLabel(cost)} 积分，账户里还没有。充值后即可继续生成。`,
    }
  }
  if (empty) {
    return {
      title: '还没有积分',
      description: '当前没有可用积分。充值后即可继续生成图片和视频。',
    }
  }
  if (priced) {
    return {
      title: '积分不够',
      description: `这次大约需要 ${pointsLabel(cost)} 积分，账户里还有 ${pointsLabel(balance)}。充值后即可继续。`,
    }
  }
  return {
    title: '积分不够',
    description: '积分不够完成本次操作。充值后即可继续生成。',
  }
}

export function RechargePromptProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<RechargeNotice | null>(null)

  const requestRecharge = useCallback((next: RechargeNotice) => {
    setNotice(next)
    setOpen(true)
  }, [])

  const close = useCallback(() => setOpen(false), [])

  const goRecharge = useCallback(() => {
    setOpen(false)
    void navigate('/wallet/recharge')
  }, [navigate])

  const value = useMemo(() => ({ requestRecharge }), [requestRecharge])
  const text = copyFor(open ? notice : null)

  return (
    <RechargePromptContext.Provider value={value}>
      {children}
      <Dialog
        open={open}
        title={text.title}
        description={text.description}
        onClose={close}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={close}>
              以后再说
            </Button>
            <Button type="button" variant="primary" onClick={goRecharge}>
              去充值
            </Button>
          </>
        }
      >
        <div className={styles.sheet}>
          <img className={styles.logo} src={logo} alt="顶点创想" />
          <img
            className={styles.figure}
            src={still}
            alt="雪人捧着空钱包，一枚蓝片正在滑走"
          />
        </div>
      </Dialog>
    </RechargePromptContext.Provider>
  )
}

export function useRechargePromptOptional(): RechargePromptContextValue | null {
  return useContext(RechargePromptContext)
}
