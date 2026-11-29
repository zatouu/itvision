/**
 * Portage Node de transformProductForSmartApi (extension/popup.js) — contrat éprouvé
 * vers /api/admin/products/smart-import. Toute évolution du contrat doit être
 * reportée dans les deux sens.
 */

const NOISE_PATH_TOKENS = new Set([
  'logo', 'logos', 'banner', 'banners', 'icon', 'icons', 'badge', 'badges', 'qrcode', 'qr', 'avatar', 'avatars',
  'coupon', 'coupons', 'promo', 'promotion', 'paypal', 'visa', 'mastercard', 'amex', 'klarna', 'afterpay',
  'watermark', 'sprite', 'sprites', 'placeholder', 'loading', 'loader', 'spinner', 'pixel', 'tracking', 'tracker',
  'beacon', 'flag', 'flags', 'emoji', 'favicon', 'blank', 'transparent', 'spacer', 'nopic', 'noimage',
]);

const toPositiveNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

const isLikelyValidImageUrl = (url) => {
  if (typeof url !== 'string') return false;
  const value = url.trim();
  if (!value) return false;
  if (!/^https?:\/\//i.test(value) && !value.startsWith('//')) return false;
  let parsed;
  try { parsed = new URL(value.startsWith('//') ? 'https:' + value : value); } catch { return false; }
  const path = parsed.pathname.toLowerCase();
  if (/\.(?:svg|gif|ico)$/.test(path)) return false;
  if (path.split(/[^a-z0-9]+/).some(token => NOISE_PATH_TOKENS.has(token))) return false;
  return true;
};

const dedupeImages = (images) => {
  const out = [];
  const seen = new Set();
  (images || []).forEach((url) => {
    if (!isLikelyValidImageUrl(url)) return;
    let normalized = String(url).trim();
    if (normalized.startsWith('//')) normalized = 'https:' + normalized;
    const key = normalized.split('?')[0];
    if (seen.has(key)) return;
    seen.add(key);
    out.push(normalized);
  });
  return out;
};

const normalizeVariantGroups = (groups) => {
  if (!Array.isArray(groups)) return [];
  return groups
    .map((g, gi) => {
      const groupName = String(g?.name || '').trim();
      if (!groupName) return null;
      const variants = (Array.isArray(g?.variants) ? g.variants : [])
        .map((v, vi) => {
          const name = String(v?.name || '').trim();
          if (!name) return null;
          return {
            id: String(v?.id || `g${gi}-v${vi}`),
            name,
            image: isLikelyValidImageUrl(v?.image) ? v.image : undefined,
            price1688: toPositiveNumber(v?.price1688),
            stock: Number.isFinite(Number(v?.stock)) ? Math.max(0, Number(v.stock)) : 0,
            isDefault: Boolean(v?.isDefault) || vi === 0
          };
        })
        .filter(Boolean);
      if (variants.length === 0) return null;
      return { name: groupName, variants };
    })
    .filter(Boolean);
};

function transformProductForSmartApi(p) {
  const normalizedVariantGroups = normalizeVariantGroups(p.variantGroups || []);
  const variantImages = normalizedVariantGroups.flatMap(g =>
    (g.variants || []).map(v => v.image).filter(Boolean)
  );
  const gallery = dedupeImages([...(p.gallery || []), ...(p.images || [])]).slice(0, 20);
  const descriptionImages = dedupeImages(p.descriptionImages || []).slice(0, 30);
  const images = dedupeImages([
    ...gallery,
    ...descriptionImages,
    ...variantImages,
    ...((p.imageCategories?.description || [])),
    ...((p.imageCategories?.gallery || [])),
    ...((p.imageCategories?.variant || []))
  ]).slice(0, 20);

  const lengthCm = toPositiveNumber(p.lengthCm);
  const widthCm = toPositiveNumber(p.widthCm);
  const heightCm = toPositiveNumber(p.heightCm);
  const hasDimensions = Boolean(lengthCm && widthCm && heightCm);
  const volumeM3 = hasDimensions ? Number(((lengthCm * widthCm * heightCm) / 1000000).toFixed(4)) : undefined;

  return {
    name: p.name || 'Produit',
    description: p.description || Object.entries(p.specifications || {}).map(([k, v]) => `${k}: ${v}`).join('\n') || '',
    images,
    gallery,
    descriptionImages,
    imageCategories: p.imageCategories || undefined,
    videos: p.videos || [],
    price1688: p.price1688 || undefined,
    price1688Currency: p.price1688 ? (p.price1688Currency || (p.platform === '1688' ? 'CNY' : 'USD')) : undefined,
    promoPrice1688: p.promoPrice1688 || undefined,
    priceTiers: p.priceTiers || [],
    category: p.category || 'Catalogue import Chine',
    features: p.features || [],
    variants: normalizedVariantGroups.flatMap(g =>
      (g.variants || []).map(v => ({
        id: v.id, name: v.name, image: v.image, price1688: v.price1688, groupName: g.name
      }))
    ),
    variantGroups: normalizedVariantGroups,
    weightKg: p.weightKg || undefined,
    lengthCm: hasDimensions ? lengthCm : undefined,
    widthCm: hasDimensions ? widthCm : undefined,
    heightCm: hasDimensions ? heightCm : undefined,
    volumeM3,
    sourceUrl: p.url,
    sourcePlatform: p.platform === '1688' || p.platform === 'alibaba' ? p.platform : 'aliexpress',
    supplierName: p.shopName || p.supplier?.name || undefined,
    moq: p.moq || undefined,
    specifications: p.specifications || {},
  };
}

module.exports = { transformProductForSmartApi };
