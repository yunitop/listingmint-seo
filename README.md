# ListingMint — 1-second listings that sell

A tiny, zero-backend seller toolkit for **Etsy · Shopify · Amazon**: write an SEO title, 13 Etsy tags, 5 benefit bullets, a full description, a meta description and a Pinterest/IG caption in one click — then audit an existing listing and check real platform fees and margins.

Pure static HTML / CSS / ES modules. **No backend of our own, no CDN, no tracker, no build step.** Everything runs locally in the browser (saved listings and license state live in `localStorage` only; a Pro license key is checked against Gumroad's public verify API).

**Live:** https://listingmint-seo.vercel.app/

---

## The 6 tabs

### 1. Generator
Input: **Product name**, **Platform**, **Category** (10), **Keywords (3–5)**, **Target buyer**, **Key benefit**, **Tone** (Warm & Story / Minimal Luxury / SEO Power / Gift Ready).

Output, instantly (0 ms, 3 variations **A · Balanced / B · Benefit-led / C · Gift + SEO**):

| Block | Rule enforced |
| --- | --- |
| SEO Title | Etsy ≤ 140 · Amazon ≤ 200 · Shopify ≤ 70 chars (meta title) |
| 13 Etsy tags | each ≤ 20 chars, de-duplicated, no word repeated 3+ times, comma separated for 1-tap paste |
| 5 benefit bullets | your key benefit + category highlights (rotates per variation) |
| Full description | Hook → Features → Specs → Care & Shipping → FAQ → CTA |
| SEO meta description | ≤ 160 chars, ends with a CTA |
| Social caption | Pinterest / Instagram caption + hashtags |
| SEO Quality Score | 0–100 with a 9-item checklist |

Every block has a **1-tap copy** button (async Clipboard API + `execCommand` fallback), and the listing can be exported as **Markdown / CSV / TXT**.

**SEO score weights (total 100):** title front-load 15 · title length 15 · tag length 15 · tag count 5 · duplicate words 10 · keyword coverage 10 · description sections 10 · meta length 10 · CTA 10.

### 2. Tag Auditor
Paste an existing product title and up to 13 tags. In one second you get red / yellow / green diagnostics per tag:

- over-length tags (vs the 20-char Etsy limit)
- duplicate tags (and which tag they repeat)
- weak / generic keywords (`cute`, `gift`, single short words…)
- empty tag slots (or too many tags)
- words repeated across 3+ tags
- title length against the selected platform limit (Etsy 140 / Shopify 70 / Amazon 200)
- a **health score** and suggested tags derived from your title

### 3. Profit Calculator
Standard fee presets:

| Platform | Fees modelled |
| --- | --- |
| Etsy | `$0.20` listing + `6.5%` transaction + `3% + $0.25` payment processing |
| Shopify | `2.9% + $0.30` card processing |
| Amazon | `15%` referral fee (editable) |

Enter **Selling price / COGS / Shipping cost / Ad spend %** → instant **net profit per sale, profit margin %, break-even ROAS and the ROAS at your current ad spend**, plus a full line-by-line breakdown.

- `Net profit = price − platform fees − COGS − shipping − ad spend`
- `Break-even ROAS = price ÷ (price − fees − COGS − shipping)` (shown when pre-ad profit > 0)
- Rates are standard as of 2026 — confirm the current rates in your seller dashboard.

A lightweight promo banner links to the **SellerMargin Pro** Chrome extension and the **Goodpick Lab Bundle**.

### 4. Keyword Packs (Pro)
6 curated English niche packs — **Minimalist Wall Art**, **Handmade Candles & Soap**, **Digital Planners & Templates**, **Personalized Gifts**, **Home Decor & Ceramics**, **Vintage & TCG Collectibles** — each with **20–30 Etsy-valid tags (≤ 20 chars)**, 5–6 long-tail phrases, 4–5 title hooks and a ready sample product.
- One-click **Copy tags** and **Send to Generator** (loads the pack's sample product + top 5 tags and generates a full listing).
- Free visitors see **1 sample pack** (Minimalist Wall Art); the other 5 are locked behind ListingMint Pro.

### 5. Bulk CSV (Pro)
Paste or upload a CSV of products — columns: `Title, Category, Target Audience, Key Materials/Features, Keywords, Price, Platform` (header aliases accepted, tab-separated paste works too). ListingMint parses the CSV (quoted fields, multiline text, BOM), maps categories/platforms/tones, fills keywords from the product name when missing, and builds an **SEO title, 13 tags, description, meta, bullets, social caption and SEO score for every row**, plus an estimated payout after platform fees from the Price column.
- Preview table + **Download enriched CSV** (one file, 19 columns, UTF-8 BOM for Excel) and **Download template** / **Load sample CSV** (6 rows).
- Free preview: **first 2 rows** + locked download button. ListingMint Pro unlocks every row and the enriched CSV export.

### 6. Saved & Pro
- `localStorage` listing library: save, open (restores inputs + variation), copy tags, delete, export all as CSV (max 100 entries).
- Free vs Pro plan overview (Pro: **$9 / month** or **$29 one-time lifetime** — Bulk CSV generator, all 6 niche keyword packs, copy tags & send to Generator, priority support).
- **License key activation** — paste the key from your Gumroad receipt (either the monthly membership `CzoD003z1uFkgSPXsOCaRA==` or the lifetime pass `C9y-omvt9z6PmX9F_xBP2w==`). The browser calls `POST https://api.gumroad.com/v2/licenses/verify` (`increment_uses_count=false`), tries the monthly product then the lifetime product, and rejects refunded / chargebacked / disputed / ended-or-cancelled subscription purchases. The verified state is stored in `localStorage` (`listingmint.pro.v1`) with a **Deactivate** button.
- The Pro buttons open the live Gumroad product pages from `config.js`: `CHECKOUT_URL_MONTHLY` (`https://goodpicklab.gumroad.com/l/listingmint-pro-monthly`) and `CHECKOUT_URL_LIFETIME` (`https://goodpicklab.gumroad.com/l/listingmint-pro-lifetime`); `CHECKOUT_URL` is an optional fallback. If a link is empty the button shows a **“Checkout opens soon”** toast.

---

## Languages
- First visit is **always English** (even on a Korean device), 0 Hangul in the shell.
- The header `EN ▾` select switches the UI to **KO / JA** and remembers the choice in `localStorage`.
- Generated listing copy itself is always English (for Etsy / Shopify / Amazon buyers).

## Design
- Crisp white `#FFFFFF`, slate ink `#0F172A`, emerald accent `#059669`, Etsy amber `#EA580C`.
- Light + dark mode (header toggle, saved in `localStorage`, pre-paint script so there is no flash).
- Mobile-first single column at 390×844; two-column **form | live preview** layout from ~1020px (desktop 1280×800).
- Accessible tabs (`role=tablist`, arrow keys), 44px touch targets, visible focus rings, `aria-live` result regions.

## PWA / SEO files
`manifest.json` + 192/512/maskable icons + `sw.js` (precache, offline shell, network-first pages) + `og-image.png` (1200×630) + `favicon.svg` + `ads.txt` placeholder + `robots.txt` + `sitemap.xml` + `vercel.json` (clean URLs, cache headers, security headers).

---

## Local development

```bash
# any static server works (ES modules need http://, not file://)
npm run serve            # python3 -m http.server 4173
# → http://localhost:4173/

npm test                 # node --test tests/*.test.mjs
```

No dependencies, no bundler.

### Project layout

```
index.html          static shell (all UI strings carry data-i18n keys)
styles.css          design tokens, components, dark theme, responsive
config.js           CHECKOUT_URL placeholder (window.LISTINGMINT_CONFIG)
js/engine.js        pure logic: generation, SEO evaluation, audit, profit math
js/bulk.js          bulk CSV parser, row→input mapping, enriched CSV export
js/packs.js         6 niche keyword packs (tags, long-tail phrases, title hooks)
js/license.js       Gumroad license verify (monthly + lifetime) + local Pro state
js/i18n.js          EN / KO / JA dictionary + tiny t() + applyI18n()
js/app.js           DOM wiring, clipboard, exports, localStorage library, Pro tools
tests/              node --test unit + static checks
tools/              PIL scripts that generated icons and og-image.png
icons/ og-image.png manifest.json sw.js ads.txt robots.txt sitemap.xml vercel.json
```

### Configuration (`config.js`)

```js
window.LISTINGMINT_CONFIG = {
  CHECKOUT_URL_MONTHLY: 'https://goodpicklab.gumroad.com/l/listingmint-pro-monthly',
  CHECKOUT_URL_LIFETIME: 'https://goodpicklab.gumroad.com/l/listingmint-pro-lifetime',
  CHECKOUT_URL: '', // optional fallback link for both Pro buttons
  PRO_PRODUCT_ID_MONTHLY: 'CzoD003z1uFkgSPXsOCaRA==', // Gumroad product_id for license verify
  PRO_PRODUCT_ID_LIFETIME: 'C9y-omvt9z6PmX9F_xBP2w==',
  PRO_VERIFY_URL: 'https://api.gumroad.com/v2/licenses/verify',
};
```

### Deploy
Static site — import the repo in Vercel (preset **Other**, no build command, output directory `.`). `main` pushes auto-deploy.

---

## Privacy
- No accounts, no analytics, no cookies. Everything runs locally — the only network call is a Pro license key you enter, which is sent to Gumroad's license verify API to confirm the purchase.
- Saved listings, license state and preferences (language, theme) are stored in the browser's `localStorage` and never leave the device.
