import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `expected ${a} ≈ ${b}`);

test('platform rules: Etsy 140 / Amazon 200 / Shopify 70; tags 20 chars × 13', () => {
  assert.equal(E.PLATFORMS.etsy.titleLimit, 140);
  assert.equal(E.PLATFORMS.amazon.titleLimit, 200);
  assert.equal(E.PLATFORMS.shopify.titleLimit, 70);
  for (const p of Object.values(E.PLATFORMS)) {
    assert.equal(p.tagLimit, 20);
    assert.equal(p.tagCount, 13);
  }
  assert.equal(E.CATEGORY_IDS.length, 10);
  assert.deepEqual(E.TONES, ['warm', 'luxury', 'seo', 'gift']);
  assert.deepEqual(E.VARIATIONS, ['A', 'B', 'C']);
});

test('generated listings obey every platform limit, tag rule and score 100 (360-combo matrix)', () => {
  for (const platform of Object.keys(E.PLATFORMS)) {
    for (const category of E.CATEGORY_IDS) {
      for (const tone of E.TONES) {
        for (const v of E.VARIATIONS) {
          const l = E.buildListing({ ...E.SAMPLE_INPUT, platform, category, tone }, v);
          const P = E.PLATFORMS[platform];
          const label = `${platform}/${category}/${tone}/${v}`;
          assert.ok(l.title.length <= P.titleLimit, `${label} title ${l.title.length} > ${P.titleLimit}`);
          assert.ok(l.title.length >= 30, `${label} title too short: ${l.title}`);
          assert.equal(l.tags.length, 13, `${label} tag count`);
          assert.equal(new Set(l.tags).size, 13, `${label} duplicate tags`);
          for (const tag of l.tags) {
            assert.ok(tag.length >= 1 && tag.length <= 20, `${label} tag "${tag}" (${tag.length})`);
          }
          assert.equal(l.tagsText, l.tags.join(', '));
          assert.equal(l.bullets.length, 5, `${label} bullets`);
          assert.ok(l.meta.length >= 70 && l.meta.length <= 160, `${label} meta ${l.meta.length}`);
          assert.ok(l.description.length > 400, `${label} description too short`);
          assert.equal(l.score, 100, `${label} score ${l.score} ${JSON.stringify(l.checklist.filter((c) => !c.ok))}`);
          assert.ok(l.checklist.every((c) => c.ok), `${label} checklist`);
          assert.equal(l.grade, 'excellent');
          assert.ok(E.hasAllSections(l.description), `${label} sections`);
          const audit = E.auditListing({ title: l.title, tags: l.tagsText, platform });
          assert.equal(audit.score, 100, `${label} audit ${audit.score}: ${audit.diagnostics.map((d) => d.code)}`);
          assert.equal(audit.diagnostics[0].code, 'allClear');
        }
      }
    }
  }
});

test('variations A / B / C differ in title, bullets and tags', () => {
  const v = E.buildVariations(E.SAMPLE_INPUT);
  assert.notEqual(v.A.title, v.B.title);
  assert.notEqual(v.B.title, v.C.title);
  assert.notEqual(v.A.title, v.C.title);
  assert.notDeepEqual(v.A.bullets, v.B.bullets);
  assert.notDeepEqual(v.B.bullets, v.C.bullets);
  assert.notDeepEqual(v.A.tags, v.B.tags);
  assert.notDeepEqual(v.A.tags, v.C.tags);
  assert.notEqual(v.A.description, v.B.description);
  for (const k of ['A', 'B', 'C']) assert.equal(v[k].variation, k);
});

