export function normalizeProductSearch(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

export function matchesProductSearch(product, query) {
  if (!query) return true;
  const searchable = normalizeProductSearch([product.name, product.staffName, product.searchAliases].join(" "));
  return query.split(" ").every((word) => searchable.includes(word));
}
