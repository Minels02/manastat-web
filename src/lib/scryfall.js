export function parseEurPrice(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

export function extractCardImages(sc) {
  const imgs = sc?.image_uris || sc?.card_faces?.[0]?.image_uris || {};
  const normalUrl = imgs.normal || imgs.large || imgs.png || imgs.art_crop || "";
  const artUrl = imgs.art_crop || normalUrl;
  return { artUrl, normalUrl };
}

export function extractManaCost(sc) {
  return sc?.mana_cost || sc?.card_faces?.[0]?.mana_cost || "";
}

export function extractColors(sc) {
  if (Array.isArray(sc?.colors)) return sc.colors;
  if (Array.isArray(sc?.card_faces?.[0]?.colors)) return sc.card_faces[0].colors;
  if (Array.isArray(sc?.color_identity)) return sc.color_identity;
  return [];
}

export function scryfallToCollectionRow(sc, userId, isFoil, qty) {
  const { artUrl, normalUrl } = extractCardImages(sc);
  const prices = sc?.prices || {};

  return {
    user_id: userId,
    scryfall_id: String(sc?.id || ""),
    name: String(sc?.name || ""),
    set_code: String(sc?.set || "").toUpperCase(),
    set_name: String(sc?.set_name || ""),
    collector_number: String(sc?.collector_number || ""),
    released_at: String(sc?.released_at || ""),
    rarity: String(sc?.rarity || "").toLowerCase(),
    type_line: String(sc?.type_line || ""),
    mana_cost: extractManaCost(sc),
    cmc: Number(sc?.cmc || 0),
    colors: extractColors(sc),
    image_url: artUrl,
    card_image_url: normalUrl,
    price_eur: parseEurPrice(prices.eur),
    price_eur_foil: parseEurPrice(prices.eur_foil),
    foil: Boolean(isFoil),
    quantity: Math.max(1, Number(qty || 1)),
    updated_at: new Date().toISOString(),
  };
}