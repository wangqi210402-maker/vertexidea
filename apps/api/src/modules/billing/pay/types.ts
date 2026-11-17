import type { PayChannel } from '@vertexidea/shared'

export type PayPrecreate = {
  codeUrl: string
  providerTradeNo: string | null
}

export type ChannelSnapshot =
  | { state: 'pending' }
  | { state: 'scanned' }
  | { state: 'paid'; amountFen: number; providerTradeNo: string | null }
  | { state: 'closed' }
  | { state: 'not_found' }
  | { state: 'failed'; reason: string }

export type PayGateway = {
  channel: PayChannel
  available: boolean
  precreate(input: {
    orderId: string
    amountFen: number
    subject: string
    expiresAt: Date
  }): Promise<PayPrecreate>
  query(orderId: string): Promise<ChannelSnapshot>
  close(orderId: string): Promise<void>
}

export class PayGatewayError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PayGatewayError'
  }
}

export function closedGateway(channel: PayChannel): PayGateway {
  return {
    channel,
    available: false,
    precreate() {
      return Promise.reject(new PayGatewayError('unavailable'))
    },
    query() {
      return Promise.reject(new PayGatewayError('unavailable'))
    },
    close() {
      return Promise.reject(new PayGatewayError('unavailable'))
    },
  }
}
