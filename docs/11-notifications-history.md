# 11 — Notifications & History (Figma "Notification - Light" / "History")

Both are **Figma-only** screens: the reference app has no notification centre (only the FCM push
layout `custom_notification.xml`) and no history screen of this shape, and the gateway has no
notifications `request_type`.

## 68 / 69 — Notifications (`NotificationsScreen`)

Back + "Notifications", two tabs, then either the empty state or the list.

| Tab | Content |
|---|---|
| **Payments** | Real: the default card's mini statement (`mapp_card_ministmt`) turned into rows — merchant, "PURCHASE of USD x — approved", date · time. Empty until there are transactions, which is frame 68 ("No notifications yet…"). |
| **All Notifications** | The three announcements the Figma frame shows (New Cashback Offer! · Security Tips · Upgrade Your Limit), bundled with the app with a blue unread dot on the first, until a notifications endpoint exists. |

The second tab's label is not fully legible in the supplied screenshot ("All …"); it is called
**All Notifications** here.

Reached from the **bell** in the Home header.

## 70 — History (`TransactionsScreen`, rebuilt)

Search box, a "Filter by" chip (opens the Transaction Report screen with its date + status
filters), then the transactions **grouped by day**: `Today`, `Yesterday`, then the month name, each
row with the merchant, the date and the amount — green `+$x` for income, red `-$x` for expense,
with `Income` / `Expense` underneath. Data is the card's mini statement; pull to refresh.

The stack header was removed so the screen's own "History" title is the only one.
