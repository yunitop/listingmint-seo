/* ListingMint — bulk CSV generator logic (pure, DOM-free).
 * Parses a seller's product CSV, maps columns, builds a full listing for each row
 * and writes one enriched CSV ready to download. */

import {
  PLATFORMS, CATEGORIES, CATEGORY_IDS, TONES, VARIATIONS,
  collapse, splitKeywords, buildListing, calcProfit, round2,
} from './engine.js';

export const FREE_BULK_ROWS = 2;

export const BULK_FIELDS = ['productName', 'category', 'buyer', 'benefit', 'keywords', 'price', 'platform', 'tone', 'variation'];

const FIELD_ALIASES = {
  productName: ['productname', 'product', 'title', 'name', 'itemname', 'item'],
  category: ['category', 'categoryid', 'categoryname', 'niche', 'type'],
  buyer: ['buyer', 'targetaudience', 'targetbuyer', 'audience', 'targetcustomer', 'customer'],
  benefit: ['benefit', 'keybenefit', 'features', 'keyfeatures', 'materials', 'keymaterials', 'keymaterialsfeatures', 'materialsfeatures', 'description', 'details'],
  keywords: ['keywords', 'keyword', 'tags', 'seotags', 'searchterms'],
  price: ['price', 'priceusd', 'sellingprice', 'listprice'],
  platform: ['platform', 'marketplace', 'channel', 'shop', 'site'],
  tone: ['tone', 'style', 'voice'],
  variation: ['variation', 'variant', 'version'],
};

const CATEGORY_ALIASES = {
  handmade_jewelry: ['handmadejewelry', 'jewelry', 'jewellery', 'handmade'],
  digital_download: ['digitaldownload', 'digital', 'digitalfiles', 'wallart', 'digitalplanner'],
  home_decor: ['homedecor', 'homedecoration', 'decor', 'home', 'candle', 'candles', 'soy', 'wax', 'soap', 'ceramics', 'pottery', 'vase', 'mug', 'planter'],
  apparel: ['apparel', 'clothing', 'shirt', 'shirts', 'tees', 'tshirt', 'tshirts'],
  pet: ['pet', 'pets', 'petaccessories', 'dog', 'cat'],
  beauty: ['beauty', 'skincare', 'cosmetics', 'selfcare'],
  electronics: ['electronics', 'tech', 'gadgets', 'gadget'],
  tcg_collectibles: ['tcgcollectibles', 'tcg', 'collectibles', 'tradingcards', 'tradingcard', 'cards'],
  printables: ['printables', 'planner', 'planners', 'printable', 'plannertemplate'],
  kitchen: ['kitchen', 'kitchenware', 'cookware'],
};

const KEY_RE = /[^a-z0-9]/g;
const normKey = (s) => String(s ?? '').toLowerCase().replace(KEY_RE, '');

const ALIAS_TO_FIELD = (() => {
  const map = new Map();
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    for (const a of aliases) map.set(normKey(a), field);
  }
  return map;
})();

const CATEGORY_LOOKUP = (() => {
  const map = new Map();
  for (const id of CATEGORY_IDS) {
    map.set(normKey(id), id);
    for (const a of CATEGORY_ALIASES[id] || []) map.set(normKey(a), id);
  }
  return map;
})();

export function mapHeader(header) {
  return header.map((h) => ALIAS_TO_FIELD.get(normKey(h)) || null);
}

/* ───────────────────────── CSV parsing ───────────────────────── */

/** RFC-4180-style CSV parser: quoted fields, escaped quotes, newlines inside quotes, BOM. */
export function parseCsv(text) {
  let src = String(text ?? '').replace(/^\uFEFF/, '');
  if (!src.trim()) return { header: [], rows: [], delimiter: ',' };
  const firstLine = src.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';

  const table = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  const pushCell = () => { row.push(cell); cell = ''; };
  const pushRow = () => {
    pushCell();
    if (row.some((c) => c.trim() !== '')) table.push(row);
    row = [];
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      inQuotes = true;
      cell = '';
    } else if (ch === delimiter) {
      pushCell();
    } else if (ch === '\n') {
      pushRow();
    } else if (ch === '\r') {
      if (src[i + 1] !== '\n') pushRow();
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) pushRow();

  if (!table.length) return { header: [], rows: [], delimiter };
  const header = table[0].map((h) => collapse(h));
  const rows = table.slice(1).map((r) => {
    const out = r.slice(0, header.length);
    while (out.length < header.length) out.push('');
    return out;
  });
  return { header, rows, delimiter };
}

