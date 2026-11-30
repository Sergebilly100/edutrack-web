import { useState } from "react"

/**
 * Valeur qui accompagne les données réellement affichées : pendant que TanStack Query garde l'ancien
 * résultat (`isPlaceholderData`), renvoie la dernière valeur dont les données sont arrivées.
 * Sert aux libellés qui nomment le paramètre (« absences en octobre ») : ils ne doivent pas annoncer
 * le nouveau mois au-dessus des chiffres de l'ancien.
 */
export function useSettledValue<T>(value: T, isPlaceholderData: boolean): T {
  const [settled, setSettled] = useState(value)
  // Ajustement d'état pendant le rendu (motif prévu par React) : on retient la valeur dès que ses données sont là.
  if (!isPlaceholderData && settled !== value) setSettled(value)
  return isPlaceholderData ? settled : value
}