test('keyword cleanup: duplicates removed, overlong keywords truncated, tags stay ≤ 20 & unique', () => {
  const kws = E.splitKeywords('Gift, gift,  GIFT ,soy candle, a very long keyword that cannot fit in twenty chars, soy candle');
  assert.deepEqual(kws, ['gift', 'soy candle', 'a very long keyword that cannot fit in twenty chars']);
  const l = E.buildListing({
    productName: 'Soy Candle',
    platform: 'etsy',
    category: 'home_decor',
    keywords: ['Gift, gift, GIFT', 'a very long keyword that cannot fit in twenty chars', 'soy candle', 'Home Decor', 'soy candle'],
    buyer: 'people who love cozy rooms',
    benefit: 'Hand-poured soy wax with a warm amber scent.',
    tone: 'luxury',
  }, 'A');
  assert.equal(l.tags.length, 13);
  assert.equal(new Set(l.tags).size, 13);
  for (const tag of l.tags) assert.ok(tag.length <= 20, `tag too long: ${tag}`);
  assert.ok(l.tags.every((tag) => tag === E.normalizeTag(tag)));
  assert.ok(l.tags.length <= 13);
  assert.ok(l.score >= 0 && l.score <= 100);
  assert.ok(l.title.length <= 140);
  assert.ok(l.meta.length <= 160);

  // User keywords that share a word (mug ×3) are still all included, and the listing stays clean.
  const mug = {
    productName: 'Custom Pet Portrait Mug', platform: 'etsy', category: 'pet',
    keywords: ['pet portrait mug', 'dog mom gift', 'custom mug', 'pet lover gift', 'coffee mug'],
    buyer: 'dog moms and pet lovers', benefit: 'A custom watercolor portrait mug made from one photo of their pet.', tone: 'gift',
  };
  for (const v of ['A', 'B', 'C']) {
    const m = E.buildListing(mug, v);
    assert.equal(m.score, 100, `${v} score`);
    for (const k of mug.keywords) assert.ok(m.tags.includes(k), `${v} missing keyword tag ${k}`);
    assert.equal(E.auditListing({ title: m.title, tags: m.tagsText, platform: 'etsy' }).score, 100);
  }
});

test('smartTitle, fitText and fitTag respect boundaries', () => {
  assert.equal(E.smartTitle('birth flower necklace for mom'), 'Birth Flower Necklace for Mom');
  assert.equal(E.smartTitle('DIY iPhone 3D print'), 'DIY iPhone 3D Print');
  assert.equal(E.fitText('one two three four five six', 15).length <= 15, true);
  assert.equal(E.fitText('one two three four five six', 16, { ellipsis: true }).endsWith('…'), true);
  assert.ok(E.fitText('averyveryverylongwordwithoutspaces', 10).length <= 10);
  assert.equal(E.fitText('short', 10), 'short');
  assert.equal(E.fitTag('Personalized Gift for Mom and Grandma', 20).length <= 20, true);
  assert.ok(!E.fitTag('Personalized Gift for Mom and Grandma', 20).endsWith(' '));
  assert.equal(E.fitTag("Women's Day Gift!", 20), 'womens day gift');
  assert.equal(E.fitTag('   ', 20), '');
});

test('SEO score: weights sum to 100, bounded 0–100, poor input scores low', () => {
  const total = Object.values(E.CHECK_WEIGHTS).reduce((a, b) => a + b, 0);
  assert.equal(total, 100);
  assert.equal(Object.keys(E.CHECK_WEIGHTS).length, 9);
  assert.ok(E.CHECK_WEIGHTS.titleFrontLoad > 0);
  assert.ok(E.CHECK_WEIGHTS.tagLength > 0);
  assert.ok(E.CHECK_WEIGHTS.duplicateWords > 0);
  assert.ok(E.CHECK_WEIGHTS.cta > 0);

  const good = E.evaluateListing(E.buildListing(E.SAMPLE_INPUT, 'A'));
  assert.equal(good.score, 100);
  assert.equal(good.items.length, 9);

  const poor = E.evaluateListing({
    platform: 'etsy',
    keywords: ['birth flower necklace'],
    title: 'cute',
    tags: ['cute', 'cute', 'x', 'this tag is far too long to be allowed'],
    description: 'A nice necklace.',
    meta: 'too short',
  });
  assert.ok(poor.score >= 0 && poor.score < 50, `poor score ${poor.score}`);
  const failed = poor.items.filter((i) => !i.ok).map((i) => i.id);
  for (const id of ['titleFrontLoad', 'titleLength', 'tagLength', 'tagCount', 'duplicateWords', 'descSections', 'metaLength', 'cta']) {
    assert.ok(failed.includes(id), `expected ${id} to fail`);
  }
});

test('description follows Hook → Features → Specs → Care & Shipping → FAQ → CTA', () => {
  const l = E.buildListing(E.SAMPLE_INPUT, 'A');
  const d = l.description;
  const order = ['Features', 'Specs', 'Care & Shipping', 'FAQ'];
  const idx = order.map((h) => d.indexOf(`\n${h}\n`));
  for (const i of idx) assert.ok(i > 30);
  assert.deepEqual([...idx].sort((a, b) => a - b), idx);
  assert.ok(d.slice(0, idx[0]).length >= 30, 'hook present');
  assert.ok(d.includes('Q: ') && d.includes('A: '));
  assert.match(d.slice(-280).toLowerCase(), /(add to cart|add it to your cart)/);
  assert.match(l.meta, /shop now|order yours|order today/i);
  assert.ok(l.meta.length <= 160);
  assert.ok(l.social.includes('#'));
  assert.ok(!/\n{3,}/.test(d));
});

