# BaaS web pages and WhatsApp images

These are not part of the mobile app. They belong to the BaaS server (`Appopay/baas-uat`, design branch),
following `AppO_SuperApp_Full_Design_Guide` sections 1 and 2.

| File | What it is | Where it goes |
|---|---|---|
| `giftcard/gift_card_page.html` | Gift card page opened from WhatsApp "View My Gift Card" | replaces `gift_card_page.html`, served at `/giftcard/:cardId` |
| `giftcard/design_1_notification.png` | Card image, no amount (works for every card) | header of `appo_gc_notif` → `/api/v1/giftcard/design/1` |
| `giftcard/design_2_details.png` | Card + "Scan to redeem" panel, no amount | header of `appo_gc_details` → `/api/v1/giftcard/design/2` |
| `giftcard/design_*_sample_50.png` | Same with "$50", for review | — |
| `giftcard/card_art.html` | Source of the two images (`?variant=notif|details&brand=AppO&amount=50`) | optional: server can render a per-card PNG from it |
| `food/food_menu.png` | "What are you craving?" image, 17 cuisines | first reply of the WhatsApp food concierge |
| `food/food_menu.html` | Source of the food image (edit `CUISINES`, re-render) | — |
| `brand/appo_logo.png` | AppO Financial logo | serve at `/assets/appo_logo.png` (the gift card page loads it from there) |

Render a PNG again (Windows):

    chrome --headless=new --hide-scrollbars --window-size=1200,628 --screenshot=out.png "file:///…/giftcard/card_art.html?variant=notif"
    chrome --headless=new --hide-scrollbars --window-size=1080,1600 --screenshot=out.png "file:///…/food/food_menu.html"

## Gift card page: data it needs

Today's `/giftcard/:cardId` page is static: Card ID `GC12345`, `$50.00`, "AppO Pay" and the QR of card `12345`
are written in the HTML, so every link shows the same card. `/api/v1/giftcard/card/:id` exists on UAT but asks for a
partner token, so a customer's browser cannot use it.

The new page reads the card in this order:
1. `window.GIFT_CARD = {...}` injected by the server into the HTML, or
2. `GET /api/v1/giftcard/public/:cardId` (public, read-only; **needs to be added**), or
3. `?demo=1` sample data, for review only.

If none works it shows "We couldn't open this gift card". It never shows made-up numbers.

Fields (only `card_id` is required):

```json
{
  "card_id": "GC-…",
  "card_number": "6233050012345678",
  "amount": 50, "balance": 50, "currency": "USD",
  "status": "active",
  "expires_at": "2027-10-18",
  "from_name": "Ahmed", "recipient_name": "Sarah",
  "occasion": "Happy Birthday",
  "message": "Wishing you a wonderful birthday!",
  "brand_name": "AppO", "brand_tagline": "BANK | PAY | QR | GROW",
  "design_image_url": null,
  "redeem_url": "/marketplace", "redeem_label": "Shop with your gift card"
}
```

- QR: `/api/v1/giftcard/qr/:cardId` (already live on UAT, encodes `APPO-GIFTCARD-<id>`).
- Barcode: CODE-128 of `card_number`, drawn in the page (checked with a scanner library).
- `status` `expired / blocked / used / redeemed` hides the redeem button and colours the badge.
- `brand_name` / `design_image_url` let a merchant (e.g. "Regency") brand the card.
- The link is public, so `cardId` must be long and random (not `12345`), or anyone can open other people's cards.

## WhatsApp template text

The images do not carry the dynamic text. "Hello {name}, you have received a {brand} gift card worth {amount}.
Occasion: {occasion}. Message: {message}" are template variables. Today's `appo_gc_notif` has From, Amount and Message;
adding name, occasion and brand needs a new template approved by Meta.

## Food menu

The numbers on the image must match the bot's numbered list. `/api/v1/social/cuisines` returns 27 different tags
(arabic, argentine, asian, …), not these 17, so the bot's list and that API should be aligned.
