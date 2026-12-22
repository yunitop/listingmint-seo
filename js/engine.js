/* ListingMint — pure generation / scoring / audit / profit engine.
 * No DOM, no network. Everything runs locally in the browser (and in Node tests). */

export const PLATFORMS = {
  etsy: { id: 'etsy', name: 'Etsy', titleLimit: 140, tagLimit: 20, tagCount: 13 },
  shopify: { id: 'shopify', name: 'Shopify', titleLimit: 70, tagLimit: 20, tagCount: 13 },
  amazon: { id: 'amazon', name: 'Amazon', titleLimit: 200, tagLimit: 20, tagCount: 13 },
};

export const TONES = ['warm', 'luxury', 'seo', 'gift'];
export const VARIATIONS = ['A', 'B', 'C'];
export const TAG_LIMIT = 20;
export const TAG_COUNT = 13;
export const META_LIMIT = 160;

const STOP_WORDS = new Set([
  'for', 'and', 'the', 'with', 'a', 'an', 'of', 'to', 'in', 'on', 'or', 'by', 'at', 'from',
  'her', 'his', 'him', 'your', 'you', 'my', 'our', 'it', 'is',
]);

const MINOR_WORDS = new Set(['a', 'an', 'and', 'the', 'for', 'of', 'to', 'in', 'on', 'at', 'by', 'or', 'with', 'from']);

const WEAK_TAGS = new Set([
  'cute', 'gift', 'nice', 'new', 'sale', 'best', 'love', 'art', 'cool', 'pretty', 'item', 'thing',
  'style', 'fashion', 'trendy', 'cheap', 'good', 'great', 'small', 'big', 'fun', 'happy', 'unique',
  'modern', 'beautiful', 'handmade', 'funny',
]);

/* ───────────────────────── helpers ───────────────────────── */