/* ───────── profit calculator ───────── */

test('Etsy profit: $0.20 listing + 6.5% transaction + 3% + $0.25 processing', () => {
  const r = E.calcProfit(E.DEFAULT_CALC); // 45 / 8 / 4 / 10% ad
  assert.equal(r.platform, 'etsy');
  assert.equal(r.valid, true);
  close(r.fees.listing, 0.2);
  close(r.fees.transaction, 2.925);
  close(r.fees.processing, 1.6);
  close(r.fees.referral, 0);
  close(r.fees.total, 4.725);
  close(r.adSpend, 4.5);
  close(r.preAdProfit, 28.275);
  close(r.netProfit, 23.775);
  close(r.marginPct, 52.833333333333, 1e-6);
  close(r.breakEvenRoas, 45 / 28.275, 1e-9);
  close(r.currentRoas, 10);
  assert.equal(E.round2(r.netProfit), 23.78);
  assert.equal(E.round2(r.fees.transaction), 2.93);
  assert.equal(E.round2(r.fees.processing), 1.6);
});

test('Shopify profit: 2.9% + $0.30 card processing', () => {
  const r = E.calcProfit({ platform: 'shopify', price: 50, cogs: 20, shipping: 5, adPct: 10 });
  close(r.fees.listing, 0);
  close(r.fees.transaction, 0);
  close(r.fees.processing, 1.75);
  close(r.fees.total, 1.75);
  close(r.adSpend, 5);
  close(r.netProfit, 18.25);
  close(r.marginPct, 36.5);
  close(r.breakEvenRoas, 50 / 23.25);
  close(r.currentRoas, 10);
  assert.equal(E.round2(r.netProfit), 18.25);
});

test('Amazon profit: 15% referral default, editable referral rate', () => {
  const r = E.calcProfit({ platform: 'amazon', price: 40, cogs: 12, shipping: 3, adPct: 8 });
  assert.equal(r.referralPct, 15);
  close(r.fees.referral, 6);
  close(r.fees.total, 6);
  close(r.adSpend, 3.2);
  close(r.netProfit, 15.8);
  close(r.marginPct, 39.5);
  close(r.breakEvenRoas, 40 / 19);
  assert.equal(E.round2(r.netProfit), 15.8);

  const r2 = E.calcProfit({ platform: 'amazon', price: 40, cogs: 12, shipping: 3, adPct: 8, referralPct: 20 });
  close(r2.fees.referral, 8);
  close(r2.netProfit, 13.8);
  close(r2.marginPct, 34.5);
  close(r2.breakEvenRoas, 40 / 17);
});

test('profit edge cases: zero ad spend, negative profit, impossible break-even, invalid price', () => {
  const noAds = E.calcProfit({ platform: 'etsy', price: 30, cogs: 5, shipping: 2, adPct: 0 });
  assert.equal(noAds.currentRoas, null);
  assert.equal(noAds.adSpend, 0);
  close(noAds.netProfit, 30 - (0.2 + 30 * 0.065 + 30 * 0.03 + 0.25) - 5 - 2);

  const loss = E.calcProfit({ platform: 'etsy', price: 10, cogs: 12, shipping: 2, adPct: 20 });
  assert.ok(loss.netProfit < 0);
  assert.ok(loss.marginPct < 0);
  assert.equal(loss.breakEvenRoas, null);

  const zero = E.calcProfit({ platform: 'etsy', price: 0, cogs: 0, shipping: 0, adPct: 0 });
  assert.equal(zero.valid, false);
  assert.equal(zero.netProfit, 0);
  assert.equal(zero.marginPct, 0);

  const junk = E.calcProfit({ platform: 'shopify', price: 'abc', cogs: '', shipping: null, adPct: undefined });
  assert.equal(junk.valid, false);
  assert.equal(junk.netProfit, 0);
});

/* ───────── tag auditor ───────── */

