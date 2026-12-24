/* ListingMint — app wiring. All state stays in this browser (localStorage). */

import { t, applyI18n, getLang, setLang, loadLang, DICT } from './i18n.js';
import {
  PLATFORMS, CATEGORIES, CATEGORY_IDS, TONES, VARIATIONS, META_LIMIT, TAG_LIMIT,
  SAMPLE_INPUT, AUDIT_SAMPLE, DEFAULT_CALC, CALC_PLATFORMS,
  buildVariations, calcProfit, auditListing, round2, collapse,
} from './engine.js';
import {
  FREE_BULK_ROWS, parseProductCsv, generateBulkRows, visibleBulkCount, bulkSummary,
  bulkToEnrichedCsv, SAMPLE_BULK_CSV, bulkTemplateCsv,
} from './bulk.js';
import { KEYWORD_PACKS, getPack, isPackFree, packToGeneratorInput } from './packs.js';
import {
  PRO_PRODUCTS, VERIFY_URL, loadLicense, saveLicense, clearLicense,
  maskLicenseKey, verifyListingmintProKey, licenseErrorKey,
} from './license.js';

const CFG = (typeof window !== 'undefined' && window.LISTINGMINT_CONFIG) || {};
const trimUrl = (v) => (typeof v === 'string' ? v.trim() : '');
const CHECKOUT_URL = trimUrl(CFG.CHECKOUT_URL);
const PRO_CHECKOUT_URLS = {
  monthly: trimUrl(CFG.CHECKOUT_URL_MONTHLY),
  lifetime: trimUrl(CFG.CHECKOUT_URL_LIFETIME),
};
const PRO_PRODUCTS_CFG = [
  { id: trimUrl(CFG.PRO_PRODUCT_ID_MONTHLY) || PRO_PRODUCTS[0].id, plan: 'monthly' },
  { id: trimUrl(CFG.PRO_PRODUCT_ID_LIFETIME) || PRO_PRODUCTS[1].id, plan: 'lifetime' },
];
const PRO_VERIFY_URL = trimUrl(CFG.PRO_VERIFY_URL) || VERIFY_URL;

const KEYS = {
  saved: 'listingmint.saved.v1',
  theme: 'listingmint.theme',
  lang: 'listingmint.lang',
};

const ls = {
  getItem(k) { try { return localStorage.getItem(k); } catch { return null; } },
  setItem(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  removeItem(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

const TABS = ['generator', 'auditor', 'calc', 'packs', 'bulk', 'saved'];
const MAX_SAVED = 100;

const state = {
  tab: 'generator',
  theme: 'light',
  gen: {
    productName: '',
    platform: 'etsy',
    category: 'handmade_jewelry',
    keywords: [],
    buyer: '',
    benefit: '',
    tone: 'warm',
    variation: 'A',
    current: null,
    listings: null,
  },
  aud: { platform: 'etsy', title: '', tagsText: '', result: null },
  calc: { ...DEFAULT_CALC },
  saved: [],
  bulk: { results: null, error: '' },
  licMsg: { text: '', kind: '' },
};

/* ───────── helpers ───────── */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}

function csvCell(v) {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-show'), 2200);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to legacy path */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
function fmtMoney(n) {
  return usdFmt.format(round2(Math.abs(Number(n) || 0)));
}
function fmtSigned(n, sign) {
  const v = round2(Number(n) || 0);
  const body = usdFmt.format(Math.abs(v));
  if (v < 0) return `−${body}`;
  return sign === '+' ? `+${body}` : body;
}
function fmtPct1(n) {
  return `${(Math.round((Number(n) || 0) * 10) / 10).toFixed(1)}%`;
}
function fmtRoas(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return `${n.toFixed(2)}×`;
}

const ICONS = {
  copy: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  check: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M3 8.4 6.4 11.8 13 4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  save: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1Z"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>',
};

const enLabel = (key) => DICT.en[key] || key;

/* ───────── theme ───────── */

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(KEYS.theme); } catch { /* ignore */ }
  state.theme = saved === 'dark' ? 'dark' : 'light';
  applyTheme();
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const btn = $('#themeToggle');
  if (btn) btn.setAttribute('aria-pressed', state.theme === 'dark' ? 'true' : 'false');
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(KEYS.theme, state.theme); } catch { /* ignore */ }
  applyTheme();
}

/* ───────── tabs ───────── */

function setTab(tab, opts = {}) {
  if (!TABS.includes(tab)) tab = 'generator';
  state.tab = tab;
  $$('.tab').forEach((btn) => {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;
  });
  TABS.forEach((name) => {
    const panel = document.getElementById('panel-' + name);
    if (panel) panel.hidden = name !== tab;
  });
  if (!opts.silent) {
    try {
      const base = location.pathname + location.search;
      history.replaceState(null, '', tab === 'generator' ? base : `#${tab}`);
    } catch { /* ignore */ }
  }
  if (tab === 'saved') renderSaved();
  if (tab === 'packs') renderPacks();
  if (tab === 'bulk') renderBulk();
}

/* ───────── generator: inputs ───────── */

