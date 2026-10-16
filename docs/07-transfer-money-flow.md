# 07 — Transfer Money flow (Figma frames 44–52 + reference Kotlin app)

* **Visuals:** Figma "Transfer Money - Light" — *44* (Send Money), *46* (Add new Recipient, and
  the recipient + wallets state), *47* (amount), *49* (4-digit Transaction Pin), *50* (processing),
  *51* (failed), *52* (Payment Successful), plus the "User Not Found → Pay Through", "Enter the
  bank details" and "Enter the card details" frames.
* **Logic:** reference `SendMoneyActivity` → `SendMoneyFragment`, `AddNewRecipientFragment`,
  `EnterMoneyFragment`, `TransactionPinFragment`, `SendConfirmationFragment`,
  `SendMoneyViewModel`, and the layouts of the same names.

## Screens

| Figma | RN screen | Backend |
|---|---|---|
| 44 | `SendMoneyScreen` — "Reciever Mobile Number" + search, suggested recipients (radio list), New Recipient / Continue | `mobile_app_cust_enq` on the receiver's number |
| 46 (found) | same screen: Recipient card + the recipient's wallets (pick one) | card list from that enquiry |
| 46 | `AddRecipientScreen` — Search + Suggested + Add Recipient | `mobile_app_cust_enq` |
| — | `AddRecipientScreen` "User Not Found" + **Pay Through** (Bank / Card) | — |
| — | `RecipientBankScreen` — Select Country, Customer Name, Bank Name, Routing No, Account No | — (Figma-only screens) |
| — | `RecipientCardScreen` — Customer Name, Card Number, Expiration date, CVV | — |
| 47 | `TransferAmountScreen` — "Transfer Money" + Balance + ATM-style amount + Send Money | — |
| 49 | `TransferPinScreen` — 4 boxes (grey → blue when filled), "Show PIN", Continue | — |
| 50 | processing dialog | `decrypt_cms_card_num` ×2 → `mapp_card_cardtocard` |
| 51 | failed dialog ("Your Transaction Was Failed") | server rejection |
| 52 | `TransferReceiptScreen` — tick, amount, "<name> has received your money…", details card, Back to home / Send money again, share | — |

## The transfer request (reference `EnterMoneyFragment`)

`mapp_card_cardtocard`, ISO fields: `fld2` = sender clear PAN, `fld3` = `400000`, `fld4` = amount,
`fld14` = sender expiry, `fld18` `1001`, `fld19` `840`, `fld44` = mobile, `fld52` = PIN block,
`fld56` = receiver clear PAN. Both PANs come from `decrypt_cms_card_num` first — exactly what
`SendMoneyFragment.clearRequestBody` / `getSenderClearNumber` do. Implemented by
`services/paymentService.cardToCard()`.

Amount is validated against the sender's available balance before the PIN step; the reference
string `Amount must be greater than or equal to 1` is reused.

## Notes / deviations

* The suggested-recipient list (Alice Morgan, Brian Smith ×2, Diana Lee, Ethan Patel, John Doe) is
  the reference `SendMoneyViewModel.recipientList` — demo data, same names the Figma shows. Picking
  one only fills the number; the real recipient always comes from the search.
* Frame 47 shows just the amount, so the reference's Sender/Receiver detail cards are reduced to a
  single "To <name> · <card>" line above the amount.
* The reference `SendConfirmationFragment` hard-codes the receipt values (`TRX-5629478`,
  `30 June 2025`, `Pay Food`) — the same ones printed in the Figma frame. Here the id and date are
  generated per transfer; **Notes** shows the recipient detail (no note input exists in the design).
* The bank / card recipient screens are Figma-only; they collect the details and continue to the
  amount step. There is no gateway request for paying an external bank account or card yet.
* The amount field on frames 37/38/47 is `components/AmountInput`, a port of the reference
  `ATMEditText`: typed digits are cents and **the caret is pinned to the end**
  (`ATMEditText.onSelectionChanged` / `onTouchEvent` force `setSelection(length)`). Without that
  pin the caret sits before the "$0.00" and every digit after the first is swallowed, so the
  amount looks stuck — that was the first bug reported on frame 47.
* `PREVIEW_MODE`: if the lookup or the transfer is rejected, a labelled "Preview mode" alert
  explains and the flow continues so the screens can be reviewed.