test('auditor diagnoses over-length, duplicate, weak tags, empty slots and repeated words (sample)', () => {
  const r = E.auditListing(E.AUDIT_SAMPLE);
  assert.equal(r.platform, 'etsy');
  assert.equal(r.titleLength, 124);
  assert.equal(r.titleStatus, 'good');
  assert.equal(r.count, 12);
  assert.equal(r.emptySlots, 1);
  assert.deepEqual(r.summary, { good: 9, warn: 1, issue: 2 });
  assert.equal(r.score, 65);
  assert.ok(r.score >= 0 && r.score <= 100);

  const byN = Object.fromEntries(r.tags.map((x) => [x.n, x]));
  assert.equal(byN[10].status, 'warn');
  assert.deepEqual(byN[10].reasons, ['weak']);
  assert.equal(byN[10].tag, 'cute');
  assert.equal(byN[11].status, 'issue');
  assert.deepEqual(byN[11].reasons, ['duplicate']);
  assert.equal(byN[11].duplicateOf, 1);
  assert.equal(byN[12].status, 'issue');
  assert.deepEqual(byN[12].reasons, ['toolong']);
  assert.equal(byN[12].length, 37);
  assert.equal(byN[1].status, 'good');
  assert.deepEqual(byN[1].reasons, []);

  const codes = r.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('tagTooLong'));
  assert.ok(codes.includes('tagDuplicate'));
  assert.ok(codes.includes('tagWeak'));
  assert.ok(codes.includes('emptySlots'));
  assert.ok(codes.includes('repeatedWord') || r.repeated.length > 0);
  assert.ok(r.repeated.some((x) => x.word === 'necklace' && x.count === 4));
  assert.ok(r.repeated.some((x) => x.word === 'gift' && x.count === 4));
  assert.ok(!r.repeated.some((x) => x.word === 'jewelry'), '3 uses is allowed; 4+ is flagged');
  const long = r.diagnostics.find((d) => d.code === 'tagTooLong');
  assert.equal(long.n, 12);
  assert.equal(long.limit, 20);
  const dup = r.diagnostics.find((d) => d.code === 'tagDuplicate');
  assert.equal(dup.n, 11);
  assert.equal(dup.of, 1);
  const weak = r.diagnostics.find((d) => d.code === 'tagWeak');
  assert.equal(weak.tag, 'cute');

  assert.ok(r.suggestions.length > 0 && r.suggestions.length <= 8);
  for (const s of r.suggestions) {
    assert.ok(s.length <= 20);
    assert.ok(!r.tags.some((x) => x.tag === s), `suggestion already used: ${s}`);
  }
});

test('auditor: clean generated listing passes; title limits vary per platform', () => {
  const gen = E.buildListing(E.SAMPLE_INPUT, 'A');
  const clean = E.auditListing({ title: gen.title, tags: gen.tagsText, platform: 'etsy' });
  assert.equal(clean.score, 100);
  assert.equal(clean.summary.good, 13);
  assert.equal(clean.emptySlots, 0);
  assert.equal(clean.diagnostics[0].code, 'allClear');
  assert.equal(clean.diagnostics.length, 1);

  const longTitle = 'a'.repeat(160);
  const etsy = E.auditListing({ platform: 'etsy', title: longTitle, tags: gen.tagsText });
  assert.equal(etsy.titleStatus, 'issue');
  assert.ok(etsy.diagnostics.some((d) => d.code === 'titleTooLong' && d.limit === 140));
  const amazon = E.auditListing({ platform: 'amazon', title: longTitle, tags: gen.tagsText });
  assert.equal(amazon.titleStatus, 'good');
  const shopify = E.auditListing({ platform: 'shopify', title: longTitle, tags: gen.tagsText });
  assert.equal(shopify.titleStatus, 'issue');

  const short = E.auditListing({ platform: 'etsy', title: 'Ring', tags: ['ring'] });
  assert.equal(short.titleStatus, 'warn');
  assert.ok(short.diagnostics.some((d) => d.code === 'titleShort'));

  const many = E.auditListing({ platform: 'etsy', title: gen.title, tags: [...gen.tags, 'extra tag'].join(', ') });
  assert.equal(many.count, 14);
  assert.equal(many.emptySlots, 0);
  assert.ok(many.diagnostics.some((d) => d.code === 'tooManyTags' && d.keep === 13));

  const empty = E.auditListing({ platform: 'etsy', title: '', tags: '' });
  assert.equal(empty.count, 0);
  assert.equal(empty.emptySlots, 13);
  assert.equal(empty.titleStatus, 'empty');
  assert.equal(empty.score, 100 - 10 - 39);
});

test('auditor: splitTagInput handles commas, newlines and blank entries', () => {
  assert.deepEqual(E.splitTagInput('a, b,\n c\n\n , d '), ['a', 'b', 'c', 'd']);
  assert.deepEqual(E.splitTagInput(['x', ' y ', '']), ['x', 'y']);
  assert.equal(E.isWeakTag('cute'), true);
  assert.equal(E.isWeakTag('ring'), true);
  assert.equal(E.isWeakTag('birth flower gift'), false);
  assert.equal(E.isWeakTag('skincare'), false);
});
