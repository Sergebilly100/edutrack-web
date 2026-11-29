/**
 * Aperçu d'une liste longue : les `limit` premiers éléments (la liste doit déjà être triée comme à l'écran),
 * ou tout avec `showAll`. `hiddenCount` alimente le libellé du bouton « Afficher tout (N autres) ».
 */
export function previewItems<T>(items: readonly T[], showAll: boolean, limit: number): { visible: T[]; hiddenCount: number } {
  const visible = showAll ? [...items] : items.slice(0, limit)
  return { visible, hiddenCount: items.length - visible.length }
}