function syncSeg(container, key, value) {
  if (!container) return;
  $$('button', container).forEach((b) => {
    const on = b.dataset[key] === value;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
}

function buildCategoryOptions() {
  const sel = $('#category');
  if (!sel) return;
  sel.innerHTML = CATEGORY_IDS.map((id) => `<option value="${id}">${esc(t(CATEGORIES[id].labelKey))}</option>`).join('');
  sel.value = state.gen.category;
}

function renderKeywords() {
  const chips = $('#kwChips');
  if (!chips) return;
  chips.innerHTML = state.gen.keywords
    .map((k, i) => `<span class="kw-chip" data-kw="${esc(k)}">${esc(k)}<button type="button" data-kw-remove="${i}" aria-label="${esc(t('saved.delete'))} ${esc(k)}">×</button></span>`)
    .join('');
  const count = state.gen.keywords.length;
  const counter = $('#kwCount');
  counter.textContent = t('gen.keywordsCount', { n: count });
  counter.classList.toggle('is-over', count > 5);
  $('#kwHint').textContent = count > 5 ? t('gen.keywordsOver') : t('gen.keywordsHint');
}

function addKeyword(raw) {
  const k = collapse(String(raw || '').replace(/^#+/, ''));
  if (!k) return;
  if (!state.gen.keywords.some((x) => x.toLowerCase() === k.toLowerCase())) {
    state.gen.keywords.push(k);
  }
  renderKeywords();
}

function consumeKeywordInput() {
  const input = $('#keywordInput');
  const raw = input.value;
  if (!raw.trim()) return;
  raw.split(/[,\n]/).forEach((part) => addKeyword(part));
  input.value = '';
}

function setGeneratorInputs(input, variation = 'A') {
  const s = { ...SAMPLE_INPUT, ...input };
  state.gen.productName = s.productName || '';
  state.gen.platform = PLATFORMS[s.platform] ? s.platform : 'etsy';
  state.gen.category = CATEGORIES[s.category] ? s.category : 'handmade_jewelry';
  state.gen.keywords = (Array.isArray(s.keywords) ? s.keywords : String(s.keywords || '').split(','))
    .map((k) => collapse(String(k || '').replace(/^#+/, '')))
    .filter(Boolean);
  state.gen.buyer = s.buyer || '';
  state.gen.benefit = s.benefit || '';
  state.gen.tone = TONES.includes(s.tone) ? s.tone : 'warm';
  state.gen.variation = VARIATIONS.includes(variation) ? variation : 'A';

  $('#productName').value = state.gen.productName;
  $('#buyer').value = state.gen.buyer;
  $('#benefit').value = state.gen.benefit;
  $('#category').value = state.gen.category;
  $('#keywordInput').value = '';
  syncSeg($('#genPlatform'), 'platform', state.gen.platform);
  syncSeg($('#genTone'), 'tone', state.gen.tone);
  renderKeywords();
}

function readGenForm() {
  consumeKeywordInput();
  const input = {
    productName: $('#productName').value.trim(),
    platform: state.gen.platform,
    category: $('#category').value,
    keywords: state.gen.keywords.slice(),
    buyer: $('#buyer').value.trim(),
    benefit: $('#benefit').value.trim(),
    tone: state.gen.tone,
  };
  state.gen.productName = input.productName;
  state.gen.buyer = input.buyer;
  state.gen.benefit = input.benefit;
  state.gen.category = input.category;
  return input;
}

function generateFromForm(opts = {}) {
  const input = readGenForm();
  if (!input.productName) {
    if (!opts.silent) {
      toast(t('gen.toastNeedName'));
      $('#productName').focus();
    }
    return false;
  }
  if (!input.keywords.length) {
    if (!opts.silent) {
      toast(t('gen.toastNeedKeyword'));
      $('#keywordInput').focus();
    }
    return false;
  }
  state.gen.current = input;
  state.gen.listings = buildVariations(input);
  if (!VARIATIONS.includes(state.gen.variation)) state.gen.variation = 'A';
  renderGenResult();
  if (opts.scroll && window.matchMedia('(max-width: 1020px)').matches) {
    const res = $('#genResult');
    if (res) res.scrollIntoView({ block: 'start' });
  }
  return true;
}

function loadGeneratorSample() {
  setGeneratorInputs(SAMPLE_INPUT, 'A');
  generateFromForm({ scroll: true });
}

function clearGenerator() {
  state.gen.productName = '';
  state.gen.platform = 'etsy';
  state.gen.category = 'handmade_jewelry';
  state.gen.keywords = [];
  state.gen.buyer = '';
  state.gen.benefit = '';
  state.gen.tone = 'warm';
  state.gen.variation = 'A';
  state.gen.current = null;
  state.gen.listings = null;
  $('#productName').value = '';
  $('#buyer').value = '';
  $('#benefit').value = '';
  $('#keywordInput').value = '';
  $('#category').value = state.gen.category;
  syncSeg($('#genPlatform'), 'platform', state.gen.platform);
  syncSeg($('#genTone'), 'tone', state.gen.tone);
  renderKeywords();
  renderGenResult();
}

function currentListing() {
  if (!state.gen.listings) return null;
  return state.gen.listings[state.gen.variation] || state.gen.listings.A;
}

/* ───────── generator: result render ───────── */

function gradeLabel(grade) {
  return t(grade === 'excellent' ? 'res.gradeExcellent' : grade === 'good' ? 'res.gradeGood' : 'res.gradeWeak');
}

function checkLabel(item, listing) {
  if (item.id === 'titleLength') {
    return t('check.titleLength', { platform: PLATFORMS[listing.platform].name, n: listing.title.length, max: listing.titleLimit });
  }
  return t('check.' + item.id);
}

function blockHtml({ id, title, meta = '', pill = '', copyKey, copyAria, body }) {
  return `
    <article class="card block" data-block="${id}">
      <div class="block-head">
        <div class="block-head-left">
          <h3 class="block-title">${esc(title)}</h3>
          ${meta}
          ${pill}
        </div>
        <button type="button" class="copy-btn" data-copy="${copyKey}" aria-label="${esc(copyAria)}">${ICONS.copy}<span>${esc(t('res.copy'))}</span></button>
      </div>
      ${body}
    </article>`;
}

function renderGenResult() {
  const host = $('#genResult');
  if (!host) return;
  const listing = currentListing();
  if (!listing) {
    host.innerHTML = `<div class="res-empty">${esc(t('gen.empty'))}</div>`;
    return;
  }
  const P = PLATFORMS[listing.platform];
  const ringCls = listing.score >= 90 ? '' : listing.score >= 70 ? 'is-mid' : 'is-low';
  const titleOk = listing.title.length <= P.titleLimit;
  const metaOk = listing.meta.length <= META_LIMIT && listing.meta.length >= 70;

  const parts = [];

  parts.push(`
    <div class="card res-head">
      <div class="res-head-left">
        <div class="res-kicker">${esc(t('res.title'))}</div>
        <div class="variants" role="tablist" aria-label="${esc(t('res.variant'))}">
          ${VARIATIONS.map((v) => `
            <button type="button" class="variant-btn ${v === state.gen.variation ? 'is-active' : ''}" data-variant="${v}" role="tab" aria-selected="${v === state.gen.variation}">${esc(t('res.variant' + v))}</button>
          `).join('')}
        </div>
      </div>
      <div class="score-box" data-score="${listing.score}" data-grade="${listing.grade}">
        <div class="score-ring ${ringCls}" style="--p:${listing.score}"><span>${listing.score}</span></div>
        <div>
          <div class="score-label">${esc(t('res.score'))} · ${esc(P.name)}</div>
          <div class="score-grade">${esc(gradeLabel(listing.grade))} <span class="block-meta">${esc(t('res.scoreOf'))}</span></div>
        </div>
      </div>
    </div>`);

  parts.push(`
    <div class="card checklist-card">
      <div class="checklist-title">${esc(t('res.checklist'))}</div>
      <div class="check-grid">
        ${listing.checklist.map((item) => `
          <div class="check-item ${item.ok ? 'is-ok' : 'is-fail'}" data-check="${item.id}" data-ok="${item.ok}">
            <span class="check-ico">${item.ok ? ICONS.check : ICONS.x}</span>
            <span>${esc(checkLabel(item, listing))}</span>
          </div>`).join('')}
      </div>
    </div>`);

  parts.push(blockHtml({
    id: 'title',
    title: t('res.titleBlock'),
    meta: `<span class="block-meta" data-title-len>${esc(t('res.chars', { n: listing.title.length, max: P.titleLimit }))}</span>`,
    pill: `<span class="pill ${titleOk ? 'pill-ok' : 'pill-bad'}" data-title-pill>${esc(t(titleOk ? 'res.withinLimit' : 'res.overLimit'))}</span>`,
    copyKey: 'title',
    copyAria: t('res.copyTitle'),
    body: `<p class="block-text is-title" data-field="title">${esc(listing.title)}</p>`,
  }));

  parts.push(blockHtml({
    id: 'tags',
    title: `${t('res.tagsBlock')}`,
    meta: `<span class="block-meta" data-tags-meta>${esc(t('res.tagsMeta', { count: listing.tags.length }))}</span>`,
    copyKey: 'tags',
    copyAria: t('res.copyAllTags'),
    body: `
      <div class="tag-list" data-field="tags">
        ${listing.tags.map((tag) => `<span class="tag ${tag.length > TAG_LIMIT ? 'is-over' : ''}">${esc(tag)}<small>${tag.length}</small></span>`).join('')}
      </div>
      <p class="tag-note">${esc(t('res.tagsNote'))}</p>`,
  }));

  parts.push(blockHtml({
    id: 'bullets',
    title: t('res.bulletsBlock'),
    copyKey: 'bullets',
    copyAria: t('res.copyBullets'),
    body: `<ul class="bullets" data-field="bullets">${listing.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`,
  }));

  parts.push(blockHtml({
    id: 'description',
    title: t('res.descBlock'),
    copyKey: 'description',
    copyAria: t('res.copyDesc'),
    body: `<p class="block-text" data-field="description">${esc(listing.description)}</p>`,
  }));

  parts.push(blockHtml({
    id: 'meta',
    title: t('res.metaBlock'),
    meta: `<span class="block-meta" data-meta-len>${esc(t('res.chars', { n: listing.meta.length, max: META_LIMIT }))}</span>`,
    pill: `<span class="pill ${metaOk ? 'pill-ok' : 'pill-bad'}">${esc(t(metaOk ? 'res.withinLimit' : 'res.overLimit'))}</span>`,
    copyKey: 'meta',
    copyAria: t('res.copyMeta'),
    body: `<p class="block-text" data-field="meta">${esc(listing.meta)}</p>`,
  }));

  parts.push(blockHtml({
    id: 'social',
    title: t('res.socialBlock'),
    copyKey: 'social',
    copyAria: t('res.copySocial'),
    body: `<p class="block-text" data-field="social">${esc(listing.social)}</p>`,
  }));

  parts.push(`
    <div class="res-actions">
      <button type="button" class="btn btn-primary" data-action="save">${ICONS.save}<span>${esc(t('res.save'))}</span></button>
      <button type="button" class="btn btn-ghost" data-export="md">${ICONS.download}<span>${esc(t('res.exportMd'))}</span></button>
      <button type="button" class="btn btn-ghost" data-export="csv">${ICONS.download}<span>${esc(t('res.exportCsv'))}</span></button>
      <button type="button" class="btn btn-ghost" data-export="txt">${ICONS.download}<span>${esc(t('res.exportTxt'))}</span></button>
    </div>`);

  host.innerHTML = parts.join('');
}

function listingCopyText(listing, key) {
  if (key === 'title') return listing.title;
  if (key === 'tags') return listing.tags.join(', ');
  if (key === 'bullets') return listing.bullets.map((b) => `• ${b}`).join('\n');
  if (key === 'description') return listing.description;
  if (key === 'meta') return listing.meta;
  if (key === 'social') return listing.social;
  return '';
}

async function handleCopy(btn, listing) {
  const key = btn.dataset.copy;
  const text = listingCopyText(listing, key);
  if (!text) return;
  const ok = await copyText(text);
  if (ok) {
    toast(key === 'tags' ? t('res.copiedTags') : t('res.copied'));
    btn.classList.add('is-copied');
    setTimeout(() => btn.classList.remove('is-copied'), 1200);
  }
}

/* ───────── exports ───────── */

function exportListing(listing, kind) {
  const P = PLATFORMS[listing.platform];
  const slug = slugify(listing.productName) || 'listing';
  const base = `listingmint-${slug}-${listing.variation}`;
  if (kind === 'md') {
    const md = [
      `# ${listing.productName} — Listing ${listing.variation}`,
      '',
      `- **Platform:** ${P.name} (title limit ${P.titleLimit})`,
      `- **Category:** ${enLabel(CATEGORIES[listing.category].labelKey)}`,
      `- **Tone:** ${enLabel('tone.' + listing.tone)}`,
      `- **SEO Score:** ${listing.score} / 100`,
      '',
      `## SEO Title (${listing.title.length} / ${listing.titleLimit})`,
      '',
      listing.title,
      '',
      `## 13 Tags (${listing.tags.length})`,
      '',
      listing.tags.join(', '),
      '',
      '## Benefit Bullets',
      '',
      ...listing.bullets.map((b) => `- ${b}`),
      '',
      '## Full Description',
      '',
      listing.description,
      '',
      `## SEO Meta Description (${listing.meta.length} / ${META_LIMIT})`,
      '',
      listing.meta,
      '',
      '## Social Caption',
      '',
      listing.social,
      '',
    ].join('\n');
    download(`${base}.md`, md, 'text/markdown;charset=utf-8');
  } else if (kind === 'txt') {
    const txt = [
      `${listing.productName} — Listing ${listing.variation}`,
      `Platform: ${P.name} (title limit ${P.titleLimit})`,
      `SEO Score: ${listing.score} / 100`,
      '',
      `SEO TITLE (${listing.title.length} / ${listing.titleLimit})`,
      listing.title,
      '',
      '13 TAGS',
      listing.tags.join(', '),
      '',
      'BENEFIT BULLETS',
      ...listing.bullets.map((b) => `- ${b}`),
      '',
      'FULL DESCRIPTION',
      listing.description,
      '',
      `SEO META DESCRIPTION (${listing.meta.length} / ${META_LIMIT})`,
      listing.meta,
      '',
      'SOCIAL CAPTION',
      listing.social,
      '',
    ].join('\n');
    download(`${base}.txt`, txt, 'text/plain;charset=utf-8');
  } else if (kind === 'csv') {
    const headers = ['Platform', 'Category', 'Tone', 'Variation', 'Score', 'Product Name', 'SEO Title', 'Tags', 'Benefit Bullets', 'Full Description', 'Meta Description', 'Social Caption'];
    const row = [
      P.name,
      enLabel(CATEGORIES[listing.category].labelKey),
      enLabel('tone.' + listing.tone),
      listing.variation,
      listing.score,
      listing.productName,
      listing.title,
      listing.tags.join(', '),
      listing.bullets.join(' | '),
      listing.description,
      listing.meta,
      listing.social,
    ];
    const csv = [headers, row].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
    download(`${base}.csv`, csv, 'text/csv;charset=utf-8');
  }
}

/* ───────── saved library ───────── */

function loadSaved() {
  try {
    const raw = localStorage.getItem(KEYS.saved);
    const arr = raw ? JSON.parse(raw) : [];
    state.saved = Array.isArray(arr) ? arr.filter((r) => r && r.id && r.title) : [];
  } catch {
    state.saved = [];
  }
}

function persistSaved() {
  try { localStorage.setItem(KEYS.saved, JSON.stringify(state.saved)); } catch { /* ignore */ }
}

function saveCurrentListing() {
  const listing = currentListing();
  const input = state.gen.current;
  if (!listing || !input) return;
  const rec = {
    id: `lm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
    productName: listing.productName,
    platform: listing.platform,
    category: listing.category,
    tone: listing.tone,
    variation: listing.variation,
    score: listing.score,
    title: listing.title,
    tags: listing.tags.slice(),
    tagsText: listing.tags.join(', '),
    bullets: listing.bullets.slice(),
    description: listing.description,
    meta: listing.meta,
    social: listing.social,
    input: {
      productName: input.productName,
      platform: input.platform,
      category: input.category,
      keywords: input.keywords.slice(),
      buyer: input.buyer,
      benefit: input.benefit,
      tone: input.tone,
    },
  };
  state.saved.unshift(rec);
  if (state.saved.length > MAX_SAVED) state.saved.length = MAX_SAVED;
  persistSaved();
  renderSaved();
  toast(t('res.savedToast'));
}

function formatSavedDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const locale = getLang() === 'ko' ? 'ko-KR' : getLang() === 'ja' ? 'ja-JP' : 'en-US';
  try {
    return d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function renderSaved() {
  const host = $('#savedList');
  if (!host) return;
  const count = $('#savedCount');
  if (count) count.textContent = t('saved.count', { n: state.saved.length });
  if (!state.saved.length) {
    host.innerHTML = `<div class="saved-empty">${esc(t('saved.empty'))}</div>`;
    return;
  }
  host.innerHTML = state.saved.map((rec) => {
    const P = PLATFORMS[rec.platform] || PLATFORMS.etsy;
    return `
      <div class="saved-item" data-saved-id="${esc(rec.id)}">
        <div class="saved-item-top">
          <span class="saved-item-name">${esc(rec.productName)}</span>
          <span class="pill pill-ok">${esc(P.name)} · ${esc(t('res.variant' + (rec.variation || 'A')))}</span>
        </div>
        <div class="saved-item-meta">
          <span>${esc(t('saved.savedOn', { date: formatSavedDate(rec.savedAt) }))}</span>
          <span>${esc(t('res.score'))} ${rec.score}/100</span>
        </div>
        <div class="saved-item-title">${esc(rec.title)}</div>
        <div class="saved-item-tags">${esc((rec.tags || []).join(', '))}</div>
        <div class="saved-item-actions">
          <button type="button" class="btn btn-primary btn-sm" data-saved-action="open">${esc(t('saved.open'))}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-saved-action="copy">${esc(t('saved.copyTags'))}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-saved-action="delete">${esc(t('saved.delete'))}</button>
        </div>
      </div>`;
  }).join('');
}

function findSaved(id) {
  return state.saved.find((r) => r.id === id);
}

function openSaved(rec) {
  if (!rec) return;
  const input = rec.input || {
    productName: rec.productName,
    platform: rec.platform,
    category: rec.category,
    keywords: rec.keywords || [],
    buyer: rec.buyer || '',
    benefit: rec.benefit || '',
    tone: rec.tone,
  };
  setGeneratorInputs(input, rec.variation || 'A');
  state.gen.current = {
    productName: input.productName,
    platform: PLATFORMS[input.platform] ? input.platform : 'etsy',
    category: CATEGORIES[input.category] ? input.category : 'handmade_jewelry',
    keywords: state.gen.keywords.slice(),
    buyer: input.buyer || '',
    benefit: input.benefit || '',
    tone: TONES.includes(input.tone) ? input.tone : 'warm',
  };
  state.gen.listings = buildVariations(state.gen.current);
  renderGenResult();
  setTab('generator');
  window.scrollTo({ top: 0 });
  toast(t('saved.loadToast'));
}

function deleteSaved(id) {
  state.saved = state.saved.filter((r) => r.id !== id);
  persistSaved();
  renderSaved();
  toast(t('saved.deleteToast'));
}

function exportSavedCsv() {
  if (!state.saved.length) {
    toast(t('saved.exportEmpty'));
    return;
  }
  const headers = ['Saved At', 'Product Name', 'Platform', 'Category', 'Tone', 'Variation', 'Score', 'SEO Title', 'Tags', 'Meta Description', 'Full Description', 'Social Caption'];
  const rows = state.saved.map((r) => [
    r.savedAt, r.productName, r.platform, r.category, r.tone, r.variation, r.score, r.title,
    (r.tags || []).join(', '), r.meta, r.description, r.social,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  download(`listingmint-saved-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
}

/* ───────── auditor ───────── */

function setAuditInputs(s) {
  state.aud.platform = PLATFORMS[s.platform] ? s.platform : 'etsy';
  state.aud.title = s.title || '';
  state.aud.tagsText = s.tagsText !== undefined ? s.tagsText : (s.tags || []).join(', ');
  $('#audTitle').value = state.aud.title;
  $('#audTags').value = state.aud.tagsText;
  syncSeg($('#audPlatform'), 'platform', state.aud.platform);
}

function runAudit() {
  const title = $('#audTitle').value.trim();
  const tagsText = $('#audTags').value.trim();
  state.aud.title = title;
  state.aud.tagsText = tagsText;
  if (!title && !tagsText) {
    state.aud.result = null;
    renderAudResult();
    return;
  }
  state.aud.result = auditListing({ title, tags: tagsText, platform: state.aud.platform });
  renderAudResult();
}

function audTitleMessage(r) {
  if (r.titleStatus === 'issue') return t('aud.titleLong', { n: r.titleLength, max: r.titleLimit, platform: r.platformName });
  if (r.titleStatus === 'warn') return t('aud.titleShort', { n: r.titleLength, max: r.titleLimit });
  if (r.titleStatus === 'empty') return t('aud.titleEmpty');
  return t('aud.titleOk', { n: r.titleLength, max: r.titleLimit });
}

function audReasonText(tag) {
  const parts = [];
  for (const code of tag.reasons) {
    if (code === 'toolong') parts.push(t('aud.reason.toolong', { limit: tag.limit, len: tag.length }));
    else if (code === 'duplicate') parts.push(t('aud.reason.duplicate', { of: tag.duplicateOf }));
    else if (code === 'weak') parts.push(t('aud.reason.weak'));
  }
  return parts.length ? parts.join(' ') : t('aud.reason.good');
}

function diagText(d, r) {
  switch (d.code) {
    case 'titleTooLong': return t('aud.diag.titleTooLong', { len: d.length, limit: d.limit, platform: r.platformName });
    case 'titleShort': return t('aud.diag.titleShort', { len: d.length, limit: d.limit });
    case 'titleEmpty': return t('aud.diag.titleEmpty');
    case 'tooManyTags': return t('aud.diag.tooManyTags', { count: d.count, keep: d.keep, platform: r.platformName });
    case 'emptySlots': return t('aud.diag.emptySlots', { count: d.count });
    case 'tagTooLong': return t('aud.diag.tagTooLong', { n: d.n, len: d.length, limit: d.limit, platform: r.platformName });
    case 'tagDuplicate': return t('aud.diag.tagDuplicate', { n: d.n, of: d.of });
    case 'tagWeak': return t('aud.diag.tagWeak', { n: d.n, tag: d.tag });
    case 'repeatedWord': return t('aud.diag.repeatedWord', { word: d.word, count: d.count });
    case 'allClear': return t('aud.diagAllClear');
    default: return d.code;
  }
}

function renderAudResult() {
  const host = $('#audResult');
  if (!host) return;
  const r = state.aud.result;
  if (!r) {
    host.innerHTML = `<div class="res-empty">${esc(t('aud.empty'))}</div>`;
    return;
  }
  const pillFor = (status) => (status === 'issue' ? 'pill-bad' : status === 'warn' ? 'pill-warn' : 'pill-ok');
  const meterCls = r.titleStatus === 'issue' ? 'is-issue' : r.titleStatus === 'warn' || r.titleStatus === 'empty' ? 'is-warn' : '';
  const pct = Math.max(0, Math.min(100, Math.round((r.titleLength / r.titleLimit) * 100)));
  const slotsText = t('aud.slotsValue', { n: Math.min(r.count, 99) });

  const parts = [];
  parts.push(`
    <div class="card aud-summary" data-aud-score="${r.score}">
      <div class="stat is-score"><b>${r.score}</b><span>${esc(t('aud.health'))}</span></div>
      <div class="stat is-good"><b>${r.summary.good}</b><span>${esc(t('aud.good'))}</span></div>
      <div class="stat is-warn"><b>${r.summary.warn}</b><span>${esc(t('aud.warn'))}</span></div>
      <div class="stat is-issue"><b>${r.summary.issue}</b><span>${esc(t('aud.issue'))}</span></div>
      <div class="stat"><b>${esc(slotsText)}</b><span>${esc(t('aud.slots'))}</span></div>
    </div>`);

  parts.push(`
    <div class="card aud-title-card">
      <div class="aud-title-row">
        <span class="block-title">${esc(t('aud.titleCheck'))}</span>
        <span class="pill ${r.titleStatus === 'issue' ? 'pill-bad' : r.titleStatus === 'warn' || r.titleStatus === 'empty' ? 'pill-warn' : 'pill-ok'}" data-title-status="${r.titleStatus}">${esc(t('res.chars', { n: r.titleLength, max: r.titleLimit }))} · ${esc(r.platformName)}</span>
      </div>
      <p class="aud-title-text" data-aud-title>${esc(r.title || '—')}</p>
      <div class="meter ${meterCls}"><i style="width:${pct}%"></i></div>
      <p class="hint" style="margin-top:7px" data-aud-title-msg>${esc(audTitleMessage(r))}</p>
    </div>`);

  parts.push(`
    <div class="card">
      <div class="block-head">
        <div class="block-head-left">
          <h3 class="block-title">${esc(t('aud.tagLabel'))}</h3>
          <span class="block-meta">${esc(t('aud.slotsValue', { n: r.count }))}</span>
        </div>
      </div>
      <div class="aud-tags">
        ${r.tags.length ? r.tags.map((tag) => `
          <div class="aud-tag is-${tag.status}" data-tag-status="${tag.status}" data-tag-len="${tag.length}">
            <div class="aud-tag-num">${tag.n}</div>
            <div class="aud-tag-main">
              <div class="aud-tag-text">${esc(tag.raw)}</div>
              <div class="aud-tag-reason">${esc(audReasonText(tag))}</div>
            </div>
            <div class="aud-tag-side">
              <span class="aud-tag-len ${tag.length > tag.limit ? 'is-over' : ''}">${tag.length}/${tag.limit}</span>
              <span class="pill ${pillFor(tag.status)}">${esc(t('aud.tagStatus.' + tag.status))}</span>
            </div>
          </div>`).join('') : `<div class="hint">${esc(t('aud.diag.emptySlots', { count: r.emptySlots }))}</div>`}
      </div>
    </div>`);

  parts.push(`
    <div class="card">
      <div class="block-head">
        <div class="block-head-left"><h3 class="block-title">${esc(t('aud.diagTitle'))}</h3></div>
      </div>
      <div class="diag-list" data-aud-diags>
        ${r.diagnostics.map((d) => `<div class="diag is-${d.level}" data-diag="${d.code}"><span class="diag-dot"></span><span>${esc(diagText(d, r))}</span></div>`).join('')}
      </div>
      ${r.repeated.length ? `
        <div class="block-title" style="margin-top:14px">${esc(t('aud.repeatedTitle'))}</div>
        <div class="chips-row" style="margin-top:7px">
          ${r.repeated.slice(0, 6).map((x) => `<span class="word-chip">${esc(x.word)} <b>×${x.count}</b></span>`).join('')}
        </div>` : ''}
    </div>`);

  parts.push(`
    <div class="card">
      <div class="suggest-head">
        <h3 class="block-title">${esc(t('aud.suggestTitle'))}</h3>
        ${r.suggestions.length ? `<button type="button" class="copy-btn" data-aud-copy="suggestions" aria-label="${esc(t('aud.suggestCopy'))}">${ICONS.copy}<span>${esc(t('aud.suggestCopy'))}</span></button>` : ''}
      </div>
      ${r.suggestions.length
        ? `<div class="chips-row" data-aud-suggestions>${r.suggestions.map((s) => `<span class="tag">${esc(s)}<small>${s.length}</small></span>`).join('')}</div>`
        : `<p class="hint">${esc(t('aud.suggestNone'))}</p>`}
    </div>`);

  host.innerHTML = parts.join('');
}

/* ───────── profit calculator ───────── */

function syncCalcInputs() {
  $('#calcPrice').value = state.calc.price;
  $('#calcCogs').value = state.calc.cogs;
  $('#calcShipping').value = state.calc.shipping;
  $('#calcAdPct').value = state.calc.adPct;
  $('#calcReferral').value = state.calc.referralPct;
  syncSeg($('#calcPlatform'), 'platform', state.calc.platform);
  $('#calcReferralField').hidden = state.calc.platform !== 'amazon';
}

function readCalc() {
  state.calc = {
    platform: state.calc.platform,
    price: $('#calcPrice').value,
    cogs: $('#calcCogs').value,
    shipping: $('#calcShipping').value,
    adPct: $('#calcAdPct').value,
    referralPct: $('#calcReferral').value,
  };
  return state.calc;
}

function profitLine(label, amount, cls, signChar) {
  const signed = cls === 'plus' ? `+${fmtMoney(amount)}` : `−${fmtMoney(amount)}`;
  return `<div class="line"><span class="line-label">${esc(label)}</span><span class="line-amt ${cls === 'plus' ? 'is-plus' : 'is-minus'}">${esc(signed || '')}${signChar || ''}</span></div>`;
}

function renderCalc() {
  const host = $('#calcResult');
  if (!host) return;
  const r = calcProfit(state.calc);
  if (!r.valid) {
    host.innerHTML = `<div class="card res-empty">${esc(t('calc.invalid'))}</div>`;
    return;
  }
  const preset = r.preset;
  const loss = r.netProfit < 0;
  const beText = r.breakEvenRoas === null ? t('calc.roasNone') : fmtRoas(r.breakEvenRoas);
  const roasText = r.currentRoas === null ? t('calc.roasNone') : fmtRoas(r.currentRoas);
  const marginText = fmtPct1(r.marginPct);

  let beHint;
  if (r.preAdProfit > 0 && r.breakEvenRoas !== null) {
    beHint = t('calc.breakEvenHint', { x: r.breakEvenRoas.toFixed(2) });
  } else {
    beHint = t('calc.breakEvenNone');
  }

  const lines = [];
  lines.push(`<div class="line"><span class="line-label">${esc(t('calc.line.price'))}</span><span class="line-amt is-plus">${esc(fmtMoney(r.price))}</span></div>`);
  if (r.fees.listing > 0) lines.push(profitLine(t('calc.line.listingFee'), r.fees.listing, 'minus'));
  if (r.fees.transaction > 0) lines.push(profitLine(t('calc.line.transactionFee', { pct: preset.transactionPct }), r.fees.transaction, 'minus'));
  if (r.fees.processing > 0) lines.push(profitLine(t('calc.line.processingFee', { pct: preset.processingPct, fixed: fmtMoney(preset.processingFixed) }), r.fees.processing, 'minus'));
  if (r.referralPct > 0) lines.push(profitLine(t('calc.line.referralFee', { pct: r.referralPct }), r.fees.referral, 'minus'));
  if (r.adSpend > 0) lines.push(profitLine(t('calc.line.adSpend', { pct: r.adPct }), r.adSpend, 'minus'));
  if (r.cogs > 0) lines.push(profitLine(t('calc.line.cogs'), r.cogs, 'minus'));
  if (r.shipping > 0) lines.push(profitLine(t('calc.line.shipping'), r.shipping, 'minus'));
  lines.push(`<div class="line"><span class="line-label">${esc(t('calc.line.net'))}</span><span class="line-amt ${loss ? 'is-minus' : 'is-plus'}">${esc(fmtSigned(r.netProfit, '+'))}</span></div>`);

  host.innerHTML = `
    <div class="calc-hero ${loss ? 'is-loss' : ''}">
      <div class="calc-hero-label">${esc(t('calc.netProfit'))} · ${esc(r.platformName)}</div>
      <div class="calc-hero-value" data-calc-net="${round2(r.netProfit)}">${esc(fmtSigned(r.netProfit, r.netProfit >= 0 ? '+' : '−'))}</div>
      <div class="calc-hero-note">${esc(loss ? t('calc.losing', { amount: fmtMoney(r.netProfit) }) : t('calc.perSale'))}</div>
    </div>

    <div class="calc-stats">
      <div class="calc-stat"><div class="calc-stat-label">${esc(t('calc.margin'))}</div><div class="calc-stat-value ${loss ? 'is-neg' : 'is-pos'}" data-calc-margin="${marginText}">${esc(marginText)}</div></div>
      <div class="calc-stat"><div class="calc-stat-label">${esc(t('calc.breakEvenRoas'))}</div><div class="calc-stat-value" data-calc-be="${beText}">${esc(beText)}</div></div>
      <div class="calc-stat"><div class="calc-stat-label">${esc(t('calc.currentRoas'))}</div><div class="calc-stat-value" data-calc-roas="${roasText}">${esc(roasText)}</div></div>
    </div>

    <p class="calc-note" data-calc-be-hint>${esc(beHint)}</p>

    <div class="card">
      <div class="block-head">
        <div class="block-head-left"><h3 class="block-title">${esc(t('calc.breakdown'))}</h3></div>
      </div>
      <div class="line-list" data-calc-lines>${lines.join('')}</div>
    </div>`;
}

/* ───────── Pro plan, license key & Pro tools ───────── */

function currentLicense() {
  return loadLicense(ls);
}

function setLicenseMsg(text, kind = '') {
  state.licMsg = { text: text || '', kind };
  const els = [document.getElementById('licenseMsg'), ...$$('[data-license-msg]')];
  els.forEach((el) => {
    if (!el) return;
    el.textContent = state.licMsg.text;
    el.dataset.kind = state.licMsg.kind;
  });
}

function licenseFormHtml() {
  return `
    <form class="lic-form lic-form--inline" data-license-form novalidate autocomplete="off">
      <input name="licenseKey" type="text" maxlength="80" spellcheck="false" autocapitalize="characters" aria-label="${esc(t('lic.keyLabel'))}" placeholder="${esc(t('lic.placeholder'))}">
      <button type="submit" class="btn btn-primary btn-sm">${esc(t('lic.activate'))}</button>
    </form>
    <p class="hint lic-msg" data-license-msg data-kind="${esc(state.licMsg.kind)}">${esc(state.licMsg.text)}</p>`;
}

function lockBoxHtml({ title, sub }) {
  return `
    <div class="pro-lock-inner">
      <div class="pro-lock-copy">
        <h3 class="pro-lock-title">${esc(title)}</h3>
        <p class="hint">${esc(sub)}</p>
        <div class="pro-lock-ctas">
          <button type="button" class="btn btn-primary btn-sm pro-cta" data-plan="monthly">${esc(t('pro.ctaMonthly'))}</button>
          <button type="button" class="btn btn-ghost btn-sm pro-cta" data-plan="lifetime">${esc(t('pro.ctaLifetime'))}</button>
        </div>
      </div>
      <div class="pro-lock-license">
        <div class="pack-label">${esc(t('lic.haveKey'))}</div>
        ${licenseFormHtml()}
      </div>
    </div>`;
}

function renderLicensePanel(license) {
  const status = $('#licenseStatus');
  const input = $('#licenseKeyInput');
  const submit = $('#licenseSubmit');
  const deact = $('#licenseDeactivate');
  const freeBadge = $('#proCurrentFree');
  const proBadge = $('#proCurrentPro');
  if (freeBadge) freeBadge.hidden = license.active;
  if (proBadge) proBadge.hidden = !license.active;
  if (!status) return;
  if (license.active) {
    const planLabel = t(license.plan === 'lifetime' ? 'lic.planLifetime' : 'lic.planMonthly');
    status.hidden = false;
    status.innerHTML = `<span class="lic-dot" aria-hidden="true"></span><span>${esc(t('lic.activeStatus', { plan: planLabel, key: maskLicenseKey(license.key) }))}</span>`;
    if (deact) deact.hidden = false;
    if (input) input.disabled = true;
    if (submit) submit.disabled = true;
  } else {
    status.hidden = true;
    status.innerHTML = '';
    if (deact) deact.hidden = true;
    if (input) input.disabled = false;
    if (submit) submit.disabled = false;
  }
}

function renderProStrips(license) {
  const planLabel = t(license.plan === 'lifetime' ? 'lic.planLifetime' : 'lic.planMonthly');
  const activeHtml = `<span class="pro-strip-badge is-pro">✓ ${esc(t('pro.proName'))}</span><span class="pro-strip-text">${esc(t('lic.activeStatus', { plan: planLabel, key: maskLicenseKey(license.key) }))}</span>`;
  const freeHtml = (note) => `<span class="pro-strip-badge">${esc(t('pro.freeName'))}</span><span class="pro-strip-text">${esc(note)}</span><button type="button" class="link-btn pro-strip-link" data-goto-license>${esc(t('lic.enterKey'))}</button>`;
  const sets = [
    ['packsStatus', license.active ? activeHtml : freeHtml(t('packs.freeSampleNote'))],
    ['bulkStatus', license.active ? activeHtml : freeHtml(t('lic.freeNote'))],
  ];
  for (const [id, html] of sets) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }
}

function renderPacks() {
  const host = $('#packsGrid');
  if (!host) return;
  const license = currentLicense();
  const isPro = license.active;
  host.innerHTML = KEYWORD_PACKS.map((pack) => {
    const unlocked = isPro || isPackFree(pack.id);
    if (!unlocked) {
      return `
        <article class="card pack-card is-locked" data-pack="${esc(pack.id)}" data-locked="true">
          <div class="pack-head">
            <div>
              <h3 class="pack-name">${esc(pack.name)}</h3>
              <p class="pack-desc">${esc(pack.desc)}</p>
            </div>
            <span class="pill pill-warn">${esc(t('packs.lockedBadge'))}</span>
          </div>
          <p class="hint">${esc(t('packs.lockedTagsNote'))}</p>
          <div class="tag-list pack-tags is-locked-preview" aria-hidden="true">
            ${pack.tags.slice(0, 5).map((tg) => `<span class="tag">${esc(tg)}</span>`).join('')}
          </div>
          <div class="pack-actions">
            <button type="button" class="btn btn-primary btn-sm" data-goto-license>${esc(t('lic.enterKey'))}</button>
          </div>
        </article>`;
    }
    const badge = isPackFree(pack.id) && !isPro ? t('packs.freeBadge') : t('packs.proBadge');
    return `
      <article class="card pack-card" data-pack="${esc(pack.id)}" data-locked="false">
        <div class="pack-head">
          <div>
            <h3 class="pack-name">${esc(pack.name)}</h3>
            <p class="pack-desc">${esc(pack.desc)}</p>
          </div>
          <span class="pill pill-ok">${esc(badge)}</span>
        </div>
        <div class="pack-stats">
          <span>${esc(t('packs.tagsCount', { n: pack.tags.length }))}</span>
          <span>${esc(t('packs.phrasesCount', { n: pack.longTail.length }))}</span>
          <span>${esc(t('packs.hooksCount', { n: pack.hooks.length }))}</span>
        </div>
        <div class="pack-section">
          <div class="pack-label">${esc(t('packs.tagsLabel'))}</div>
          <div class="tag-list pack-tags" data-pack-tags>${pack.tags.map((tg) => `<span class="tag">${esc(tg)}<small>${tg.length}</small></span>`).join('')}</div>
        </div>
        <div class="pack-section pack-two-col">
          <div>
            <div class="pack-label">${esc(t('packs.longTailLabel'))}</div>
            <ul class="pack-list" data-pack-longtail>${pack.longTail.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          </div>
          <div>
            <div class="pack-label">${esc(t('packs.hooksLabel'))}</div>
            <ul class="pack-list" data-pack-hooks>${pack.hooks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          </div>
        </div>
        <div class="pack-actions">
          <button type="button" class="btn btn-primary btn-sm" data-pack-copy="${esc(pack.id)}">${ICONS.copy}<span>${esc(t('packs.copyTags'))}</span></button>
          <button type="button" class="btn btn-ghost btn-sm" data-pack-send="${esc(pack.id)}">${esc(t('packs.sendToGenerator'))}</button>
        </div>
      </article>`;
  }).join('');

  const lock = $('#packsLock');
  if (lock) {
    lock.hidden = isPro;
    lock.innerHTML = isPro ? '' : lockBoxHtml({
      title: t('packs.unlockAllTitle', { n: KEYWORD_PACKS.length }),
      sub: t('packs.unlockAllSub'),
    });
  }
}

function renderBulkLock(isPro) {
  const lock = $('#bulkLock');
  if (!lock) return;
  lock.hidden = isPro;
  lock.innerHTML = isPro ? '' : lockBoxHtml({ title: t('bulk.unlockTitle'), sub: t('bulk.statusPreview') });
}

function renderBulk() {
  const host = $('#bulkResult');
  if (!host) return;
  const license = currentLicense();
  const isPro = license.active;
  const results = state.bulk.results;
  const statusLine = $('#bulkStatusLine');
  if (!results) {
    const err = state.bulk.error === 'missingNameColumn' ? t('bulk.missingNameColumn') : t('bulk.empty');
    host.innerHTML = `<div class="card res-empty">${esc(err)}</div>`;
    if (statusLine) statusLine.textContent = '';
    renderBulkLock(isPro);
    return;
  }
  const sum = bulkSummary(results);
  const visible = visibleBulkCount(results.length, isPro);
  if (statusLine) statusLine.textContent = t('bulk.statusRows', { n: sum.total, ok: sum.ok });
  const rows = results.slice(0, visible).map((r) => {
    if (!r.ok) {
      return `<tr class="is-error" data-bulk-row="${r.rowNumber}">
        <td>${r.rowNumber}</td>
        <td>${esc(r.input?.productName || '—')}</td>
        <td>—</td><td>—</td><td>—</td><td>—</td>
        <td><span class="pill pill-bad">${esc(t('bulk.errorRow'))}</span></td>
      </tr>`;
    }
    const l = r.listing;
    const scoreCls = l.score >= 90 ? 'pill-ok' : l.score >= 70 ? 'pill-warn' : 'pill-bad';
    return `<tr data-bulk-row="${r.rowNumber}">
      <td>${r.rowNumber}</td>
      <td><strong>${esc(l.productName)}</strong><span class="bulk-cell-sub">${esc(PLATFORMS[l.platform]?.name || l.platform)}${r.input.price !== null ? ` · $${r.input.price}` : ''}</span></td>
      <td>${esc(PLATFORMS[l.platform]?.name || l.platform)}</td>
      <td><span class="pill ${scoreCls}">${l.score}</span></td>
      <td class="bulk-title-cell">${esc(l.title)}</td>
      <td><span class="bulk-tags-cell">${esc(l.tags.slice(0, 3).join(', '))}${l.tags.length > 3 ? ` +${l.tags.length - 3}` : ''}</span></td>
      <td><span class="pill pill-ok">ok</span></td>
    </tr>`;
  }).join('');

  host.innerHTML = `
    <div class="card bulk-summary">
      <div class="bulk-summary-chips">
        <span class="pill">${esc(t('bulk.rowsCount', { n: sum.total }))}</span>
        <span class="pill pill-ok">${esc(t('bulk.scoreLabel', { n: sum.avgScore }))}</span>
        ${sum.failed ? `<span class="pill pill-bad">${esc(t('bulk.badRows', { n: sum.failed }))}</span>` : ''}
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="bulkDownload" data-bulk-download data-locked="${isPro ? 'false' : 'true'}">${ICONS.download}<span>${esc(t(isPro ? 'bulk.download' : 'bulk.downloadLocked'))}</span></button>
    </div>
    <div class="card bulk-table-card">
      <div class="bulk-table-scroll">
        <table class="bulk-table" id="bulkTable">
          <thead>
            <tr>
              <th scope="col">${esc(t('bulk.colNo'))}</th>
              <th scope="col">${esc(t('bulk.colProduct'))}</th>
              <th scope="col">${esc(t('bulk.colPlatform'))}</th>
              <th scope="col">${esc(t('bulk.colScore'))}</th>
              <th scope="col">${esc(t('bulk.colTitle'))}</th>
              <th scope="col">${esc(t('bulk.colTags'))}</th>
              <th scope="col">${esc(t('bulk.colStatus'))}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${results.length > visible ? `<p class="hint bulk-more-locked" data-bulk-more-locked>${esc(t('bulk.moreLocked', { n: results.length - visible }))}</p>` : ''}
      <p class="hint bulk-preview-note">${esc(isPro ? t('bulk.statusPro', { n: sum.total }) : t('bulk.statusPreview'))}</p>
    </div>`;

  renderBulkLock(isPro);
}

function refreshProUi() {
  const license = currentLicense();
  renderLicensePanel(license);
  renderProStrips(license);
  renderPacks();
  renderBulk();
}

async function activateLicense(rawKey) {
  const key = String(rawKey || '').trim();
  if (!key) {
    setLicenseMsg(t('lic.errEmpty'), 'error');
    return;
  }
  setLicenseMsg(t('lic.activating'), 'pending');
  $$('[data-license-form] button[type="submit"], #licenseSubmit').forEach((b) => { b.disabled = true; });
  const out = await verifyListingmintProKey(key, { products: PRO_PRODUCTS_CFG, verifyUrl: PRO_VERIFY_URL });
  $$('[data-license-form] button[type="submit"], #licenseSubmit').forEach((b) => { b.disabled = false; });
  if (out.ok) {
    saveLicense(ls, out.license);
    toast(t('lic.success'));
    refreshProUi();
    setLicenseMsg(t('lic.success'), 'ok');
    return;
  }
  setLicenseMsg(t(licenseErrorKey(out.code)), 'error');
}

function deactivateLicense() {
  clearLicense(ls);
  toast(t('lic.deactivated'));
  setLicenseMsg(t('lic.deactivated'), '');
  refreshProUi();
}

function runBulk() {
  const input = $('#bulkInput');
  const text = input ? input.value : '';
  if (!text.trim()) {
    state.bulk.results = null;
    state.bulk.error = 'empty';
    toast(t('bulk.needInput'));
    renderBulk();
    return;
  }
  const parsed = parseProductCsv(text);
  if (!parsed.ok) {
    state.bulk.results = null;
    state.bulk.error = parsed.code;
    renderBulk();
    toast(t(parsed.code === 'missingNameColumn' ? 'bulk.missingNameColumn' : 'bulk.needInput'));
    return;
  }
  state.bulk.error = '';
  state.bulk.results = generateBulkRows(parsed.rows);
  renderBulk();
}

function downloadBulkCsv() {
  const results = state.bulk.results;
  if (!results || !results.length) return;
  if (!currentLicense().active) {
    toast(t('bulk.lockedToast'));
    const lock = $('#bulkLock');
    if (lock) lock.scrollIntoView({ behavior: 'smooth', block: 'center' });
    lock?.querySelector('input[name="licenseKey"]')?.focus({ preventScroll: true });
    return;
  }
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  download(`listingmint-bulk-enriched-${stamp}.csv`, bulkToEnrichedCsv(results), 'text/csv;charset=utf-8');
  toast(t('bulk.downloaded'));
}

/* ───────── events ───────── */

function bindEvents() {
  // header
  $('#langSelect').addEventListener('change', (e) => {
    setLang(e.target.value);
    applyI18n(document);
    buildCategoryOptions();
    renderKeywords();
    renderGenResult();
    renderAudResult();
    renderCalc();
    renderSaved();
    state.licMsg = { text: '', kind: '' };
    refreshProUi();
  });
  $('#themeToggle').addEventListener('click', toggleTheme);

  // tabs
  $('#tablist').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (btn) setTab(btn.dataset.tab);
  });
  $('#tablist').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    const tabs = $$('.tab');
    const i = tabs.findIndex((b) => b.classList.contains('is-active'));
    let next = i;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    e.preventDefault();
    tabs[next].focus();
    setTab(tabs[next].dataset.tab);
  });

  // generator form
  $('#genForm').addEventListener('submit', (e) => {
    e.preventDefault();
    generateFromForm({ scroll: true });
  });
  $('#genSample').addEventListener('click', loadGeneratorSample);
  $('#genClear').addEventListener('click', clearGenerator);

  $('#genPlatform').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-platform]');
    if (!btn) return;
    state.gen.platform = btn.dataset.platform;
    syncSeg($('#genPlatform'), 'platform', state.gen.platform);
    if (state.gen.listings) generateFromForm({ silent: true });
  });
  $('#genTone').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tone]');
    if (!btn) return;
    state.gen.tone = btn.dataset.tone;
    syncSeg($('#genTone'), 'tone', state.gen.tone);
    if (state.gen.listings) generateFromForm({ silent: true });
  });
  $('#category').addEventListener('change', () => {
    state.gen.category = $('#category').value;
    if (state.gen.listings) generateFromForm({ silent: true });
  });

  // keyword chips
  $('#kwBox').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-kw-remove]');
    if (rm) {
      const i = Number(rm.dataset.kwRemove);
      state.gen.keywords.splice(i, 1);
      renderKeywords();
      $('#keywordInput').focus();
      return;
    }
    const box = e.target.closest('#kwBox');
    if (box && e.target !== $('#keywordInput')) $('#keywordInput').focus();
  });
  $('#keywordInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault();
      consumeKeywordInput();
    } else if (e.key === 'Backspace' && !$('#keywordInput').value && state.gen.keywords.length) {
      state.gen.keywords.pop();
      renderKeywords();
    }
  });
  $('#keywordInput').addEventListener('input', () => {
    const el = $('#keywordInput');
    if (/[,\n]/.test(el.value)) consumeKeywordInput();
  });
  $('#keywordInput').addEventListener('blur', () => {
    if ($('#keywordInput').value.trim()) consumeKeywordInput();
  });

  // generator result (delegated)
  $('#genResult').addEventListener('click', (e) => {
    const listing = currentListing();
    if (!listing) return;
    const variant = e.target.closest('[data-variant]');
    if (variant) {
      state.gen.variation = variant.dataset.variant;
      renderGenResult();
      return;
    }
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      handleCopy(copyBtn, listing);
      return;
    }
    const exp = e.target.closest('[data-export]');
    if (exp) {
      exportListing(listing, exp.dataset.export);
      return;
    }
    const saveBtn = e.target.closest('[data-action="save"]');
    if (saveBtn) saveCurrentListing();
  });

  // auditor
  $('#audForm').addEventListener('submit', (e) => {
    e.preventDefault();
    runAudit();
  });
  $('#audSample').addEventListener('click', () => {
    setAuditInputs(AUDIT_SAMPLE);
    runAudit();
  });
  $('#audClear').addEventListener('click', () => {
    setAuditInputs({ platform: state.aud.platform, title: '', tagsText: '' });
    state.aud.result = null;
    renderAudResult();
  });
  $('#audPlatform').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-platform]');
    if (!btn) return;
    state.aud.platform = btn.dataset.platform;
    syncSeg($('#audPlatform'), 'platform', state.aud.platform);
    if ($('#audTitle').value.trim() || $('#audTags').value.trim()) runAudit();
  });
  $('#audResult').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-aud-copy="suggestions"]');
    if (!btn || !state.aud.result) return;
    const ok = await copyText(state.aud.result.suggestions.join(', '));
    if (ok) toast(t('res.copied'));
  });

  // profit calculator
  $('#calcForm').addEventListener('submit', (e) => e.preventDefault());
  ['calcPrice', 'calcCogs', 'calcShipping', 'calcAdPct', 'calcReferral'].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener('input', () => {
      readCalc();
      renderCalc();
    });
  });
  $('#calcPlatform').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-platform]');
    if (!btn) return;
    state.calc.platform = btn.dataset.platform;
    syncSeg($('#calcPlatform'), 'platform', state.calc.platform);
    $('#calcReferralField').hidden = state.calc.platform !== 'amazon';
    readCalc();
    renderCalc();
  });

  // saved library
  $('#savedExport').addEventListener('click', exportSavedCsv);
  $('#savedList').addEventListener('click', async (e) => {
    const item = e.target.closest('[data-saved-id]');
    const btn = e.target.closest('[data-saved-action]');
    if (!item || !btn) return;
    const rec = findSaved(item.dataset.savedId);
    if (!rec) return;
    const action = btn.dataset.savedAction;
    if (action === 'open') openSaved(rec);
    else if (action === 'delete') deleteSaved(rec.id);
    else if (action === 'copy') {
      const ok = await copyText((rec.tags || []).join(', '));
      if (ok) toast(t('res.copiedTags'));
    }
  });

  // Pro checkout, license activation & Pro tool actions (delegated: panels re-render)
  document.addEventListener('click', async (e) => {
    const planBtn = e.target.closest('.pro-cta[data-plan]');
    if (planBtn) {
      const plan = planBtn.dataset.plan === 'lifetime' ? 'lifetime' : 'monthly';
      const url = PRO_CHECKOUT_URLS[plan] || CHECKOUT_URL;
      if (url) window.open(url, '_blank', 'noopener');
      else toast(t('pro.checkoutSoon'));
      return;
    }
    if (e.target.closest('[data-goto-license]')) {
      setTab('saved');
      const panel = $('#licensePanel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('#licenseKeyInput')?.focus({ preventScroll: true });
      return;
    }
    const packCopy = e.target.closest('[data-pack-copy]');
    if (packCopy) {
      const pack = getPack(packCopy.dataset.packCopy);
      if (!pack) return;
      const ok = await copyText(pack.tags.join(', '));
      if (ok) toast(t('packs.copiedTags', { n: pack.tags.length }));
      return;
    }
    const packSend = e.target.closest('[data-pack-send]');
    if (packSend) {
      const pack = getPack(packSend.dataset.packSend);
      if (!pack) return;
      const input = packToGeneratorInput(pack);
      setGeneratorInputs(input, 'A');
      generateFromForm({ silent: true });
      setTab('generator');
      window.scrollTo({ top: 0 });
      toast(t('packs.sentToast'));
      return;
    }
    const dl = e.target.closest('[data-bulk-download]');
    if (dl) {
      downloadBulkCsv();
    }
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-license-form]');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input[name="licenseKey"]');
    activateLicense(input ? input.value : '');
  });

  $('#licenseDeactivate')?.addEventListener('click', deactivateLicense);

  // Bulk CSV tab
  $('#bulkRun')?.addEventListener('click', runBulk);
  $('#bulkClear')?.addEventListener('click', () => {
    $('#bulkInput').value = '';
    state.bulk.results = null;
    state.bulk.error = '';
    renderBulk();
  });
  $('#bulkSample')?.addEventListener('click', () => {
    $('#bulkInput').value = SAMPLE_BULK_CSV;
    runBulk();
  });
  $('#bulkTemplate')?.addEventListener('click', () => {
    download('listingmint-bulk-template.csv', '\uFEFF' + bulkTemplateCsv(), 'text/csv;charset=utf-8');
    toast(t('bulk.templateDownloaded'));
  });
  $('#bulkFile')?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      $('#bulkInput').value = text;
      toast(t('bulk.fileLoaded'));
      runBulk();
    } catch { /* ignore unreadable file */ }
    e.target.value = '';
  });
}

/* ───────── init ───────── */

function init() {
  initTheme();
  loadLang();
  $('#langSelect').value = getLang();
  buildCategoryOptions();
  bindEvents();
  applyI18n(document);

  // Generator: prefill the sample so the first visit shows a complete, working listing.
  setGeneratorInputs(SAMPLE_INPUT, 'A');
  generateFromForm();

  // Auditor: prefill the sample diagnosis.
  setAuditInputs(AUDIT_SAMPLE);
  runAudit();

  // Profit calculator defaults.
  state.calc = { ...DEFAULT_CALC };
  syncCalcInputs();
  renderCalc();

  // Saved library & Pro state.
  loadSaved();
  renderSaved();
  refreshProUi();

  const hash = (location.hash || '').replace('#', '');
  setTab(TABS.includes(hash) ? hash : 'generator', { silent: true });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  document.documentElement.dataset.ready = '1';
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
