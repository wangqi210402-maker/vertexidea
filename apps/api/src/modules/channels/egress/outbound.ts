import { fetchViaProxy } from './proxy-fetch.js'

/**
 * Channel-origin HTTP. Submit, poll, chat, and health use this client.
 * A null proxy means the channel is configured to connect directly.
 */
export class OutboundClient {
  constructor(private readonly proxyUrl: string | null) {}

  fetch(url: string, init?: RequestInit): Promise<Response> {
    return fetchViaProxy(url, init, this.proxyUrl)
  }
}

export function createOutboundClient(proxyUrl: string | null): OutboundClient {
  return new OutboundClient(proxyUrl)
}
