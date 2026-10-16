// components/StatementReceipt.tsx — tapping a Home "Recent" row (mini statement) or a Pre-Auth row opens the
// transaction's receipt, as the old app does (HomeLandingActivity1 / PreAuthFragment → PaymentReceiptDialog
// .bindMiniStatementData). Rendered with this app's own PaymentReceipt (the client's receipt design); the
// rows are the old dialog's, read from the statement row itself (no extra call):
//   Transaction No = req_num · Time = local_time · Date = local_date · Currency = acq_curr_code
//   Sender Name = cust_name · Transaction Type = txn_type · Merchant ID = acceptor_id · Terminal ID = term_id
//   (both hidden for CARDTOCARD) · Card No = card_num · Voucher No = QRVoucherNo in qr_data
//   · Trade Reference No = rrn · Tracing No = stan · Amount = txn_amount
// Failed = resp_code other than 0 / 00, with resp_desc. "Paid to" = to_cust_name.

import React from 'react';
import { Share } from 'react-native';
import PaymentReceipt, { orNA, ReceiptRow, receiptDate, receiptTime } from './PaymentReceipt';

export type StatementRow = Record<string, unknown>;

const s = (v: unknown) => (v == null ? '' : String(v).trim());

/** yyyyMMdd or ddMMyyyy — whichever the row carries. */
function date(raw: unknown): string {
  const x = s(raw).replace(/\D/g, '');
  if (x.length < 8) return 'NA';
  const y = Number(x.slice(0, 4));
  return receiptDate(x, y >= 1900 && y <= 2100 ? 'ymd' : 'dmy');
}

/** `QRVoucherNo` out of the old app's `qr_data` ("key=value" pairs, any separator). */
function voucher(qr: unknown): string {
  const m = /QRVoucherNo\W*([A-Za-z0-9]+)/.exec(s(qr));
  return m ? m[1] : '';
}

const CCY: Record<string, string> = { '840': 'USD', '590': 'PAB', '604': 'PEN', '978': 'EUR', '156': 'CNY', '356': 'INR' };

export function statementOk(t: StatementRow): boolean {
  const c = s(t.resp_code);
  return !c || c === '0' || c === '00';
}

export default function StatementReceipt({ txn, onClose }: { txn: StatementRow | null; onClose: () => void }) {
  if (!txn) return null;
  const type = s(txn.txn_type || txn.txn_name);
  const c2c = /cardtocard/i.test(type);
  const ok = statementOk(txn);
  const ccy = s(txn.acq_curr_code || txn.iss_curr_code);
  const card = s(txn.card_num);
  const rows: ReceiptRow[] = [
    ['Transaction No', orNA(txn.req_num || txn.txn_record_num)],
    ['Transaction Time', receiptTime(s(txn.local_time || txn.tran_time))],
    ['Transaction Date', date(txn.local_date || txn.tran_date)],
    ['Currency', CCY[ccy] || orNA(ccy)],
    ['Sender Name', orNA(txn.cust_name)],
    ['Transaction Type', orNA(type)],
    ...(c2c ? [] : ([['Merchant ID', orNA(txn.acceptor_id)], ['Terminal ID', orNA(txn.term_id)]] as ReceiptRow[])),
    ['Card No', orNA(card)],
    ['Voucher No', orNA(voucher(txn.qr_data))],
    ['Trade Refrence No', orNA(txn.rrn)],
    ['Tracing No', orNA(txn.stan)],
    ['Amount', orNA(txn.txn_amount)],
  ];
  const name = s(txn.to_cust_name) || 'NA';
  return (
    <PaymentReceipt
      visible
      ok={ok}
      message={ok ? undefined : s(txn.resp_desc) || 'The transaction was not approved.'}
      name={name}
      rows={rows}
      cardMask={card}
      onShare={() =>
        Share.share({
          message: `${ok ? 'Paid' : 'Failed'} · ${name} · ${CCY[ccy] || ccy || 'USD'} ${s(txn.txn_amount)}${txn.rrn ? ` · Ref ${s(txn.rrn)}` : ''}`,
        }).catch(() => {})
      }
      onDone={onClose}
      doneLabel="Close"
    />
  );
}
