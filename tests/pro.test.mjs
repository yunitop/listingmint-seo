import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYWORD_PACKS, FREE_PACK_ID, getPack, isPackFree, visiblePacks, packToGeneratorInput,
} from '../js/packs.js';
import {
  FREE_BULK_ROWS, parseCsv, mapHeader, resolveCategory, resolvePlatform, resolveTone, resolveVariation,
  deriveKeywords, parseProductCsv, generateBulkRows, visibleBulkCount, bulkSummary,
  bulkToEnrichedCsv, SAMPLE_BULK_CSV, bulkTemplateCsv, BULK_FIELDS,
} from '../js/bulk.js';
import {
  PRO_PRODUCTS, LICENSE_STORAGE_KEY, VERIFY_URL, emptyLicense, loadLicense, saveLicense, clearLicense,
  isProActive, maskLicenseKey, purchaseInactiveReason, verifyListingmintProKey, licenseErrorKey,
} from '../js/license.js';
import { buildListing, TAG_LIMIT } from '../js/engine.js';

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

/* ───────── keyword packs ───────── */

test('keyword packs: 6 curated niches, 20–30 Etsy-valid tags each, long-tail phrases and title hooks', () => {
  assert.equal(KEYWORD_PACKS.length, 6);
  assert.equal(new Set(KEYWORD_PACKS.map((p) => p.id)).size, 6);
  const expectedNames = ['Minimalist Wall Art', 'Handmade Candles & Soap', 'Digital Planners & Templates', 'Personalized Gifts', 'Home Decor & Ceramics', 'Vintage & TCG Collectibles'];
  assert.deepEqual(KEYWORD_PACKS.map((p) => p.name), expectedNames);
  for (const pack of KEYWORD_PACKS) {
    assert.ok(pack.tags.length >= 20 && pack.tags.length <= 30, `${pack.id}: ${pack.tags.length} tags`);
    assert.equal(new Set(pack.tags).size, pack.tags.length, `${pack.id}: duplicate tags`);
    for (const tag of pack.tags) {
      assert.ok(tag.length <= TAG_LIMIT, `${pack.id}: "${tag}" is ${tag.length} chars`);
      assert.equal(tag, tag.toLowerCase().trim(), `${pack.id}: tag case "${tag}"`);
      assert.ok(tag.length >= 3, `${pack.id}: short tag "${tag}"`);
    }
    assert.ok(pack.longTail.length >= 5, `${pack.id}: long-tail phrases`);
    assert.ok(pack.hooks.length >= 3, `${pack.id}: title hooks`);
    assert.ok(pack.tags.some((t) => pack.longTail.some((lt) => lt.includes(t))) || pack.longTail.length >= 5);
    assert.equal(pack.sample.category, pack.category);
    assert.ok(pack.sample.productName && pack.sample.buyer && pack.sample.benefit);
  }
});

test('keyword packs: free users see one sample pack, Pro sees all six; Send-to-Generator input builds a strong listing', () => {
  assert.equal(FREE_PACK_ID, 'minimalist_wall_art');
  assert.ok(isPackFree('minimalist_wall_art'));
  assert.ok(!isPackFree('vintage_tcg_collectibles'));
  assert.equal(visiblePacks(false).length, 1);
  assert.equal(visiblePacks(true).length, 6);
  assert.equal(getPack('nonexistent'), null);

  for (const pack of KEYWORD_PACKS) {
    const input = packToGeneratorInput(pack);
    assert.ok(input.productName);
    assert.ok(input.keywords.length >= 1 && input.keywords.length <= 5);
    const listing = buildListing(input, 'A');
    assert.ok(listing.title.length > 0);
    assert.equal(listing.tags.length, 13);
    assert.ok(listing.score >= 70, `${pack.id}: score ${listing.score}`);
    assert.ok(listing.description.length > 200);
    assert.ok(listing.meta.length <= 160);
  }
});

/* ───────── bulk CSV ───────── */

test('CSV parser handles quotes, commas, newlines inside quotes, CRLF and a BOM', () => {
  const text = '\uFEFFTitle,Category,Key Materials/Features\r\n"Mug, Speckled","Home Decor","Handmade — ""one of a kind""\nwith a note"\r\n"Vase","Home Decor","Tall"\r\n';
  const parsed = parseCsv(text);
  assert.deepEqual(parsed.header, ['Title', 'Category', 'Key Materials/Features']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][0], 'Mug, Speckled');
  assert.equal(parsed.rows[0][2], 'Handmade — "one of a kind"\nwith a note');
  assert.equal(parsed.rows[1][1], 'Home Decor');
  assert.deepEqual(parseCsv(''), { header: [], rows: [], delimiter: ',' });
  // Tab-separated paste also works
  const tsv = parseCsv('Title\tPrice\nMug\t20\n');
  assert.deepEqual(tsv.header, ['Title', 'Price']);
  assert.equal(tsv.rows[0][1], '20');
});

