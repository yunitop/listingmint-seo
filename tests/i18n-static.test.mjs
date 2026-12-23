import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICT, LANGUAGES, t, getLang } from '../js/i18n.js';
import * as E from '../js/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('i18n: EN / KO / JA dictionaries have identical keys and no empty strings', () => {
  const en = Object.keys(DICT.en).sort();
  assert.equal(en.length, Object.keys(DICT.en).length);
  for (const lang of ['ko', 'ja']) {
    const keys = Object.keys(DICT[lang]).sort();
    assert.deepEqual(keys, en, `${lang} keys differ from en`);
    for (const k of keys) assert.ok(String(DICT[lang][k]).trim().length > 0, `${lang}.${k} is empty`);
  }
  for (const k of en) assert.ok(String(DICT.en[k]).trim().length > 0, `en.${k} is empty`);
  assert.equal(LANGUAGES[0].code, 'en');
  assert.equal(getLang(), 'en', 'first-visit language must be EN');
});

test('i18n: English dictionary has no Hangul, KO/JA are translated, interpolation works', () => {
  const hangul = /[\uAC00-\uD7A3]/;
  for (const v of Object.values(DICT.en)) assert.ok(!hangul.test(String(v)), `Hangul in EN: ${v}`);
  assert.notEqual(DICT.ko['nav.generator'], DICT.en['nav.generator']);
  assert.notEqual(DICT.ja['nav.generator'], DICT.en['nav.generator']);
  assert.match(DICT.ko['nav.generator'], hangul);
  const meta = t('res.tagsMeta', { count: 13 });
  assert.ok(meta.includes('13'));
  assert.equal(t('res.tagsMeta', { count: 13 }), DICT.en['res.tagsMeta'].replace('{count}', '13'));
  assert.equal(t('does.not.exist'), 'does.not.exist');
  assert.match(DICT.en['pro.checkoutSoon'], /Checkout opens soon/);
});

test('every static data-i18n key in index.html exists in all dictionaries', () => {
  const html = read('index.html');
  const keys = new Set();
  const re = /data-i18n(?:-placeholder|-aria)?="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) keys.add(m[1]);
  assert.ok(keys.size > 60, `expected many keys, got ${keys.size}`);
  for (const k of keys) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang][k], `missing ${lang}.${k}`);
  }
  // nav tab labels exist
  for (const k of ['nav.generator', 'nav.auditor', 'nav.calc', 'nav.saved']) assert.ok(keys.has(k) || DICT.en[k]);
});

test('every literal t() key used in app.js exists in all dictionaries', () => {
  const js = read('js/app.js');
  const keys = new Set();
  const re = /\bt\('([a-zA-Z0-9_.]+)'/g;
  let m;
  while ((m = re.exec(js))) keys.add(m[1]);
  assert.ok(keys.size > 40, `expected many t() keys, got ${keys.size}`);
  for (const k of keys) {
    if (k.endsWith('.')) continue;
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang][k], `missing ${lang}.${k}`);
  }
});

test('dynamic checklist / status / diagnostic codes all have dictionary entries', () => {
  for (const id of Object.keys(E.CHECK_WEIGHTS)) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang]['check.' + id], `check.${id} (${lang})`);
  }
  for (const v of E.VARIATIONS) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang]['res.variant' + v], `variant ${v}`);
  }
  for (const s of ['good', 'warn', 'issue']) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang]['aud.tagStatus.' + s], `tagStatus ${s}`);
  }
  for (const r of ['toolong', 'duplicate', 'weak', 'good']) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang]['aud.reason.' + r], `reason ${r}`);
  }
  for (const c of ['titleTooLong', 'titleShort', 'titleEmpty', 'tooManyTags', 'emptySlots', 'tagTooLong', 'tagDuplicate', 'tagWeak', 'repeatedWord']) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang]['aud.diag.' + c], `diag ${c}`);
  }
  for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang]['aud.diagAllClear'], 'diagAllClear');
  for (const id of E.CATEGORY_IDS) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang][E.CATEGORIES[id].labelKey], `cat ${id}`);
  }
  for (const tone of E.TONES) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang]['tone.' + tone], `tone ${tone}`);
  }
  for (const k of ['res.gradeExcellent', 'res.gradeGood', 'res.gradeWeak']) {
    for (const lang of ['en', 'ko', 'ja']) assert.ok(DICT[lang][k], k);
  }
});

