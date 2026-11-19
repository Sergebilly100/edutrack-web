/**
 * Après une action de l'utilisateur, le prochain chargement des actions prioritaires doit contourner
 * le délai de grâce du serveur (sinon l'alerte traitée réapparaît jusqu'à une minute).
 * Module isolé : il est lu par `dashboard.api` et écrit par le client de requêtes sans import circulaire.
 */
let nextLoadMustBeFresh = false

export const markActionItemsStale = (): void => {
  nextLoadMustBeFresh = true
}

/** Vrai une seule fois après `markActionItemsStale` : le chargement qui suit demande un calcul frais. */
export const consumeActionItemsStale = (): boolean => {
  const stale = nextLoadMustBeFresh
  nextLoadMustBeFresh = false
  return stale
}