test('header aliases and value normalizers understand seller-friendly column names', () => {
  const fields = mapHeader(['Product Name', 'Niche', 'Target Audience', 'Key Materials/Features', 'SEO Tags', 'Selling Price', 'Marketplace', 'Style', 'Variant', 'Unknown']);
  assert.deepEqual(fields, ['productName', 'category', 'buyer', 'benefit', 'keywords', 'price', 'platform', 'tone', 'variation', null]);
  assert.deepEqual(BULK_FIELDS.slice(0, 4), ['productName', 'category', 'buyer', 'benefit']);
  assert.equal(resolveCategory('Handmade / Jewelry'), 'handmade_jewelry');
  assert.equal(resolveCategory('Digital Download'), 'digital_download');
  assert.equal(resolveCategory('TCG / Collectibles'), 'tcg_collectibles');
  assert.equal(resolveCategory('printables'), 'printables');
  assert.equal(resolveCategory('', 'Hand-poured soy candle with wood wick'), 'home_decor');
  assert.equal(resolvePlatform('Shopify'), 'shopify');
  assert.equal(resolvePlatform('amazon.com'), 'amazon');
  assert.equal(resolvePlatform(''), 'etsy');
  assert.equal(resolveTone('Minimal Luxury'), 'luxury');
  assert.equal(resolveTone('SEO Power'), 'seo');
  assert.equal(resolveTone('weird'), 'warm');
  assert.equal(resolveVariation('b'), 'B');
  assert.equal(resolveVariation('Z'), 'A');
});

test('deriveKeywords fills keywords from the product name when a row has none', () => {
  const kws = deriveKeywords('Birth Flower Necklace', 'handmade_jewelry', 'hand-stamped gold pendant');
  assert.ok(kws.length >= 3 && kws.length <= 5);
  assert.equal(kws[0], 'birth flower necklace');
  assert.ok(kws.includes('birth flower'));
  assert.ok(deriveKeywords('', 'home_decor').length >= 1);
});

test('sample CSV: 6 rows map to generator inputs with the right category, platform and price', () => {
  const parsed = parseProductCsv(SAMPLE_BULK_CSV);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.rows.length, 6);
  const inputs = parsed.rows.map((r) => r.input);
  assert.deepEqual(inputs.map((i) => i.category), ['handmade_jewelry', 'digital_download', 'home_decor', 'printables', 'home_decor', 'tcg_collectibles']);
  assert.deepEqual(inputs.map((i) => i.platform), ['etsy', 'etsy', 'shopify', 'etsy', 'etsy', 'amazon']);
  assert.deepEqual(inputs.map((i) => i.price), [42, 9, 24, 12, 58, 19]);
  assert.ok(inputs.every((i) => i.productName && i.buyer && i.benefit && i.keywords.length >= 3));
  assert.ok(inputs.every((i) => i.keywords.length <= 5));
  assert.equal(bulkTemplateCsv(), SAMPLE_BULK_CSV);
});

test('bulk generator builds an SEO title, tags, description and score for every row', () => {
  const parsed = parseProductCsv(SAMPLE_BULK_CSV);
  const results = generateBulkRows(parsed.rows);
  assert.equal(results.length, 6);
  assert.ok(results.every((r) => r.ok));
  const sum = bulkSummary(results);
  assert.equal(sum.total, 6);
  assert.equal(sum.ok, 6);
  assert.equal(sum.failed, 0);
  assert.ok(sum.avgScore >= 70, `avg score ${sum.avgScore}`);
  for (const r of results) {
    const l = r.listing;
    assert.ok(l.title.length > 0 && l.title.length <= l.titleLimit);
    assert.equal(l.tags.length, 13);
    assert.ok(l.tags.every((t) => t.length <= TAG_LIMIT));
    assert.ok(l.description.includes('Features') && l.description.includes('FAQ'));
    assert.ok(l.meta.length <= 160);
    assert.ok(l.score >= 70, `${l.productName}: ${l.score}`);
    assert.ok(typeof r.netAfterFees === 'number');
  }
  // $42 Etsy piece: 42 - 0.20 - 6.5% - (3% + 0.25) = 42 - 0.20 - 2.73 - 1.51 = 37.56
  assert.equal(results[0].netAfterFees, 37.56);
});