export function csvCell(v) {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

export function toCsv(rows) {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/* ───────────────────────── field resolution ───────────────────────── */

export function resolveCategory(value, fallbackText = '') {
  const direct = CATEGORY_LOOKUP.get(normKey(value));
  if (direct) return direct;
  // Try any category id/label inside the value or the fallback text.
  const haystack = ` ${normKey(value)} ${normKey(fallbackText)} `;
  if (haystack.trim() === '') return 'handmade_jewelry';
  let best = null;
  let bestScore = 0;
  for (const id of CATEGORY_IDS) {
    let score = 0;
    for (const raw of [id, ...(CATEGORY_ALIASES[id] || [])]) {
      const a = normKey(raw);
      if (a.length >= 3 && haystack.includes(a)) score += Math.min(a.length, 12);
    }
    for (const tag of CATEGORIES[id].tagBank) {
      const words = tag.split(' ').filter((w) => w.length >= 4);
      for (const w of words) if (haystack.includes(normKey(w))) score += 1;
    }
    if (score > bestScore) { bestScore = score; best = id; }
  }
  return best && bestScore >= 2 ? best : 'handmade_jewelry';
}

export function resolvePlatform(value) {
  const k = normKey(value);
  if (k.startsWith('etsy')) return 'etsy';
  if (k.startsWith('shopify')) return 'shopify';
  if (k.startsWith('amazon')) return 'amazon';
  return 'etsy';
}

export function resolveTone(value) {
  const k = normKey(value);
  if (!k) return 'warm';
  for (const tone of TONES) {
    if (k === tone || k.startsWith(tone)) return tone;
  }
  if (k.includes('lux') || k.includes('minimal')) return 'luxury';
  if (k.includes('seo')) return 'seo';
  if (k.includes('gift')) return 'gift';
  if (k.includes('warm') || k.includes('story')) return 'warm';
  return 'warm';
}

export function resolveVariation(value) {
  const v = String(value ?? '').trim().toUpperCase();
  return VARIATIONS.includes(v) ? v : 'A';
}

const STOP = new Set(['for', 'and', 'the', 'with', 'a', 'an', 'of', 'to', 'in', 'on', 'or', 'by', 'at', 'from', 'her', 'his', 'him', 'your', 'you', 'my', 'our', 'it', 'is']);

export function deriveKeywords(title, category, features = '') {
  const base = collapse(title).toLowerCase();
  const tokens = base.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
  const out = [];
  const seen = new Set();
  const push = (k) => {
    const clean = collapse(String(k || '').toLowerCase()).slice(0, 40);
    if (!clean || seen.has(clean)) return;
    if (out.some((x) => x === clean)) return;
    seen.add(clean);
    out.push(clean);
  };
  push(base);
  for (let i = 0; i < tokens.length - 1; i++) push(`${tokens[i]} ${tokens[i + 1]}`);
  for (const w of tokens) push(w);
  const cat = CATEGORIES[category] || CATEGORIES.handmade_jewelry;
  for (const tag of cat.tagBank) {
    if (out.length >= 5) break;
    push(tag);
  }
  const featureTokens = collapse(features).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 5 && !STOP.has(w));
  for (const w of featureTokens) {
    if (out.length >= 5) break;
    if (!tokens.includes(w)) push(w);
  }
  return out.slice(0, 5);
}

/** Turn one parsed CSV record into the generator input object. */
export function recordToInput(record, fields, header) {
  const get = (field) => {
    const i = fields.indexOf(field);
    return i >= 0 ? collapse(record[i] ?? '') : '';
  };
  const productName = get('productName');
  const category = resolveCategory(get('category'), `${productName} ${get('benefit')}`);
  const rawKeywords = splitKeywords(get('keywords'));
  const keywords = rawKeywords.length ? rawKeywords.slice(0, 5) : deriveKeywords(productName, category, get('benefit'));
  const priceRaw = get('price').replace(/[^0-9.]/g, '');
  const price = priceRaw === '' ? null : Number(priceRaw);
  return {
    productName,
    category,
    buyer: get('buyer'),
    benefit: get('benefit'),
    keywords,
    platform: resolvePlatform(get('platform')),
    tone: resolveTone(get('tone')),
    variation: resolveVariation(get('variation')),
    price: Number.isFinite(price) ? price : null,
  };
}

/** Parse a CSV string into header info and ready-to-generate rows. */
export function parseProductCsv(text) {
  const { header, rows } = parseCsv(text);
  if (!header.length) return { ok: false, code: 'empty', header: [], fields: [], rows: [] };
  const fields = mapHeader(header);
  if (!fields.includes('productName')) {
    return { ok: false, code: 'missingNameColumn', header, fields, rows: [] };
  }
  const out = rows.map((record, idx) => {
    const input = recordToInput(record, fields, header);
    return { rowNumber: idx + 2, input, error: input.productName ? '' : 'missingName' };
  });
  return { ok: true, code: 'ok', header, fields, rows: out };
}

/** Build a full listing (title, tags, description, meta, bullets, social, score) for each row. */
export function generateBulkRows(rows) {
  return rows.map((row) => {
    if (row.error || !row.input?.productName) {
      return { ...row, ok: false, error: row.error || 'missingName' };
    }
    const listing = buildListing(row.input, row.input.variation || 'A');
    let netAfterFees = null;
    if (row.input.price !== null && row.input.price > 0) {
      const p = calcProfit({ platform: row.input.platform, price: row.input.price, cogs: 0, shipping: 0, adPct: 0 });
      if (p.valid) netAfterFees = round2(p.netProfit);
    }
    return { ...row, ok: true, error: '', listing, netAfterFees };
  });
}

export function visibleBulkCount(total, isPro) {
  return isPro ? total : Math.min(total, FREE_BULK_ROWS);
}

export function bulkSummary(results) {
  const ok = results.filter((r) => r.ok);
  const failed = results.length - ok.length;
  const avgScore = ok.length ? Math.round(ok.reduce((s, r) => s + r.listing.score, 0) / ok.length) : 0;
  return { total: results.length, ok: ok.length, failed, avgScore };
}

const ENRICHED_HEADERS = [
  'Product Name', 'Platform', 'Category', 'Tone', 'Variation', 'Price (USD)', 'Est. Net After Fees (USD)',
  'Target Audience', 'Key Features', 'Keywords', 'SEO Title', 'Tags', 'Benefit Bullets', 'Full Description',
  'Meta Description', 'Social Caption', 'SEO Score', 'Grade', 'Status',
];

/** Enriched CSV: the generated listing columns for every generated row. */
export function bulkToEnrichedCsv(results) {
  const lines = [ENRICHED_HEADERS];
  for (const r of results) {
    if (!r.ok || !r.listing) {
      lines.push([r.input?.productName || '', '', '', '', '', r.input?.price ?? '', '', '', '', '', '', '', '', '', '', '', '', '', `error: ${r.error || 'invalid'}`]);
      continue;
    }
    const l = r.listing;
    lines.push([
      l.productName, PLATFORMS[l.platform]?.name || l.platform, l.category, l.tone, l.variation,
      r.input.price ?? '', r.netAfterFees ?? '',
      l.buyer || '', l.benefit || '', (l.keywords || []).join(', '),
      l.title, l.tags.join(', '), l.bullets.join(' | '), l.description, l.meta, l.social,
      l.score, l.grade, 'ok',
    ]);
  }
  return toCsv(lines);
}

export const SAMPLE_BULK_CSV = [
  'Title,Category,Target Audience,Key Materials/Features,Keywords,Price,Platform',
  '"Birth Flower Necklace","Handmade / Jewelry","women 25-45 shopping for meaningful gifts","Dainty gold necklace hand-stamped with her family\'s birth flowers","flower necklace, gift for mom, gold pendant, gift for her, birth flower",42,Etsy',
  '"Minimalist Wall Art Set of 3","Digital Download","women 25-45 decorating a calm modern home","Three neutral printable art prints - instant download","minimalist wall art, neutral wall art, printable wall art, gallery wall set",9,Etsy',
  '"Hand-Poured Soy Candle - Cedar & Amber","Home Decor","women 28-50 buying cozy gifts","Hand-poured soy wax candle with wood wick, 8 oz","soy candle, hand poured candle, scented candle, candle gift",24,Shopify',
  '"Undated Digital Planner - Goodnotes & iPad","Printables","students and busy professionals planning on a tablet","Undated weekly and daily planner with habit tracker for Goodnotes","digital planner, weekly planner, goodnotes planner, habit tracker",12,Etsy',
  '"Personalized Family Name Sign","Home Decor","gift shoppers looking for a personalized present","Custom wood family name sign with established date, 24 inch","personalized gift, custom name sign, family name sign, housewarming gift",58,Etsy',
  '"TCG Graded Card Display Case","TCG / Collectibles","Pokemon and One Piece card collectors who display their best pulls","Crystal-clear acrylic case for graded cards, fits PSA slabs","tcg accessory, graded card case, card display, card collector gift",19,Amazon',
].join('\n') + '\n';

export function bulkTemplateCsv() {
  return SAMPLE_BULK_CSV;
}
