// components/MerchantReceipt.tsx — the receipt after a merchant QR payment (old PurchaseFragment /
// QRUrlFragment.showPaymentDialog data), drawn by the shared `PaymentReceipt` so it looks exactly like the
// card-to-card one (client's screenshot, 2026-10-06).
//
// Data, as the old dialog fills it: Transaction No / Time / Date from `txn_info.req_id / local_time / local_date`
// (mapp_card_purchase) or `msgInfo.msgID / timeStamp` (yyyyMMddHHmmss, UMPS payments) · Sender Name · Merchant ID ·
// Terminal ID · Transaction Type (`trxInfo.txnType`) · Card No · Voucher No (`qrcVoucherNo`) · Trade Reference No
// (`retrievalReferenceNumber`) · Tracing No (`settlementKey.systemTraceAuditNumber`) · Billing Amount when the
// merchant's currency is not 840 · Tip (when one was added) · Amount. "Payment Successful" only for `ok`.

import React from 'react';
import { Share } from 'react-native';
import PaymentReceipt, { orNA, ReceiptRow, receiptDate, receiptTime } from './PaymentReceipt';
import { showToast } from './AppModal';
import type { MerchantPayResult } from '../services/merchantPay';

function when(r: MerchantPayResult): { no: string; date: string; time: string } {
  const t = r.txnInfo;
  if (t?.local_time) return { no: orNA(t.req_id), date: receiptDate(t.local_date, 'dmy'), time: receiptTime(t.local_time) };
  const ts = String(r.msgInfo?.timeStamp || '');
  return { no: orNA(r.msgInfo?.msgID || r.trxInfo?.qrcVoucherNo), date: receiptDate(ts, 'ymd'), time: receiptTime(ts, 8) };
}

interface Props {
  result: MerchantPayResult | null;
  merchantName: string;
  merchantId: string;
  terminalId: string;
  senderName: string;
  maskedCard: string;
  /** what was paid (base + tip), already formatted to 2 decimals */
  total: string;
  /** the tip part; 0 hides the Tip row (the H5 path has no tip) */
  tip: number;
  /** wallet currency letters for the "Currency" row */
  currency: string;
  onDone: () => void;
}

export default function MerchantReceipt({ result, merchantName, merchantId, terminalId, senderName, maskedCard, total, tip, currency, onDone }: Props) {
  if (!result) return null;
  const w = when(result);
  const tx = result.trxInfo || {};
  const foreign = tx.trxCurrency && String(tx.trxCurrency) !== '840';
  const rows: ReceiptRow[] = [
    ['Transaction No', w.no],
    ['Transaction Time', w.time],
    ['Transaction Date', w.date],
    ['Currency', currency || 'USD'],
    ['Sender Name', orNA(senderName)],
    ['Merchant ID', orNA(merchantId)],
    ['Terminal ID', orNA(terminalId)],
    ['Transaction Type', orNA(tx.txnType)],
    ['Card No', orNA(maskedCard)],
    ['Voucher No', orNA(tx.qrcVoucherNo)],
    ['Trade Reference No', orNA(tx.retrievalReferenceNumber)],
    ['Tracing No', orNA(tx.settlementKey?.systemTraceAuditNumber)],
    ...(foreign && tx.cdhldrBillAmt && tx.cdhldrBillCurrency
      ? ([['Billing Amount', `${tx.cdhldrBillAmt} (${tx.cdhldrBillCurrency})`]] as ReceiptRow[])
      : []),
    ...(tip > 0 ? ([['Tip', tip.toFixed(2)]] as ReceiptRow[]) : []),
    ['Amount', foreign ? `${total} (${tx.trxCurrency})` : total],
  ];

  const share = () =>
    Share.share({
      message: `${result.ok ? 'Paid' : 'Payment failed'} · USD ${total} to ${merchantName}${w.no !== 'NA' ? ` · Txn ${w.no}` : ''}`,
    }).catch(() => showToast('Could not share'));

  return (
    <PaymentReceipt
      visible
      ok={result.ok}
      message={result.message}
      name={merchantName}
      rows={rows}
      cardMask={maskedCard}
      onShare={share}
      onDone={onDone}
    />
  );
}