test('free preview limits the table and export to 2 rows; Pro sees and exports every row', () => {
  assert.equal(FREE_BULK_ROWS, 2);
  assert.equal(visibleBulkCount(6, false), 2);
  assert.equal(visibleBulkCount(1, false), 1);
  assert.equal(visibleBulkCount(6, true), 6);

  const results = generateBulkRows(parseProductCsv(SAMPLE_BULK_CSV).rows);
  const csv = bulkToEnrichedCsv(results);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV starts with a BOM for Excel');
  const roundTrip = parseCsv(csv);
  assert.equal(roundTrip.header[0], 'Product Name');
  assert.ok(roundTrip.header.includes('SEO Title'));
  assert.ok(roundTrip.header.includes('Tags'));
  assert.ok(roundTrip.header.includes('Full Description'));
  assert.ok(roundTrip.header.includes('SEO Score'));
  assert.ok(roundTrip.header.includes('Status'));
  assert.equal(roundTrip.rows.length, 6, 'every row survives a round trip (multi-line descriptions quoted)');
  const scoreIdx = roundTrip.header.indexOf('SEO Score');
  const statusIdx = roundTrip.header.indexOf('Status');
  for (const row of roundTrip.rows) {
    assert.equal(row[statusIdx], 'ok');
    assert.ok(Number(row[scoreIdx]) >= 70);
    assert.ok(row[roundTrip.header.indexOf('Tags')].split(',').length === 13);
  }
});

test('bulk CSV reports missing name column and skips rows without a product name', () => {
  const noCol = parseProductCsv('Category,Price\nHome Decor,20\n');
  assert.equal(noCol.ok, false);
  assert.equal(noCol.code, 'missingNameColumn');

  const withBadRow = parseProductCsv('Title,Price,Category\n,10,Home Decor\nSpeckled Mug,24,Home Decor\n');
  assert.equal(withBadRow.ok, true);
  assert.equal(withBadRow.rows[0].error, 'missingName');
  assert.equal(withBadRow.rows[1].error, '');
  const results = generateBulkRows(withBadRow.rows);
  assert.equal(results[0].ok, false);
  assert.equal(results[1].ok, true);
  const sum = bulkSummary(results);
  assert.equal(sum.total, 2);
  assert.equal(sum.ok, 1);
  assert.equal(sum.failed, 1);
  const csv = bulkToEnrichedCsv(results);
  const rt = parseCsv(csv);
  assert.equal(rt.rows.length, 2);
  assert.match(rt.rows[0][rt.header.indexOf('Status')], /^error: missingName$/);
});

/* ───────── Pro license ───────── */

const MONTHLY_ID = PRO_PRODUCTS[0].id;
const LIFETIME_ID = PRO_PRODUCTS[1].id;

function fakeFetchByProduct(handler) {
  const calls = [];
  const impl = async (url, init) => {
    const productId = init.body.get('product_id');
    calls.push({ url, init, productId, key: init.body.get('license_key') });
    return handler(productId, init.body.get('license_key'));
  };
  impl.calls = calls;
  return impl;
}

test('license state round-trips, can be removed, and product IDs match the Gumroad products', () => {
  assert.equal(MONTHLY_ID, 'CzoD003z1uFkgSPXsOCaRA==');
  assert.equal(LIFETIME_ID, 'C9y-omvt9z6PmX9F_xBP2w==');
  const storage = memStorage();
  assert.deepEqual(loadLicense(storage), emptyLicense());
  assert.equal(isProActive(storage), false);
  saveLicense(storage, { active: true, key: 'AAAA-BBBB-CCCC-DDDD', plan: 'lifetime', productId: LIFETIME_ID, email: 'buyer@example.com', purchaseId: 'sale_1', verifiedAt: '2026-12-24T00:00:00Z' });
  assert.equal(isProActive(storage), true);
  const loaded = loadLicense(storage);
  assert.equal(loaded.plan, 'lifetime');
  assert.equal(loaded.key, 'AAAA-BBBB-CCCC-DDDD');
  assert.ok(storage.getItem(LICENSE_STORAGE_KEY));
  clearLicense(storage);
  assert.equal(isProActive(storage), false);
  assert.equal(maskLicenseKey('AAAA-BBBB-CCCC-DDDD'), 'AAAA…DDDD');

  assert.equal(purchaseInactiveReason({ refunded: true }), 'refunded');
  assert.equal(purchaseInactiveReason({ chargebacked: true }), 'chargebacked');
  assert.equal(purchaseInactiveReason({ disputed: true }), 'disputed');
  assert.equal(purchaseInactiveReason({ subscription_cancelled_at: '2026-12-01T00:00:00Z' }), 'subscription_cancelled');
  assert.equal(purchaseInactiveReason({ subscription_ended_at: '2026-12-01T00:00:00Z' }), 'subscription_ended');
  assert.equal(purchaseInactiveReason({ subscription_failed_at: '2026-12-01T00:00:00Z' }), 'subscription_failed');
  assert.equal(purchaseInactiveReason({}), '');
  assert.ok(licenseErrorKey('refunded').startsWith('lic.'));
});

