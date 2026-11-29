/**
 * Filtres métier avant import :
 * - normes électriques : au Sénégal on vend du EU/universel — 澳规 (AU), 英规 (UK), 美规 (US) rejetés
 *   sauf si le produit existe AUSSI en 欧规/万用 (variantes mixtes : on garde, à revoir)
 * - marques contrefaçon : produits brandés connus sur 1688 = contrefaçon ou marché gris, exclus
 */

const PLUG_BAD = ['澳规', '英规', '美规', '澳标', '英标', '美标'];
const PLUG_GOOD = ['欧规', '欧标', '万用', '通用', '万能'];
const BRAND_RE = /ezviz|hikvision|dahua|imou|uniview|tp-link|tplink|xiaomi|huawei|apple|iphone|samsung|sony|bose|jbl|dyson|logitech|marshall|nike|adidas|lego|disney/i;

function texts(product) {
  const parts = [product.name || ''];
  for (const g of product.variantGroups || []) for (const v of g.variants || []) parts.push(v.name || '');
  return parts.filter(Boolean);
}

function classify(product) {
  const all = texts(product);
  const joined = all.join(' ');
  if (BRAND_RE.test(joined)) return { status: 'rejected', reason: 'marque (contrefaçon)' };
  const hasBad = all.some(t => PLUG_BAD.some(b => t.includes(b)));
  const hasGood = all.some(t => PLUG_GOOD.some(g => t.includes(g)));
  if (hasBad && hasGood) return { status: 'review', reason: 'variantes mixtes EU + AU/UK/US — ne publier que les variantes EU' };
  if (hasBad) return { status: 'rejected', reason: 'norme électrique AU/UK/US (pas de version EU)' };
  return { status: 'ok' };
}

module.exports = { classify, BRAND_RE, PLUG_BAD, PLUG_GOOD };
