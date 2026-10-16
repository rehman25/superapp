// services/upiSocket.ts — the old app's `AdditionalProcessingSocket`, in RN's WebSocket.
//
// The Pay screen shows a customer-presented QR; nothing is sent when the merchant scans it. Instead the
// switch pushes `{ request_type: "push_additional_processing_data", device_id, token, qr_code_type,
// qr_code_payload, txn_amount, txn_currency, merchant_name }` over `wss://…/ws` (Bearer = the Samilgo
// access token), and the customer accepts or rejects it (`cards.answerPayment`). Other messages are
// ignored, exactly as the old listener does. The old OkHttp client pinged every 20 s to survive the load
// balancer's idle timeout; RN's WebSocket exposes no ping, so the socket is simply reopened while the
// screen is mounted whenever it drops.

import { ENV } from '../config/env';
import { getAuthToken } from '../api/httpClient';
import type { AdditionalProcessingPush } from './cards';

export type SocketState = 'connecting' | 'open' | 'closed';

export interface UpiSocket {
  close(): void;
}

export function openUpiSocket(onPush: (push: AdditionalProcessingPush) => void, onState?: (s: SocketState) => void): UpiSocket {
  let ws: WebSocket | null = null;
  let alive = true;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let backoff = 1000;

  const connect = () => {
    if (!alive) return;
    onState?.('connecting');
    const token = getAuthToken();
    // RN's WebSocket takes extra headers as the third argument (not in the DOM typing)
    const sock = new (WebSocket as any)(ENV.UPI_WS_URL, undefined, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }) as WebSocket;
    ws = sock;
    sock.onopen = () => {
      backoff = 1000;
      onState?.('open');
    };
    sock.onmessage = ev => {
      try {
        const push = JSON.parse(String(ev.data));
        if (push?.request_type === 'push_additional_processing_data') onPush(push as AdditionalProcessingPush);
      } catch {
        /* not JSON — the old listener logs and ignores */
      }
    };
    const reopen = () => {
      if (sock !== ws) return;
      ws = null;
      onState?.('closed');
      if (!alive) return;
      retry = setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 15000);
    };
    sock.onerror = () => {
      /* onclose follows */
    };
    sock.onclose = reopen;
  };

  connect();

  return {
    close() {
      alive = false;
      if (retry) clearTimeout(retry);
      const s = ws;
      ws = null;
      try {
        s?.close(1000, 'User left QR page');
      } catch {
        /* already closed */
      }
    },
  };
}
