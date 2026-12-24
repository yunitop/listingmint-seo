/* ListingMint Pro — Gumroad license key verification for the monthly membership
 * and the lifetime pass. Pure logic (no DOM); network only through injected fetch. */

export const LICENSE_STORAGE_KEY = 'listingmint.pro.v1';
export const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';
export const PRO_PRODUCTS = [
  { id: 'CzoD003z1uFkgSPXsOCaRA==', plan: 'monthly' },
  { id: 'C9y-omvt9z6PmX9F_xBP2w==', plan: 'lifetime' },
];

export function emptyLicense() {
  return { active: false, key: '', plan: '', productId: '', email: '', purchaseId: '', verifiedAt: '' };
}

export function normalizeLicense(raw) {
  const base = emptyLicense();
  if (!raw || typeof raw !== 'object') return base;
  return {
    active: raw.active === true && typeof raw.key === 'string' && raw.key.length > 0,
    key: typeof raw.key === 'string' ? raw.key : '',
    plan: raw.plan === 'monthly' || raw.plan === 'lifetime' ? raw.plan : '',
    productId: typeof raw.productId === 'string' ? raw.productId : '',
    email: typeof raw.email === 'string' ? raw.email : '',
    purchaseId: typeof raw.purchaseId === 'string' ? raw.purchaseId : '',
    verifiedAt: typeof raw.verifiedAt === 'string' ? raw.verifiedAt : '',
  };
}

export function loadLicense(storage) {
  try {
    const raw = storage?.getItem?.(LICENSE_STORAGE_KEY);
    if (!raw) return emptyLicense();
    return normalizeLicense(JSON.parse(raw));
  } catch {
    return emptyLicense();
  }
}

export function saveLicense(storage, license) {
  try {
    storage?.setItem?.(LICENSE_STORAGE_KEY, JSON.stringify(normalizeLicense(license)));
    return true;
  } catch {
    return false;
  }
}

export function clearLicense(storage) {
  try {
    storage?.removeItem?.(LICENSE_STORAGE_KEY);
  } catch { /* no-op */ }
}

export function isProActive(storage) {
  return loadLicense(storage).active === true;
}

export function normalizeLicenseKey(raw) {
  return String(raw ?? '').replace(/\s+/g, '').trim();
}

export function maskLicenseKey(key) {
  const k = normalizeLicenseKey(key);
  if (k.length <= 8) return k ? '••••' : '';
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}

/** Why a Gumroad purchase is no longer valid, or '' when it is active. */
export function purchaseInactiveReason(purchase) {
  if (!purchase || typeof purchase !== 'object') return '';
  if (purchase.refunded) return 'refunded';
  if (purchase.chargebacked) return 'chargebacked';
  if (purchase.disputed) return 'disputed';
  if (purchase.subscription_failed_at) return 'subscription_failed';
  if (purchase.subscription_ended_at) return 'subscription_ended';
  if (purchase.subscription_cancelled_at) return 'subscription_cancelled';
  return '';
}

export function licenseErrorKey(code) {
  switch (code) {
    case 'empty': return 'lic.errEmpty';
    case 'not_found':
    case 'wrong_product': return 'lic.errInvalid';
    case 'refunded': return 'lic.errRefunded';
    case 'chargebacked':
    case 'disputed': return 'lic.errChargeback';
    case 'subscription_failed':
    case 'subscription_ended':
    case 'subscription_cancelled': return 'lic.errSubscription';
    case 'network': return 'lic.errNetwork';
    default: return 'lic.errInvalid';
  }
}

function normalizeProducts(opts) {
  const list = opts.products || opts.productIds;
  if (!Array.isArray(list) || !list.length) return PRO_PRODUCTS;
  return list.map((p) => (typeof p === 'string' ? { id: p, plan: p === PRO_PRODUCTS[1].id ? 'lifetime' : 'monthly' } : { id: p.id, plan: p.plan || '' }));
}

/**
 * Try the key against each ListingMint Pro product (monthly, lifetime).
 * Resolves to { ok, code, license?, plan?, message? }.
 */
export async function verifyListingmintProKey(rawKey, opts = {}) {
  const key = normalizeLicenseKey(rawKey);
  if (!key) return { ok: false, code: 'empty' };

  const products = normalizeProducts(opts);
  const verifyUrl = opts.verifyUrl || VERIFY_URL;
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { ok: false, code: 'network' };

  let lastMessage = '';
  for (const product of products) {
    let res;
    try {
      const body = new URLSearchParams({
        product_id: product.id,
        license_key: key,
        increment_uses_count: 'false',
      });
      res = await fetchImpl(verifyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
      });
    } catch {
      return { ok: false, code: 'network' };
    }

    let json = null;
    try { json = await res.json(); } catch { json = null; }

    if (!json || json.success !== true) {
      lastMessage = (json && json.message) || '';
      continue; // key may belong to the other Pro product
    }

    const purchase = json.purchase && typeof json.purchase === 'object' ? json.purchase : {};
    const pid = purchase.product_id || '';
    if (pid && pid !== product.id) {
      lastMessage = 'product mismatch';
      continue;
    }

    const reason = purchaseInactiveReason(purchase);
    if (reason) return { ok: false, code: reason, plan: product.plan };

    return {
      ok: true,
      code: 'ok',
      plan: product.plan,
      license: {
        active: true,
        key,
        plan: product.plan,
        productId: pid || product.id,
        email: purchase.email || '',
        purchaseId: purchase.sale_id || purchase.id || '',
        verifiedAt: new Date().toISOString(),
      },
    };
  }

  return { ok: false, code: 'not_found', message: lastMessage };
}