test('verifyListingmintProKey accepts a monthly key on the first product', async () => {
  const fetchImpl = fakeFetchByProduct(async (productId) => ({
    status: 200,
    json: async () => ({
      success: productId === MONTHLY_ID,
      purchase: { product_id: MONTHLY_ID, email: 'm@example.com', sale_id: 'sale_m', refunded: false, disputed: false, chargebacked: false, subscription_ended_at: null, subscription_cancelled_at: null, subscription_failed_at: null },
    }),
  }));
  const out = await verifyListingmintProKey(' KEY-M ', { fetchImpl });
  assert.equal(out.ok, true);
  assert.equal(out.code, 'ok');
  assert.equal(out.plan, 'monthly');
  assert.equal(out.license.plan, 'monthly');
  assert.equal(out.license.productId, MONTHLY_ID);
  assert.equal(out.license.key, 'KEY-M');
  assert.equal(out.license.email, 'm@example.com');
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(fetchImpl.calls[0].url, VERIFY_URL);
  assert.equal(fetchImpl.calls[0].init.method, 'POST');
  assert.equal(fetchImpl.calls[0].init.body.get('increment_uses_count'), 'false');
  assert.equal(fetchImpl.calls[0].init.body.get('product_id'), MONTHLY_ID);
});

test('verifyListingmintProKey falls through to the lifetime product when the key is not a monthly key', async () => {
  const fetchImpl = fakeFetchByProduct(async (productId) => ({
    status: productId === MONTHLY_ID ? 404 : 200,
    json: async () => (productId === MONTHLY_ID
      ? { success: false, message: 'That license does not exist for the provided product.' }
      : { success: true, purchase: { product_id: LIFETIME_ID, email: 'l@example.com', sale_id: 'sale_l', refunded: false, disputed: false, chargebacked: false } }),
  }));
  const out = await verifyListingmintProKey('KEY-L', { fetchImpl });
  assert.equal(out.ok, true);
  assert.equal(out.plan, 'lifetime');
  assert.equal(out.license.plan, 'lifetime');
  assert.equal(out.license.productId, LIFETIME_ID);
  assert.equal(fetchImpl.calls.length, 2);
  assert.deepEqual(fetchImpl.calls.map((c) => c.productId), [MONTHLY_ID, LIFETIME_ID]);
});

test('verifyListingmintProKey rejects refunded, chargeback, disputed and cancelled/ended subscriptions', async () => {
  const base = { product_id: MONTHLY_ID, email: 'x@example.com', sale_id: 's' };
  const cases = [
    [{ ...base, refunded: true }, 'refunded'],
    [{ ...base, chargebacked: true }, 'chargebacked'],
    [{ ...base, disputed: true }, 'disputed'],
    [{ ...base, subscription_cancelled_at: '2026-12-01T00:00:00Z' }, 'subscription_cancelled'],
    [{ ...base, subscription_ended_at: '2026-12-01T00:00:00Z' }, 'subscription_ended'],
    [{ ...base, subscription_failed_at: '2026-12-01T00:00:00Z' }, 'subscription_failed'],
  ];
  for (const [purchase, code] of cases) {
    const fetchImpl = fakeFetchByProduct(async () => ({ status: 200, json: async () => ({ success: true, purchase }) }));
    const out = await verifyListingmintProKey('KEY', { fetchImpl });
    assert.equal(out.ok, false, code);
    assert.equal(out.code, code);
    assert.equal(fetchImpl.calls.length, 1, `${code}: do not retry the other product after a flagged purchase`);
  }
});

test('verifyListingmintProKey: bogus key, wrong product, network failure and empty input are handled gracefully', async () => {
  const bogus = await verifyListingmintProKey('BOGUS-KEY', {
    fetchImpl: fakeFetchByProduct(async () => ({ status: 404, json: async () => ({ success: false, message: 'That license does not exist for the provided product.' }) })),
  });
  assert.equal(bogus.ok, false);
  assert.equal(bogus.code, 'not_found');
  assert.equal(licenseErrorKey(bogus.code), 'lic.errInvalid');

  const network = await verifyListingmintProKey('KEY', { fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(network.ok, false);
  assert.equal(network.code, 'network');

  let called = 0;
  const empty = await verifyListingmintProKey('   ', { fetchImpl: async () => { called += 1; return { json: async () => ({ success: true }) }; } });
  assert.equal(empty.ok, false);
  assert.equal(empty.code, 'empty');
  assert.equal(called, 0);

  const wrong = await verifyListingmintProKey('KEY', {
    fetchImpl: fakeFetchByProduct(async () => ({ status: 200, json: async () => ({ success: true, purchase: { product_id: 'OTHER', refunded: false } }) })),
  });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.code, 'not_found');
});