export function collapse(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

export function round2(x) {
  return Math.round((Number(x) + 1e-9) * 100) / 100;
}

export function sentence(text) {
  let s = collapse(text);
  if (!s) return '';
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (!/[.!?]$/.test(s)) s += '.';
  return s;
}

/** Word-boundary safe truncation. Guarantees result.length <= max. */
export function fitText(text, max, opts = {}) {
  const s = collapse(text);
  if (max <= 0) return '';
  if (s.length <= max) return s;
  const ell = opts.ellipsis ? '…' : '';
  const budget = max - ell.length;
  let cut = s.slice(0, budget);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > Math.floor(budget * 0.5)) cut = cut.slice(0, lastSpace);
  cut = cut.replace(/[\s,;:|&–—-]+$/u, '').replace(/[({\["']+$/u, '');
  if (!cut) cut = s.slice(0, budget);
  return cut + ell;
}

function stripEndPunct(s) {
  return collapse(s).replace(/[.!?]+$/u, '').trim();
}

/** Title Case that keeps acronyms / camelCase ("DIY", "iPhone", "3D") intact. */
export function smartTitle(str) {
  const s = collapse(str);
  if (!s) return '';
  return s.split(' ').map((word, i) => {
    if (!/[A-Za-z]/.test(word)) return word;
    if (/[A-Z].*[A-Z]/.test(word) || /[a-z][A-Z]/.test(word) || /[A-Z]/.test(word.slice(1))) return word;
    const lower = word.toLowerCase();
    const bare = lower.replace(/[^a-z]/g, '');
    if (i > 0 && MINOR_WORDS.has(bare)) return lower;
    return lower.split('-').map((w, j) => (j === 0 && w ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join('-');
  }).join(' ');
}

export function splitKeywords(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[,\n]/);
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const k = collapse(String(item || '').replace(/^#+/, ''));
    if (!k) continue;
    const key = k.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

export function normalizeTag(raw) {
  let s = String(raw ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}& -]/gu, ' ');
  s = collapse(s).replace(/^[&-]+|[&-]+$/g, '').trim();
  return s;
}

export function fitTag(raw, max = TAG_LIMIT) {
  const s = normalizeTag(raw);
  if (!s) return '';
  if (s.length <= max) return s;
  let cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  if (sp > 0) cut = cut.slice(0, sp);
  return cut.replace(/[\s&-]+$/g, '').trim();
}

export function isWeakTag(tag) {
  const t = collapse(tag).toLowerCase();
  if (!t) return true;
  if (WEAK_TAGS.has(t)) return true;
  if (!t.includes(' ') && t.length <= 5) return true;
  return false;
}

function wordCounts(tag) {
  return String(tag).toLowerCase().split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function maxTagWordFreq(tags) {
  const freq = new Map();
  for (const tag of tags) for (const w of wordCounts(tag)) freq.set(w, (freq.get(w) || 0) + 1);
  let max = 0;
  for (const c of freq.values()) if (c > max) max = c;
  return max;
}

function rotate(arr, n) {
  if (!arr.length) return [];
  const k = ((n % arr.length) + arr.length) % arr.length;
  return [...arr.slice(k), ...arr.slice(0, k)];
}

/* ───────────────────────── category content ───────────────────────── */

export const CATEGORIES = {
  handmade_jewelry: {
    labelKey: 'cat.handmade_jewelry',
    titleTails: [
      'Handmade Jewelry Gift for Her',
      'Dainty Everyday Jewelry',
      'Custom Jewelry Gift for Mom',
      'Birthday Gift for Her',
    ],
    bullets: [
      'Hand-polished finish with tarnish-resistant care for everyday shine',
      'Made to order in small batches with a careful quality check',
      'Skin-friendly, lightweight design that feels comfortable all day',
      'Gift-ready packaging for birthdays, anniversaries, and just-because moments',
    ],
    specs: [
      'Finish: hand-polished, tarnish-resistant',
      'Design: made to order with personal touches',
      'Presentation: arrives gift-ready',
      'Care: wipe with a soft cloth after wear',
    ],
    care: 'Gently wipe with a soft dry cloth after wearing and store in the pouch to keep the finish bright. Avoid perfume and chlorine.',
    shipping: 'Made to order and ships in 1–3 business days in protective, gift-ready packaging.',
    faq: [
      { q: 'Can I personalize it?', a: 'Yes — leave your note at checkout and we will confirm every detail before making it.' },
      { q: 'How long does it take?', a: 'Each piece is made to order and ships within 1–3 business days.' },
    ],
    metaLine: 'Handmade jewelry, gift-ready and made to order.',
    tagBank: [
      'handmade jewelry', 'birthday gift', 'custom jewelry', 'dainty necklace', 'personalized pendant',
      'anniversary gift', 'minimal jewelry', 'everyday necklace', 'boho jewelry', 'sister gift',
      'bridesmaid gift', 'christmas gift', 'custom nameplate', 'gold filled pendant', 'floral jewelry',
      'handmade pendant', 'layering necklace', 'mothers day gift', 'unique jewelry', 'dainty charm',
      'birthstone necklace', 'keepsake gift', 'thoughtful gift', 'handcrafted charm', 'modern jewelry',
      'polished finish', 'tarnish resistant', 'nickel free', 'versatile style', 'modern design', 'keepsake charm',
    ],
  },
  digital_download: {
    labelKey: 'cat.digital_download',
    titleTails: [
      'Instant Download Digital File',
      'Printable Wall Art File',
      'Editable Template Printable',
      'Print at Home Digital Download',
    ],
    bullets: [
      'Instant download — files are ready the moment you check out',
      'High-resolution files that print sharply at home or at a print shop',
      'Works with popular editing and printing tools (Canva, PDF, and more)',
      'No waiting and no shipping — download, edit, and use it right away',
    ],
    specs: [
      'Format: high-resolution print-ready files',
      'Delivery: instant download after purchase',
      'Access: download link on your order confirmation',
      'License: personal use (see shop for commercial options)',
    ],
    care: 'Files stay in your account — re-download anytime. No physical item will be shipped.',
    shipping: 'Instant delivery. Your download link is available immediately after checkout and by email.',
    faq: [
      { q: 'Is anything shipped to me?', a: 'No — this is a digital download. You will get an instant link right after checkout.' },
      { q: 'Can I print it at a local shop?', a: 'Yes — the files are high resolution and ready for home printers or print shops.' },
    ],
    metaLine: 'Instant download, print-ready files.',
    tagBank: [
      'digital download', 'instant download', 'printable art', 'digital file', 'svg png files',
      'print at home', 'wall art printable', 'editable template', 'canva template', 'digital product',
      'downloadable print', 'diy printable', 'party printable', 'custom printable', 'pdf download',
      'minimal printable', 'high resolution', 'print ready file', 'instant art', 'home printable',
      'wedding printable', 'planner template', 'boho printable', 'digital wallpaper', 'printable gift',
      'easy download', 'ready to print', 'digital design',
    ],
  },
  home_decor: {
    labelKey: 'cat.home_decor',
    titleTails: [
      'Modern Home Decor',
      'Minimalist Shelf Decor',
      'Housewarming Gift',
      'Cozy Neutral Decor',
    ],
    bullets: [
      'Adds a calm, finished look to shelves, consoles, and side tables',
      'Neutral palette that blends easily with modern and cozy interiors',
      'Made with care and checked by hand before it ships',
      'Gift-ready for housewarmings, weddings, and new-home moments',
    ],
    specs: [
      'Style: modern, minimalist, warm neutral',
      'Use: shelves, console tables, entryways',
      'Care: dust with a soft dry cloth',
      'Packaging: protective, gift-ready wrap',
    ],
    care: 'Dust with a soft, dry cloth. Keep away from direct heat and prolonged moisture.',
    shipping: 'Packed with protective wrap and ships in 1–3 business days.',
    faq: [
      { q: 'Will it match my other decor?', a: 'Yes — the neutral palette is designed to blend with modern, boho, and cozy interiors.' },
      { q: 'How is it packed?', a: 'Each piece is wrapped protectively and arrives gift-ready.' },
    ],
    metaLine: 'Modern home decor for shelves and side tables.',
    tagBank: [
      'home decor', 'modern decor', 'housewarming gift', 'shelf decor', 'neutral decor',
      'console styling', 'minimalist home', 'cozy decor', 'new home gift', 'entryway decor',
      'living room decor', 'boho decor', 'table decor', 'unique home gift', 'interior decor',
      'farmhouse decor', 'minimal decor', 'console table art', 'mantel decor', 'cozy home',
      'modern home', 'neutral home', 'home styling', 'shelf styling', 'house gift',
      'new apartment', 'warm minimal', 'scandi decor',
    ],
  },
  apparel: {
    labelKey: 'cat.apparel',
    titleTails: [
      'Soft Cotton Graphic Tee',
      'Oversized Unisex Shirt',
      'Everyday Streetwear Tee',
      'Gift for Him and Her',
    ],
    bullets: [
      'Soft, breathable fabric that feels comfortable from the first wear',
      'Relaxed fit that styles easily with jeans, shorts, or layers',
      'Printed with care for lasting color wash after wash',
      'Gift-ready — a great pick for birthdays and holidays',
    ],
    specs: [
      'Fit: relaxed unisex fit (size up for an oversized look)',
      'Fabric: soft cotton blend',
      'Print: durable, fade-resistant design',
      'Care: machine wash cold, inside out',
    ],
    care: 'Machine wash cold inside out with like colors. Tumble dry low or hang dry. Do not iron directly on the print.',
    shipping: 'Made to order and ships in 2–5 business days in recyclable packaging.',
    faq: [
      { q: 'How does it fit?', a: 'It has a relaxed unisex fit — size up for a roomier, oversized look.' },
      { q: 'How should I wash it?', a: 'Machine wash cold inside out and tumble dry low to keep the print bright.' },
    ],
    metaLine: 'Soft cotton tee with a relaxed unisex fit.',
    tagBank: [
      'graphic tee', 'oversized tee', 'unisex apparel', 'gift for him', 'gift for her',
      'streetwear tee', 'casual shirt', 'soft cotton tee', 'aesthetic clothing', 'printed shirt',
      'birthday gift', 'everyday wear', 'trendy tee', 'relaxed fit shirt', 'weekend outfit',
      'matching shirts', 'vintage tee', 'minimal shirt', 'summer tee', 'cotton tshirt',
      'graphic shirt', 'unisex top', 'loungewear top', 'layered outfit', 'cute tshirt',
      'wear everyday', 'comfy shirt', 'design tee',
    ],
  },
  pet: {
    labelKey: 'cat.pet',
    titleTails: [
      'Pet Lover Gift',
      'Dog Mom Gift',
      'Cat Mom Gift',
      'Personalized Pet Accessory',
    ],
    bullets: [
      'Made with pet-safe, durable materials for everyday adventures',
      'Comfortable, adjustable fit that stays secure on walks',
      'Easy to clean — just wipe or rinse after muddy days',
      'A thoughtful gift for new pet parents and pet lovers',
    ],
    specs: [
      'Design: comfortable, adjustable fit',
      'Materials: pet-safe, durable',
      'Care: wipe clean or hand wash',
      'Made for: dogs and cats',
    ],
    care: 'Wipe clean with a damp cloth or hand wash in mild soap. Air dry completely before use.',
    shipping: 'Ships in 1–3 business days in protective packaging.',
    faq: [
      { q: 'Is it safe for pets?', a: 'Yes — it is made with pet-safe, durable materials designed for everyday wear.' },
      { q: 'How do I clean it?', a: 'Wipe with a damp cloth or hand wash in mild soap, then air dry.' },
    ],
    metaLine: 'Pet-safe, durable gear for everyday walks.',
    tagBank: [
      'pet accessory', 'dog gift', 'cat accessory', 'pet lover gift', 'dog mom gift',
      'cat mom gift', 'personalized pet', 'pet supplies', 'new puppy gift', 'dog collar',
      'cute pet gear', 'pet mom shirt', 'spoiled dog', 'walking essentials', 'pet birthday',
      'custom pet name', 'pet parent gift', 'dog lover gift', 'cat lover gift', 'furry friend',
      'pet portrait', 'paw print', 'pet keepsake', 'happy dog', 'playful pet',
      'pet walking', 'pet fashion', 'pet shop',
    ],
  },
  beauty: {
    labelKey: 'cat.beauty',
    titleTails: [
      'Self-Care Beauty Gift',
      'Daily Skincare Essential',
      'Natural Glow Routine',
      'Gift for Her Birthday',
    ],
    bullets: [
      'Lightweight formula that absorbs quickly without a greasy feel',
      'Made with skin-loving ingredients for a healthy daily glow',
      'Easy to add to any morning or evening routine',
      'Gift-ready — a self-care treat for birthdays and holidays',
    ],
    specs: [
      'Use: daily morning or evening routine',
      'Skin type: suitable for most skin types',
      'Size: travel-friendly container',
      'Care: store in a cool, dry place',
    ],
    care: 'Store in a cool, dry place away from direct sunlight. Use within the period marked on the label.',
    shipping: 'Ships in 1–3 business days in protective packaging.',
    faq: [
      { q: 'Is it suitable for sensitive skin?', a: 'It is made for most skin types — do a small patch test first if your skin is sensitive.' },
      { q: 'When should I use it?', a: 'Use daily in your morning or evening routine for best results.' },
    ],
    metaLine: 'Skin-loving daily care for a healthy glow.',
    tagBank: [
      'beauty gift', 'self care gift', 'skincare', 'daily glow', 'natural beauty',
      'skin care routine', 'spa at home', 'clean beauty', 'gift for her', 'beauty product',
      'glow serum', 'hydrating care', 'birthday gift', 'beauty routine', 'travel size',
      'vegan beauty', 'glow routine', 'self care', 'pamper gift', 'radiant skin',
      'moisturizer', 'facial care', 'soft skin', 'beauty kit', 'organic beauty',
      'morning routine', 'evening routine', 'daily skincare',
    ],
  },
  electronics: {
    labelKey: 'cat.electronics',
    titleTails: [
      'Compact Desk Gadget',
      'Work From Home Setup',
      'Tech Gift for Him',
      'Travel-Friendly Accessory',
    ],
    bullets: [
      'Compact design that keeps your desk clean and clutter-free',
      'Fast, reliable performance for everyday devices',
      'Simple plug-and-play setup — no complicated instructions',
      'A great gift for tech lovers, students, and work-from-home setups',
    ],
    specs: [
      'Power: USB-powered, plug and play',
      'Compatibility: works with popular phones and devices',
      'Design: compact and travel-friendly',
      'Support: friendly message support from the shop',
    ],
    care: 'Keep dry and wipe with a dry cloth. Unplug before cleaning.',
    shipping: 'Tested before shipping and packed with protective padding. Ships in 1–3 business days.',
    faq: [
      { q: 'Is it easy to set up?', a: 'Yes — it is plug and play with no complicated setup.' },
      { q: 'Will it work with my device?', a: 'It is compatible with popular phones and everyday devices — message us with your model if unsure.' },
    ],
    metaLine: 'Compact, plug-and-play tech for desk or travel.',
    tagBank: [
      'tech gift', 'desk gadget', 'gift for him', 'work from home', 'desk setup',
      'cool gadget', 'travel charger', 'office accessory', 'phone accessory', 'computer accessory',
      'minimal tech', 'tech organizer', 'gift for student', 'cable organizer', 'wireless charging',
      'desk accessories', 'tech essentials', 'portable charger', 'charging station', 'desk organizer',
      'smart gadget', 'travel gadget', 'home office', 'cute gadget', 'tech lover',
      'student gift', 'workspace gear', 'power bank',
    ],
  },
  tcg_collectibles: {
    labelKey: 'cat.tcg_collectibles',
    titleTails: [
      'TCG Display Accessory',
      'Gift for Card Collectors',
      'Trading Card Storage',
      'Pokemon and One Piece Gift',
    ],
    bullets: [
      'Protects and displays your favorite cards with a clean, collectible look',
      'Made with durable, crystal-clear materials that resist scratches',
      'Fits standard trading cards — perfect for showing off your best pulls',
      'A must-have gift for Pokemon, One Piece, and sports card collectors',
    ],
    specs: [
      'Fit: standard trading card size',
      'Material: durable, crystal-clear protection',
      'Use: display, storage, and sorting',
      'Care: wipe with a soft dry cloth',
    ],
    care: 'Keep out of direct sunlight for long periods. Wipe with a soft, dry microfiber cloth.',
    shipping: 'Packed flat with extra protection so it arrives safe. Ships in 1–3 business days.',
    faq: [
      { q: 'Does it fit graded slabs too?', a: 'It is made for standard trading cards — check the listing details for slab compatibility.' },
      { q: 'Is it safe for my best cards?', a: 'Yes — it is made to keep cards clean, flat, and easy to display.' },
    ],
    metaLine: 'Durable display and storage for trading cards.',
    tagBank: [
      'tcg accessory', 'card display', 'trading card gift', 'pokemon gift', 'one piece gift',
      'card collector', 'collectible gift', 'sports card gift', 'card storage', 'card organizer',
      'tcg collector', 'gift for gamer', 'card case', 'display stand', 'psa card holder',
      'binder accessory', 'card collector gift', 'pokemon fan', 'anime gift', 'card sleeve case',
      'graded card case', 'card protection', 'collector storage', 'trading card case', 'deck storage',
      'card binder', 'collector display', 'tcg gift',
    ],
  },
  printables: {
    labelKey: 'cat.printables',
    titleTails: [
      'Printable Instant Download',
      'Print at Home PDF',
      'Planner Printable',
      'Organizer Printable Gift',
    ],
    bullets: [
      'Print unlimited copies at home — no waiting, no shipping',
      'Clean, easy-to-read layouts that keep you organized every week',
      'Prints sharp on letter, A4, and half-letter paper',
      'Great for planners, students, busy families, and gift-giving',
    ],
    specs: [
      'Format: print-ready PDF (letter + A4)',
      'Delivery: instant download after checkout',
      'Pages: clean, ink-friendly layouts',
      'License: personal use',
    ],
    care: 'Digital product — nothing is shipped. Files stay available in your account.',
    shipping: 'Instant download — your files are ready right after checkout.',
    faq: [
      { q: 'Is anything shipped?', a: 'No — it is an instant download. Print as many copies as you need at home.' },
      { q: 'What paper works best?', a: 'It prints beautifully on letter or A4 paper; use heavier card stock for the cover pages.' },
    ],
    metaLine: 'Instant-download printables you can print at home.',
    tagBank: [
      'printable planner', 'instant download', 'print at home', 'planner printable', 'organizer printable',
      'pdf printable', 'printable pdf', 'digital download', 'weekly planner', 'printable bundle',
      'mom planner', 'student planner', 'to do list', 'habit tracker', 'budget printable',
      'printable gift', 'daily planner', 'goal tracker', 'meal planner', 'printable pages',
      'home organizer', 'life planner', 'planner pages', 'printable kit', 'family planner',
      'work planner', 'ink friendly', 'letter a4',
    ],
  },
  kitchen: {
    labelKey: 'cat.kitchen',
    titleTails: [
      'Handmade Kitchen Essential',
      'Hostess Gift',
      'Housewarming Gift',
      'Foodie Gift for Cooks',
    ],
    bullets: [
      'Made for everyday cooking and weekend hosting alike',
      'Durable, food-safe materials that are easy to clean',
      'A warm, thoughtful touch for new homes, weddings, and housewarmings',
      'Gift-ready for home cooks, hosts, and food lovers',
    ],
    specs: [
      'Use: everyday cooking and serving',
      'Material: food-safe, durable',
      'Care: hand wash and dry thoroughly',
      'Packaging: gift-ready, protective wrap',
    ],
    care: 'Hand wash with warm soapy water and dry thoroughly. Avoid soaking for long periods.',
    shipping: 'Packed with protective wrap and ships in 1–3 business days.',
    faq: [
      { q: 'Is it food safe?', a: 'Yes — it is made with food-safe, durable materials for everyday use.' },
      { q: 'How do I care for it?', a: 'Hand wash with warm soapy water and dry thoroughly after each use.' },
    ],
    metaLine: 'Food-safe kitchen essentials for everyday cooking.',
    tagBank: [
      'kitchen gift', 'home cook gift', 'housewarming gift', 'serving ware', 'cooking essential',
      'foodie gift', 'new home gift', 'kitchen decor', 'hostess gift', 'wedding gift',
      'family kitchen', 'chef gift', 'countertop style', 'wooden kitchen', 'dining essential',
      'gift for mom', 'kitchen tools', 'cooking gift', 'serving board', 'home chef',
      'kitchenware', 'dining decor', 'table setting', 'cookware', 'baking gift',
      'foodie present', 'modern kitchen', 'warm kitchen',
    ],
  },
};

export const CATEGORY_IDS = Object.keys(CATEGORIES);

const FALLBACK_TAGS = [
  'handmade gift', 'gift idea', 'unique gift', 'birthday present', 'gift for her', 'gift for him',
  'shop small', 'ready to ship', 'made to order', 'custom made', 'quality made', 'everyday style',
  'modern design', 'thoughtful gift', 'keepsake idea', 'small batch', 'artist made', 'handmade item',
  'versatile piece', 'polished finish', 'unique present', 'fresh design', 'clean design',
  'timeless piece', 'minimal style', 'new arrival',
];

/* ───────────────────────── tone content ───────────────────────── */

const TONE_DATA = {
  warm: {
    title: ['Thoughtful Gift', 'Made with Care'],
    extraBullet: 'Made with care and packed with a little extra love',
    metaCta: 'Thoughtful gift, made to order — shop now.',
    cta: 'Add it to your cart today — we can’t wait to see how you style it.',
    social: 'Made with care in small batches — save this for your gift list.',
    hooks: [
      (pn, buyer) => `Some keepsakes are meant to be lived in, not tucked away. The ${pn} is made for ${buyer}.`,
      (pn, buyer) => `Every detail of the ${pn} tells a story — this is the kind of piece people keep close. Made for ${buyer}.`,
      (pn, buyer) => `Looking for something personal? The ${pn} is the thoughtful pick for ${buyer}.`,
    ],
  },
  luxury: {
    title: ['Minimalist Luxury', 'Elevated Design'],
    extraBullet: 'Elevated, minimal design that feels considered in every detail',
    metaCta: 'Minimal design, elevated finish — shop now.',
    cta: 'Add to cart to make it yours.',
    social: 'Quiet luxury for everyday moments.',
    hooks: [
      (pn, buyer) => `Meet the ${pn} — quietly refined and thoughtfully made for ${buyer}.`,
      (pn, buyer) => `Understated, elevated, and made to last: the ${pn} brings a refined touch to everyday moments. Made for ${buyer}.`,
      (pn, buyer) => `Simple lines, premium feel. The ${pn} is the minimal-luxury pick for ${buyer}.`,
    ],
  },
  seo: {
    title: ['Personalized Gift', 'Custom Made to Order'],
    extraBullet: 'Customer-ready details that answer common questions up front',
    metaCta: 'Compare styles, check details, and order yours today.',
    cta: 'Add to cart now and get it shipped fast.',
    social: 'Shop now — link in bio.',
    hooks: [
      (pn, buyer) => `The ${pn} brings together everything buyers search for — quality, style, and an easy gift-ready finish. Made for ${buyer}.`,
      (pn, buyer) => `Shop the ${pn}: designed for ${buyer}, with the details that make a listing stand out.`,
      (pn, buyer) => `If you are searching for a ${pn}, you just found it. Made for ${buyer}, with all the details you would expect.`,
    ],
  },
  gift: {
    title: ['Gift Ready', 'Perfect Gift Idea'],
    extraBullet: 'Arrives gift-ready — perfect for birthdays, holidays, and thank-yous',
    metaCta: 'Ready to gift — order yours today.',
    cta: 'Add to cart today and have it gift-ready in no time.',
    social: 'Gift-ready and perfect for birthdays, holidays and just because.',
    hooks: [
      (pn, buyer) => `Looking for a gift that feels personal? The ${pn} arrives ready to gift and is made for ${buyer}.`,
      (pn, buyer) => `Give something they will actually use. The ${pn} is a ready-to-give favorite for ${buyer}.`,
      (pn, buyer) => `Gift shopping made easy — the ${pn} is ready to wrap and made for ${buyer}.`,
    ],
  },
};

export const SAMPLE_INPUT = {
  productName: 'Birth Flower Necklace',
  platform: 'etsy',
  category: 'handmade_jewelry',
  keywords: ['flower necklace', 'gift for mom', 'gold pendant', 'gift for her', 'birth flower'],
  buyer: 'women 25–45 shopping for meaningful gifts',
  benefit: 'A dainty gold necklace hand-stamped with her family’s birth flowers.',
  tone: 'warm',
};

export const AUDIT_SAMPLE = {
  platform: 'etsy',
  title: 'Personalized Birth Flower Necklace, Custom Gold Necklace for Mom, Dainty Floral Jewelry Gift for Her, Handmade Birthday Gift',
  tags: [
    'flower necklace', 'personalized jewelry', 'gold necklace', 'gift for mom', 'dainty jewelry',
    'floral jewelry', 'birthday gift', 'gift for her', 'custom necklace', 'cute', 'flower necklace',
    'personalized gift for mom and grandma',
  ],
  tagsText: 'flower necklace, personalized jewelry, gold necklace, gift for mom, dainty jewelry, floral jewelry, birthday gift, gift for her, custom necklace, cute, flower necklace, personalized gift for mom and grandma',
};

export function normalizeInput(input = {}) {
  return {
    productName: collapse(input.productName || ''),
    platform: PLATFORMS[input.platform] ? input.platform : 'etsy',
    category: CATEGORIES[input.category] ? input.category : 'handmade_jewelry',
    keywords: splitKeywords(input.keywords),
    buyer: stripEndPunct(input.buyer || ''),
    benefit: collapse(input.benefit || ''),
    tone: TONES.includes(input.tone) ? input.tone : 'warm',
  };
}

/* ───────────────────────── title ───────────────────────── */

function cleanPhrase(p) {
  return collapse(p).replace(/^[\s,;:|]+|[\s,;:|]+$/g, '');
}

function joinTitle(parts, limit, sep) {
  const out = [];
  for (const raw of parts) {
    const p = cleanPhrase(raw);
    if (!p) continue;
    const low = p.toLowerCase();
    if (out.some((x) => x.toLowerCase() === low)) continue;
    if (out.some((x) => x.toLowerCase().includes(low))) continue;
    const cand = out.length ? out.join(sep) + sep + p : p;
    if (cand.length <= limit) out.push(p);
  }
  let title = out.join(sep);
  if (!title) title = fitText(parts.find(Boolean) || '', limit);
  if (title.length > limit) title = fitText(title, limit);
  return title;
}

function computeTitleLead(pnT, primary) {
  if (!pnT && !primary) return [];
  if (!primary) return [pnT];
  if (!pnT) return [primary];
  const a = pnT.toLowerCase();
  const b = primary.toLowerCase();
  const idx = a.indexOf(b);
  if (idx === 0) return [pnT];
  if (idx > 0 && idx <= 15) return [pnT];
  if (b.includes(a)) return [primary];
  return [primary, pnT];
}

function buildTitle(ctx, v) {
  const { P, pnT, kwsT, primary, cat, tone } = ctx;
  const limit = P.titleLimit;
  const seenExtra = new Set([primary.toLowerCase()]);
  const extra = [];
  for (const k of kwsT) {
    const low = k.toLowerCase();
    if (seenExtra.has(low)) continue;
    seenExtra.add(low);
    extra.push(k);
  }
  const tails = cat.titleTails;
  const toneT = TONE_DATA[tone].title;
  const lead = computeTitleLead(pnT, primary);

  if (P.id === 'shopify') {
    let parts;
    if (v === 'A') parts = [...lead, extra[0], toneT[0], tails[0]];
    else if (v === 'B') parts = [...lead, toneT[0], extra[1] || extra[0], tails[1]];
    else parts = [...lead, tails[2], toneT[1], extra[2] || extra[0]];
    return joinTitle(parts, limit, ' | ');
  }

  let tailPool;
  if (v === 'A') {
    tailPool = [extra[0], extra[1], tails[0], toneT[0], extra[2], tails[1], extra[3], tails[2], tails[3], toneT[1]];
  } else if (v === 'B') {
    tailPool = [tails[1], toneT[1], tails[2], tails[0], extra[0], extra[1], tails[3], extra[2], toneT[0], extra[3]];
  } else {
    tailPool = [extra[0], extra[1], toneT[0], tails[3], extra[2], tails[0], toneT[1], tails[2], extra[3], tails[1]];
  }
  return joinTitle([...lead, ...tailPool], limit, ', ');
}

/* ───────────────────────── tags ───────────────────────── */

function selectTags(ctx, v) {
  const { kws, cat } = ctx;
  const kTags = kws.map((k) => fitTag(k, TAG_LIMIT)).filter(Boolean);
  const bank = rotate(cat.tagBank, { A: 0, B: 5, C: 10 }[v]);
  let kOrder;
  if (v === 'C') {
    const gifts = kTags.filter((t) => /\b(gift|present)s?\b/.test(t));
    const rest = kTags.filter((t) => !/\b(gift|present)s?\b/.test(t));
    kOrder = [...gifts, ...rest];
  } else {
    kOrder = kTags;
  }

  const chosen = [];
  const seen = new Set();
  const freq = new Map();
  // User keywords always go in first, so every keyword is covered by the listing.
  for (const tag of kOrder) {
    if (chosen.length >= TAG_COUNT) break;
    if (!tag || seen.has(tag)) continue;
    chosen.push(tag);
    seen.add(tag);
    for (const w of wordCounts(tag)) freq.set(w, (freq.get(w) || 0) + 1);
  }
  // Category bank + generic fallback: keep word repetition low (max 3 per word), relax only if short.
  const pool = [...bank, ...FALLBACK_TAGS];
  for (const cap of [3, 4, 99]) {
    for (const raw of pool) {
      if (chosen.length >= TAG_COUNT) break;
      const tag = fitTag(raw, TAG_LIMIT);
      if (!tag || seen.has(tag)) continue;
      const words = wordCounts(tag);
      if (cap < 99 && !words.every((w) => (freq.get(w) || 0) < cap)) continue;
      chosen.push(tag);
      seen.add(tag);
      for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
    }
    if (chosen.length >= TAG_COUNT) break;
  }
  return chosen.slice(0, TAG_COUNT);
}

/* ───────────────────────── bullets / description / meta / social ───────────────────────── */

function buildBullets(ctx, v) {
  const offset = { A: 0, B: 1, C: 2 }[v] || 0;
  const list = [];
  const ben = sentence(ctx.benefit);
  if (ben) list.push(ben);
  const rot = ctx.cat.bullets.map((_, i) => ctx.cat.bullets[(i + offset) % ctx.cat.bullets.length]);
  for (const b of rot) {
    if (list.length < 5) list.push(b);
  }
  if (list.length < 5) list.push(TONE_DATA[ctx.tone].extraBullet);
  let i = 0;
  while (list.length < 5) {
    list.push(ctx.cat.bullets[i % ctx.cat.bullets.length]);
    i += 1;
  }
  return list.slice(0, 5);
}

function buildHook(ctx, v) {
  const idx = { A: 0, B: 1, C: 2 }[v] || 0;
  const buyer = ctx.buyer || 'anyone who loves thoughtful details';
  const pn = ctx.pnT || 'handmade favorite';
  let hook = TONE_DATA[ctx.tone].hooks[idx](pn, buyer);
  const ben = sentence(ctx.benefit);
  if (ben) hook += ' ' + ben;
  return hook;
}

function buildDescription(ctx, v, hook, bullets) {
  const cat = ctx.cat;
  const cta = TONE_DATA[ctx.tone].cta;
  const lines = [];
  lines.push(hook);
  lines.push('');
  lines.push('Features');
  for (const b of bullets) lines.push(`• ${b}`);
  lines.push('');
  lines.push('Specs');
  for (const s of cat.specs) lines.push(`• ${s}`);
  lines.push('');
  lines.push('Care & Shipping');
  lines.push(cat.care);
  lines.push(cat.shipping);
  lines.push('');
  lines.push('FAQ');
  for (const { q, a } of cat.faq) {
    lines.push(`Q: ${q}`);
    lines.push(`A: ${a}`);
    lines.push('');
  }
  lines.push(cta);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function buildMeta(ctx) {
  const tone = TONE_DATA[ctx.tone];
  const ben = sentence(ctx.benefit) || ctx.cat.metaLine;
  const cta = tone.metaCta;
  const pn = ctx.pnT || 'Handmade favorite';
  let out = `${pn} — ${ben} ${ctx.cat.metaLine} ${cta}`;
  if (out.length > META_LIMIT) out = `${pn} — ${ben} ${cta}`;
  if (out.length > META_LIMIT) {
    const budget = META_LIMIT - cta.length - 1;
    out = `${fitText(`${pn} — ${ben}`, budget, { ellipsis: true })} ${cta}`;
  }
  if (out.length > META_LIMIT) out = fitText(out, META_LIMIT, { ellipsis: true });
  return out;
}

function buildSocial(ctx) {
  const tone = TONE_DATA[ctx.tone];
  const pn = ctx.pnT || 'Handmade favorite';
  const ben = sentence(ctx.benefit) || ctx.cat.metaLine;
  const hashTags = ctx.keywords
    .slice(0, 6)
    .map((k) => '#' + k.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('').replace(/[^A-Za-z0-9]/g, ''))
    .filter((h) => h.length > 2);
  const allTags = [...new Set([...hashTags, '#ShopSmall', '#GiftIdeas'])].slice(0, 8).join(' ');
  const lines = [`${pn} — ${ben}`, tone.social];
  if (allTags) lines.push(allTags);
  return lines.join('\n');
}

/* ───────────────────────── SEO evaluation ───────────────────────── */

export const CHECK_WEIGHTS = {
  titleFrontLoad: 15,
  titleLength: 15,
  tagLength: 15,
  tagCount: 5,
  duplicateWords: 10,
  keywordCoverage: 10,
  descSections: 10,
  metaLength: 10,
  cta: 10,
};

export function hasAllSections(description) {
  const d = String(description || '');
  const head = d.search(/(^|\n)Features\s*(\n|$)/);
  if (head < 30) return false;
  return [
    /(^|\n)Features\s*(\n|$)/,
    /(^|\n)Specs\s*(\n|$)/,
    /(^|\n)Care & Shipping\s*(\n|$)/,
    /(^|\n)FAQ\s*(\n|$)/,
  ].every((re) => re.test(d));
}

const CTA_RE = /(add to cart|add it to your cart|order yours|order now|shop now|buy now|download now|get yours|start your order)/;

export function evaluateListing(listing) {
  const P = PLATFORMS[listing.platform] || PLATFORMS.etsy;
  const title = collapse(listing.title || '');
  const tags = Array.isArray(listing.tags) ? listing.tags : [];
  const description = String(listing.description || '');
  const meta = collapse(listing.meta || '');
  const kws = (listing.keywords || []).map((k) => collapse(String(k)).toLowerCase()).filter(Boolean);
  const primary = kws[0] || '';
  const nt = title.toLowerCase();
  const items = [];
  const add = (id, ok) => items.push({ id, ok: !!ok, weight: CHECK_WEIGHTS[id] });

  let front = true;
  if (primary) {
    const idx = nt.indexOf(primary);
    const window = Math.max(24, Math.floor(nt.length * 0.4));
    front = idx !== -1 && idx <= window;
  }
  add('titleFrontLoad', front);
  add('titleLength', title.length >= Math.min(30, P.titleLimit) && title.length <= P.titleLimit);
  add('tagLength', tags.length > 0 && tags.every((t) => t && t.length <= P.tagLimit));
  add('tagCount', tags.length === P.tagCount);
  const lowerTags = tags.map((t) => String(t).toLowerCase());
  const uniqueTags = new Set(lowerTags).size === lowerTags.length;
  add('duplicateWords', uniqueTags && maxTagWordFreq(tags) <= 3);
  const corpus = [title, tags.join(' '), meta, description].join(' ').toLowerCase();
  add('keywordCoverage', kws.length === 0 || kws.every((k) => corpus.includes(k)));
  add('descSections', hasAllSections(description));
  add('metaLength', meta.length >= 70 && meta.length <= META_LIMIT);
  add('cta', CTA_RE.test(description.slice(-280).toLowerCase()));

  const score = Math.max(0, Math.min(100, items.reduce((s, it) => s + (it.ok ? it.weight : 0), 0)));
  return { items, score };
}

/* ───────────────────────── build listing ───────────────────────── */

export function variantIndex(v) {
  const i = VARIATIONS.indexOf(v);
  return i === -1 ? 0 : i;
}

export function buildListing(rawInput, variation = 'A') {
  const input = normalizeInput(rawInput);
  const v = VARIATIONS.includes(variation) ? variation : 'A';
  const cat = CATEGORIES[input.category];
  const P = PLATFORMS[input.platform];
  const pn = input.productName || 'Handmade Favorite';
  const pnT = smartTitle(pn);
  const kwsT = input.keywords.map(smartTitle);
  const primary = kwsT[0] || '';
  const ctx = { ...input, cat, P, pnT, kwsT, primary, pn, kws: input.keywords };

  const title = buildTitle(ctx, v);
  const tags = selectTags(ctx, v);
  const bullets = buildBullets(ctx, v);
  const hook = buildHook(ctx, v);
  const description = buildDescription(ctx, v, hook, bullets);
  const meta = buildMeta(ctx);
  const social = buildSocial(ctx);

  const listing = {
    variation: v,
    platform: input.platform,
    category: input.category,
    tone: input.tone,
    productName: pn,
    keywords: input.keywords,
    buyer: input.buyer,
    benefit: input.benefit,
    title,
    titleLimit: P.titleLimit,
    tags,
    tagsText: tags.join(', '),
    bullets,
    description,
    meta,
    social,
  };
  const evaluation = evaluateListing(listing);
  listing.checklist = evaluation.items;
  listing.score = evaluation.score;
  listing.grade = listing.score >= 90 ? 'excellent' : listing.score >= 70 ? 'good' : 'weak';
  return listing;
}

export function buildVariations(rawInput) {
  const out = {};
  for (const v of VARIATIONS) out[v] = buildListing(rawInput, v);
  return out;
}

/* ───────────────────────── tag auditor ───────────────────────── */

export function splitTagInput(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[,\n]/);
  const out = [];
  for (const item of raw) {
    const s = collapse(item);
    if (s) out.push(s);
  }
  return out;
}

export function suggestTags(title, existing = []) {
  const used = new Set(existing.map(normalizeTag));
  const segments = String(title || '').split(/[,|/–—·•()\[\]]+/).map((s) => normalizeTag(s)).filter(Boolean);
  const bigrams = [];
  const unigrams = [];
  const allWords = [];
  for (const seg of segments) {
    const tokens = seg.split(' ');
    const words = tokens.filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
    allWords.push(...words);
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (a.length < 3 || b.length < 3) continue;
      if (STOP_WORDS.has(a) || STOP_WORDS.has(b)) continue;
      bigrams.push(`${a} ${b}`);
    }
    for (const w of words) unigrams.push(w);
  }
  const cands = [...bigrams, ...unigrams];
  for (const w of allWords.slice(0, 4)) cands.push(`${w} gift`);
  cands.push('handmade gift', 'unique gift', 'gift for her', 'gift for him', 'birthday gift', 'personalized gift', 'gift idea');
  const out = [];
  const seen = new Set();
  for (const c of cands) {
    const tag = fitTag(c, TAG_LIMIT);
    if (!tag || tag.length < 5) continue;
    if (used.has(tag) || seen.has(tag)) continue;
    if (isWeakTag(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 8) break;
  }
  return out;
}

export function auditListing(input = {}) {
  const platform = PLATFORMS[input.platform] ? input.platform : 'etsy';
  const P = PLATFORMS[platform];
  const title = collapse(input.title || '');
  const rawInput = input.tags !== undefined ? input.tags : input.tagsText;
  const entries = splitTagInput(rawInput);
  const total = entries.length;
  const norm = entries.map(normalizeTag);

  const firstIndex = new Map();
  const tagResults = entries.map((raw, i) => {
    const tag = norm[i];
    const len = raw.length;
    const reasons = [];
    let status = 'good';
    let duplicateOf = null;
    if (len > P.tagLimit) {
      reasons.push('toolong');
      status = 'issue';
    }
    if (tag && firstIndex.has(tag)) {
      reasons.push('duplicate');
      status = 'issue';
      duplicateOf = firstIndex.get(tag) + 1;
    } else if (tag && !firstIndex.has(tag)) {
      firstIndex.set(tag, i);
    }
    if (isWeakTag(tag)) {
      reasons.push('weak');
      if (status === 'good') status = 'warn';
    }
    return { n: i + 1, raw, tag, length: len, limit: P.tagLimit, status, reasons, duplicateOf };
  });

  const freq = new Map();
  for (const t of norm) for (const w of wordCounts(t)) freq.set(w, (freq.get(w) || 0) + 1);
  const repeated = [...freq.entries()]
    .filter(([, c]) => c >= 4)
    .sort((a, b) => b[1] - a[1])
    .map(([word, count]) => ({ word, count }));

  const titleLen = title.length;
  let titleStatus = 'good';
  if (!title) titleStatus = 'empty';
  else if (titleLen > P.titleLimit) titleStatus = 'issue';
  else if (titleLen < Math.floor(P.titleLimit * 0.4)) titleStatus = 'warn';

  const emptySlots = Math.max(0, P.tagCount - total);
  const tooMany = Math.max(0, total - P.tagCount);

  const summary = {
    good: tagResults.filter((t) => t.status === 'good').length,
    warn: tagResults.filter((t) => t.status === 'warn').length,
    issue: tagResults.filter((t) => t.status === 'issue').length,
  };

  const diagnostics = [];
  if (titleStatus === 'issue') diagnostics.push({ level: 'issue', code: 'titleTooLong', length: titleLen, limit: P.titleLimit, platform });
  else if (titleStatus === 'warn') diagnostics.push({ level: 'warn', code: 'titleShort', length: titleLen, limit: P.titleLimit });
  else if (titleStatus === 'empty') diagnostics.push({ level: 'warn', code: 'titleEmpty' });
  if (tooMany > 0) diagnostics.push({ level: 'warn', code: 'tooManyTags', count: total, keep: P.tagCount, platform });
  if (emptySlots > 0) diagnostics.push({ level: 'warn', code: 'emptySlots', count: emptySlots });
  for (const t of tagResults) {
    if (t.reasons.includes('toolong')) diagnostics.push({ level: 'issue', code: 'tagTooLong', n: t.n, length: t.length, limit: P.tagLimit, platform });
    if (t.reasons.includes('duplicate')) diagnostics.push({ level: 'issue', code: 'tagDuplicate', n: t.n, of: t.duplicateOf });
    if (t.reasons.includes('weak')) diagnostics.push({ level: 'warn', code: 'tagWeak', n: t.n, tag: t.tag });
  }
  for (const r of repeated.slice(0, 3)) diagnostics.push({ level: 'warn', code: 'repeatedWord', word: r.word, count: r.count });
  if (diagnostics.length === 0) diagnostics.push({ level: 'good', code: 'allClear' });

  let score = 100;
  if (titleStatus === 'issue') score -= 15;
  else if (titleStatus === 'warn') score -= 6;
  else if (titleStatus === 'empty') score -= 10;
  score -= 10 * tagResults.filter((t) => t.reasons.includes('toolong')).length;
  score -= 8 * tagResults.filter((t) => t.reasons.includes('duplicate')).length;
  score -= 4 * tagResults.filter((t) => t.reasons.includes('weak')).length;
  score -= 3 * emptySlots;
  score -= tooMany > 0 ? 5 : 0;
  score -= 5 * Math.min(3, repeated.length);
  score = Math.max(0, Math.min(100, score));

  return {
    platform,
    platformName: P.name,
    title,
    titleLength: titleLen,
    titleLimit: P.titleLimit,
    titleStatus,
    tags: tagResults,
    count: total,
    tagCount: P.tagCount,
    emptySlots,
    tooMany,
    summary,
    repeated,
    diagnostics,
    suggestions: suggestTags(title, entries),
    score,
  };
}

/* ───────────────────────── profit calculator ───────────────────────── */

export const CALC_PLATFORMS = {
  etsy: { id: 'etsy', name: 'Etsy', listing: 0.2, transactionPct: 6.5, processingPct: 3, processingFixed: 0.25, referralPct: 0 },
  shopify: { id: 'shopify', name: 'Shopify', listing: 0, transactionPct: 0, processingPct: 2.9, processingFixed: 0.3, referralPct: 0 },
  amazon: { id: 'amazon', name: 'Amazon', listing: 0, transactionPct: 0, processingPct: 0, processingFixed: 0, referralPct: 15 },
};

export const DEFAULT_CALC = { platform: 'etsy', price: 45, cogs: 8, shipping: 4, adPct: 10, referralPct: 15 };

function toNum(v, fallback = 0) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function calcProfit(input = {}) {
  const platform = CALC_PLATFORMS[input.platform] ? input.platform : 'etsy';
  const preset = CALC_PLATFORMS[platform];
  const price = Math.max(0, toNum(input.price, 0));
  const cogs = Math.max(0, toNum(input.cogs, 0));
  const shipping = Math.max(0, toNum(input.shipping, 0));
  const adPct = Math.max(0, toNum(input.adPct, 0));
  const referralRaw = input.referralPct === undefined || input.referralPct === '' || input.referralPct === null
    ? preset.referralPct
    : toNum(input.referralPct, preset.referralPct);
  const referralPct = platform === 'amazon' ? Math.max(0, referralRaw) : 0;

  if (!(price > 0)) {
    return {
      platform, platformName: preset.name, valid: false,
      price: 0, cogs, shipping, adPct, referralPct,
      preset: { ...preset },
      fees: { listing: 0, transaction: 0, processing: 0, referral: 0, total: 0 },
      adSpend: 0, preAdProfit: 0, netProfit: 0, marginPct: 0, breakEvenRoas: null, currentRoas: null,
    };
  }

  const listingFee = preset.listing;
  const transactionFee = price * preset.transactionPct / 100;
  const processingFee = price * preset.processingPct / 100 + preset.processingFixed;
  const referralFee = price * referralPct / 100;
  const totalFees = listingFee + transactionFee + processingFee + referralFee;
  const adSpend = price * adPct / 100;
  const preAdProfit = price - totalFees - cogs - shipping;
  const netProfit = preAdProfit - adSpend;
  const marginPct = price > 0 ? (netProfit / price) * 100 : 0;
  const breakEvenRoas = preAdProfit > 0 && price > 0 ? price / preAdProfit : null;
  const currentRoas = adSpend > 0 && price > 0 ? price / adSpend : null;

  return {
    platform,
    platformName: preset.name,
    valid: price > 0,
    price, cogs, shipping, adPct, referralPct,
    preset: { ...preset },
    fees: {
      listing: listingFee,
      transaction: transactionFee,
      processing: processingFee,
      referral: referralFee,
      total: totalFees,
    },
    adSpend,
    preAdProfit,
    netProfit,
    marginPct,
    breakEvenRoas,
    currentRoas,
  };
}