test('static shell is pure English (no Hangul) and carries no personal details', () => {
  const hangul = /[\uAC00-\uD7A3]/;
  for (const f of ['index.html', 'styles.css', 'manifest.json', 'config.js', 'sw.js', 'ads.txt', 'robots.txt', 'sitemap.xml', 'vercel.json']) {
    const text = read(f);
    assert.ok(!hangul.test(text), `Hangul found in ${f}`);
    assert.ok(!/designgage|지노|jino96|yunitop30|@gmail\.com|@naver\.com|\+84|\+82/i.test(text), `personal detail in ${f}`);
  }
  const html = read('index.html');
  assert.match(html, /<html lang="en" data-theme="light">/);
  assert.match(html, /<title>ListingMint/);
  assert.match(html, /rel="manifest"/);
  assert.match(read('js/app.js'), /serviceWorker\.register\('\/sw\.js'\)/);
  const cfg = read('config.js');
  assert.match(cfg, /CHECKOUT_URL_MONTHLY:\s*'https:\/\/goodpicklab\.gumroad\.com\/l\/listingmint-pro-monthly'/);
  assert.match(cfg, /CHECKOUT_URL_LIFETIME:\s*'https:\/\/goodpicklab\.gumroad\.com\/l\/listingmint-pro-lifetime'/);
});

test('required PWA / SEO assets exist with real content', () => {
  const files = [
    'index.html', 'styles.css', 'config.js', 'manifest.json', 'sw.js', 'ads.txt', 'robots.txt', 'sitemap.xml',
    'og-image.png', 'favicon.svg', 'vercel.json', 'js/app.js', 'js/engine.js', 'js/i18n.js',
    'fonts/fonts.css', 'fonts/Inter-400-normal.woff2', 'fonts/Pretendard-Regular.otf', 'fonts/Pretendard-Bold.otf',
    'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  ];
  for (const f of files) {
    const st = fs.statSync(path.join(ROOT, f));
    assert.ok(st.size > 0, `${f} is empty`);
  }
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.short_name, 'ListingMint');
  assert.equal(manifest.display, 'standalone');
  const sizes = manifest.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));

  // PNG signature + dimensions
  const pngSize = (rel) => {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.deepEqual([...buf.subarray(1, 4)].map((c) => String.fromCharCode(c)).join(''), 'PNG');
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  };
  assert.deepEqual(pngSize('icons/icon-192.png'), [192, 192]);
  assert.deepEqual(pngSize('icons/icon-512.png'), [512, 512]);
  assert.deepEqual(pngSize('icons/icon-maskable-512.png'), [512, 512]);
  assert.deepEqual(pngSize('og-image.png'), [1200, 630]);

  const sw = read('sw.js');
  for (const asset of ['/index.html', '/styles.css', '/js/app.js', '/js/engine.js', '/js/i18n.js', '/manifest.json']) {
    assert.ok(sw.includes(`'${asset}'`), `sw precache missing ${asset}`);
  }
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.cleanUrls, true);
  assert.ok(Array.isArray(vercel.headers) && vercel.headers.length >= 3);
});

test('engine content sanity: no stray placeholders/undefined in generated copy', () => {
  for (const category of E.CATEGORY_IDS) {
    const l = E.buildListing({ ...E.SAMPLE_INPUT, category }, 'A');
    for (const txt of [l.title, l.description, l.meta, l.social, ...l.bullets]) {
      assert.ok(!/\bundefined\b|\bnull\b|\[object/.test(txt), `${category}: ${txt.slice(0, 80)}`);
    }
    for (const tag of E.CATEGORIES[category].tagBank) assert.ok(tag.length <= 20, `${category} bank tag too long: "${tag}" (${tag.length})`);
  }
});
