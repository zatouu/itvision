/**
 * Filtres métier avant import :
 * - normes électriques : au Sénégal on vend du EU/universel — 澳规 (AU), 英规 (UK), 美规 (US) rejetés
 *   sauf si le produit existe AUSSI en 欧规/万用 (variantes mixtes : on garde, à revoir)
 * - marques contrefaçon : produits brandés connus sur 1688 = contrefaçon ou marché gris, exclus
 */

const PLUG_BAD = ['澳规', '英规', '美规', '澳标', '英标', '美标'];
const PLUG_GOOD = ['欧规', '欧标', '万用', '通用', '万能'];
const BRANDS = 'ezviz|hikvision|dahua|imou|uniview|tp-link|tplink|xiaomi|huawei|apple|iphone|samsung|sony|bose|jbl|dyson|logitech|marshall|nike|adidas|lego|disney|苹果';
const BRAND_RE = new RegExp(BRANDS, 'i');
// Aftermarket pièces détachées : un « écran pour iPhone » n'est pas une contrefaçon —
// c'est le marché légitime du compatible, et l'acheteur le sait. Deux conditions cumulatives :
// la marque n'apparaît qu'en contexte de compatibilité (pour/for/compatible/适用于)
// ET le produit est une pièce ou un accessoire. Même alors : jamais de ok automatique,
// validation humaine obligatoire (review) — le faux « iPhone neuf pas cher » ne cite pas
// la marque en contexte de compatibilité et reste rejeté.
const COMPAT_RE = new RegExp('(?:pour|for|compatible(?:\\s+(?:with|avec))?|fits?\\s+for|suitable\\s+for|replacement\\s+for|适用于|适用|专用)[\\s\\w]{0,15}(?:' + BRANDS + ')', 'i');
const PART_RE = /[eé]cran|vitre|lcd|oled|tactile|digitizer|batterie|battery|nappe|flex|c[âa]ble|connecteur|coque|ch[âa]ssis|cam[ée]ra|haut-parleur|speaker|vibreur|bouton|port de charge|charging port|remplacement|replacement|r[ée]paration|repair|屏幕|电池|排线|后盖|摄像头|总成|液晶|外壳|听筒|尾插/i;

function texts(product) {
  const parts = [product.name || ''];
  for (const g of product.variantGroups || []) for (const v of g.variants || []) parts.push(v.name || '');
  return parts.filter(Boolean);
}

function classify(product) {
  const all = texts(product);
  const joined = all.join(' ');
  const brandHit = joined.match(BRAND_RE);
  if (brandHit) {
    if (COMPAT_RE.test(joined) && PART_RE.test(joined)) {
      return { status: 'review', reason: 'aftermarket compatible ' + brandHit[0] + ' — vérifier que ce n\'est pas un produit contrefait' };
    }
    return { status: 'rejected', reason: 'marque (contrefaçon)' };
  }
  const hasBad = all.some(t => PLUG_BAD.some(b => t.includes(b)));
  const hasGood = all.some(t => PLUG_GOOD.some(g => t.includes(g)));
  if (hasBad && hasGood) return { status: 'review', reason: 'variantes mixtes EU + AU/UK/US — ne publier que les variantes EU' };
  if (hasBad) return { status: 'rejected', reason: 'norme électrique AU/UK/US (pas de version EU)' };
  return { status: 'ok' };
}

module.exports = { classify, BRAND_RE, PLUG_BAD, PLUG_GOOD };
